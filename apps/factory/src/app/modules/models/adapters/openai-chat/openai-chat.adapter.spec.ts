import { faker } from '@codebase-ai/shared-testing';
import { FactoryEgressHttpClient } from '../../../egress/services/factory-egress-http-client.service';
import {
  configWithConnections,
  modelConnectionFactory,
} from '../../../../../testing/factories/model-connection.factory';
import { ModelRequestError } from '../../errors/model-request.error';
import { ProviderRateLimitedError } from '../../errors/provider-rate-limited.error';
import { OpenAiChatAdapter } from './openai-chat.adapter';

const reply = (body: unknown, init: ResponseInit = { status: 200 }) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), init);

describe('OpenAiChatAdapter', () => {
  const connection = modelConnectionFactory.build({
    protocol: 'openai-chat',
    baseUrl: 'http://127.0.0.1:6655/openai',
  });
  const adapter = () =>
    new OpenAiChatAdapter(
      new FactoryEgressHttpClient(configWithConnections([connection])),
    );

  afterEach(() => jest.restoreAllMocks());

  it('maps the request and the response, counting cached tokens once', async () => {
    const text = faker.lorem.sentence();
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      reply({
        choices: [{ message: { content: text }, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 20,
          prompt_tokens_details: { cached_tokens: 60 },
        },
      }),
    );
    const messages = [
      { role: 'system' as const, content: 'be brief' },
      { role: 'user' as const, content: 'hi' },
    ];

    const completion = await adapter().complete(connection, messages, {
      model: 'm',
      maxTokens: 50,
      temperature: 0,
    });

    expect(completion).toEqual({
      text,
      usage: { input: 40, output: 20, cacheRead: 60, cacheWrite: 0 },
      stopReason: 'stop',
    });
    expect(String(fetch.mock.calls[0][0])).toBe(
      'http://127.0.0.1:6655/openai/v1/chat/completions',
    );
    const init = fetch.mock.calls[0][1];
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'm',
      temperature: 0,
      max_tokens: 50,
      messages,
    });
    expect(init?.headers).toMatchObject({
      authorization: `Bearer ${connection.key}`,
    });
  });

  it('reports a 429 with its Retry-After and never leaks the key', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        reply('slow down', { status: 429, headers: { 'retry-after': '4' } }),
      );

    const error = await adapter()
      .complete(connection, [{ role: 'user', content: 'hi' }], { model: 'm' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ProviderRateLimitedError);
    expect((error as ProviderRateLimitedError).retryAfterMs).toBe(4000);
    expect(String(error)).not.toContain(connection.key as string);
  });

  it('maps other failures to the status only', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        reply({ error: { message: 'nope' } }, { status: 401 }),
      );

    const error = await adapter()
      .complete(connection, [{ role: 'user', content: 'hi' }], { model: 'm' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ModelRequestError);
    expect((error as Error).message).toBe(
      'Model request failed with status 401',
    );
  });

  it('serves a second connection on the same protocol by configuration only', async () => {
    const second = modelConnectionFactory.build({
      protocol: 'openai-chat',
      baseUrl: 'https://router.example.test/api',
    });
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(reply({ choices: [] }));
    const client = new OpenAiChatAdapter(
      new FactoryEgressHttpClient(configWithConnections([connection, second])),
    );

    await client.complete(second, [{ role: 'user', content: 'hi' }], {
      model: 'm',
    });

    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://router.example.test/api/v1/chat/completions',
    );
  });
});
