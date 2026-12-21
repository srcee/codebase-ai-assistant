import { faker } from '@codebase-ai/shared-testing';
import { FactoryEgressHttpClient } from '../../../egress/services/factory-egress-http-client.service';
import {
  configWithConnections,
  modelConnectionFactory,
} from '../../../../../testing/factories/model-connection.factory';
import { ModelRequestError } from '../../errors/model-request.error';
import { ProviderRateLimitedError } from '../../errors/provider-rate-limited.error';
import { AnthropicMessagesAdapter } from './anthropic-messages.adapter';

const reply = (body: unknown, init: ResponseInit = { status: 200 }) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), init);

describe('AnthropicMessagesAdapter', () => {
  const connection = modelConnectionFactory.build({
    protocol: 'anthropic-messages',
    baseUrl: 'http://127.0.0.1:6655/anthropic',
    auth: { type: 'bearer', keyEnv: 'TEST_MODEL_KEY' },
  });
  const adapter = () =>
    new AnthropicMessagesAdapter(
      new FactoryEgressHttpClient(configWithConnections([connection])),
    );

  afterEach(() => jest.restoreAllMocks());

  it('maps the request and the response, including cache tokens', async () => {
    const text = faker.lorem.sentence();
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      reply({
        content: [{ type: 'text', text }],
        usage: {
          input_tokens: 10,
          output_tokens: 20,
          cache_read_input_tokens: 30,
          cache_creation_input_tokens: 40,
        },
        stop_reason: 'end_turn',
      }),
    );

    const completion = await adapter().complete(
      connection,
      [
        { role: 'system', content: 'be brief' },
        { role: 'user', content: 'hi' },
      ],
      { model: 'm', maxTokens: 50, temperature: 0 },
    );

    expect(completion).toEqual({
      text,
      usage: { input: 10, output: 20, cacheRead: 30, cacheWrite: 40 },
      stopReason: 'end_turn',
    });
    expect(String(fetch.mock.calls[0][0])).toBe(
      'http://127.0.0.1:6655/anthropic/v1/messages',
    );
    const init = fetch.mock.calls[0][1];
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'm',
      max_tokens: 50,
      temperature: 0,
      system: 'be brief',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(init?.headers).toMatchObject({
      'anthropic-version': '2023-06-01',
      authorization: `Bearer ${connection.key}`,
    });
  });

  it('sends an x-api-key header for key-header connections', async () => {
    const keyed = modelConnectionFactory.build({
      protocol: 'anthropic-messages',
      baseUrl: 'https://api.example.test',
      auth: { type: 'x-api-key', keyEnv: 'TEST_MODEL_KEY' },
    });
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(reply({ content: [] }));
    const client = new AnthropicMessagesAdapter(
      new FactoryEgressHttpClient(configWithConnections([keyed])),
    );

    await client.complete(keyed, [{ role: 'user', content: 'hi' }], {
      model: 'm',
    });

    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({
      'x-api-key': keyed.key,
    });
  });

  it('reports a 429 with its Retry-After and never leaks the key', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        reply('slow down', { status: 429, headers: { 'retry-after': '9' } }),
      );

    const error = await adapter()
      .complete(connection, [{ role: 'user', content: 'hi' }], { model: 'm' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ProviderRateLimitedError);
    expect((error as ProviderRateLimitedError).retryAfterMs).toBe(9000);
    expect(String(error)).not.toContain(connection.key as string);
  });

  it('maps other failures, even with a non-JSON body, to the status only', async () => {
    const secret = faker.string.alphanumeric(40);
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(reply(`oops ${secret}`, { status: 500 }));

    const error = await adapter()
      .complete(connection, [{ role: 'user', content: 'hi' }], { model: 'm' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ModelRequestError);
    expect((error as ModelRequestError).status).toBe(500);
    expect((error as Error).message).not.toContain(secret);
    expect((error as Error).message).not.toContain(connection.key as string);
  });

  it('serves a second connection on the same protocol by configuration only', async () => {
    const second = modelConnectionFactory.build({
      protocol: 'anthropic-messages',
      baseUrl: 'https://gateway.example.test/anthropic',
    });
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(reply({ content: [] }));
    const client = new AnthropicMessagesAdapter(
      new FactoryEgressHttpClient(configWithConnections([connection, second])),
    );

    await client.complete(second, [{ role: 'user', content: 'hi' }], {
      model: 'm',
    });

    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://gateway.example.test/anthropic/v1/messages',
    );
  });
});
