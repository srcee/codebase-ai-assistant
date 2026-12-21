import { asc, eq } from 'drizzle-orm';
import { factoryProjects } from '../../../database/schema/factory-projects/table';
import { factoryRoleModels } from '../../../database/schema/factory-role-models/table';
import { factoryUsage } from '../../../database/schema/factory-usage/table';
import { projectLinkFactory } from '../../../../testing/factories/job.factory';
import {
  configWithConnections,
  modelCompletionFactory,
  modelConnectionFactory,
  modelFactory,
} from '../../../../testing/factories/model-connection.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { PROMPT_VERSIONS } from '../../agents/constants/prompt-versions';
import { ModelRequestError } from '../errors/model-request.error';
import { ProviderRateLimitedError } from '../errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../errors/provider-unavailable.error';
import type { AgentRole } from '../types/agent-role';
import type { ModelClient } from '../types/model-client';
import { ModelsService } from './models.service';

describeWithFactoryDatabase('ModelsService', 'models', (database) => {
  const model = modelFactory.build({
    pricesPerMillion: { input: 2, output: 10, cacheRead: 1, cacheWrite: 4 },
    estimated: true,
  });
  const connection = modelConnectionFactory.build({
    maxConcurrent: 1,
    models: [model],
  });
  const messages = [{ role: 'user' as const, content: 'hi' }];

  const build = (client: ModelClient, connections = [connection]) =>
    new ModelsService(configWithConnections(connections), database().service, {
      'anthropic-messages': client,
      'openai-chat': client,
    });

  const call = (service: ModelsService, connectionId = connection.id) =>
    service.complete({
      projectId: 'project-1',
      role: 'intake',
      connectionId,
      model: model.id,
      promptVersion: 'intake-v1',
      messages,
    });

  const ledger = () =>
    database()
      .db.select()
      .from(factoryUsage)
      .orderBy(asc(factoryUsage.createdAt));

  it('writes one row per call with the cost at the prices in force', async () => {
    const client: ModelClient = {
      complete: jest.fn().mockResolvedValue(
        modelCompletionFactory.build({
          usage: { input: 1000, output: 500, cacheRead: 2000, cacheWrite: 100 },
        }),
      ),
    };

    await call(build(client));

    const [row] = await ledger();
    expect(Number(row.cost)).toBeCloseTo(
      (1000 * 2 + 500 * 10 + 2000 * 1 + 100 * 4) / 1_000_000,
      6,
    );
    expect(row).toMatchObject({
      outcome: 'ok',
      costEstimated: true,
      inputTokens: 1000,
      cacheReadTokens: 2000,
      promptVersion: 'intake-v1',
    });
  });

  it('records failed and rate-limited calls and backs the connection off', async () => {
    const complete = jest
      .fn()
      .mockRejectedValueOnce(new ModelRequestError(500))
      .mockRejectedValueOnce(new ProviderRateLimitedError(60_000))
      .mockResolvedValue(modelCompletionFactory.build());
    const service = build({ complete });

    await expect(call(service)).rejects.toBeInstanceOf(ModelRequestError);
    await expect(call(service)).rejects.toBeInstanceOf(
      ProviderRateLimitedError,
    );
    await expect(call(service)).rejects.toBeInstanceOf(
      ProviderRateLimitedError,
    );

    expect((await ledger()).map((row) => row.outcome)).toEqual([
      'error',
      'rate_limited',
    ]);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(service.isBackedOff(connection.id)).toBe(true);
  });

  it('never runs more calls than maxConcurrent across jobs', async () => {
    let running = 0;
    let peak = 0;
    const client: ModelClient = {
      complete: async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
        return modelCompletionFactory.build();
      },
    };
    const service = build(client);

    await Promise.all([call(service), call(service), call(service)]);

    expect(peak).toBe(1);
    expect(await ledger()).toHaveLength(3);
  });

  it('refuses a missing, keyless or model-less connection without calling anything', async () => {
    const complete = jest.fn();
    const keyless = modelConnectionFactory.build({
      available: false,
      models: [model],
    });
    const service = build({ complete }, [connection, keyless]);

    await expect(call(service, 'missing')).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
    await expect(call(service, keyless.id)).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
    await expect(
      service.complete({
        projectId: 'project-1',
        role: 'intake',
        connectionId: connection.id,
        model: 'unknown-model',
        promptVersion: 'intake-v1',
        messages,
      }),
    ).rejects.toBeInstanceOf(ProviderUnavailableError);

    expect(complete).not.toHaveBeenCalled();
    expect(await ledger()).toHaveLength(0);
  });

  it('keeps the ledger append-only and its outcomes valid', async () => {
    await call(
      build({
        complete: jest.fn().mockResolvedValue(modelCompletionFactory.build()),
      }),
    );
    const [row] = await ledger();

    await expect(
      database()
        .db.update(factoryUsage)
        .set({ cost: '0' })
        .where(eq(factoryUsage.id, row.id)),
    ).rejects.toThrow();
    await expect(
      database().db.delete(factoryUsage).where(eq(factoryUsage.id, row.id)),
    ).rejects.toThrow();
    await expect(
      database()
        .db.insert(factoryUsage)
        .values({ ...row, id: undefined, outcome: 'busy' }),
    ).rejects.toThrow();
  });

  it('lets a role override win over the project default', async () => {
    const service = build({ complete: jest.fn() });
    const [project] = await database()
      .db.insert(factoryProjects)
      .values(projectLinkFactory.build())
      .returning();
    await database().db.insert(factoryRoleModels).values({
      projectId: project.assistantProjectId,
      role: 'spec_writer',
      connectionId: 'override-connection',
      model: 'override-model',
    });

    const resolve = (role: AgentRole) =>
      service.resolveRole(
        project.assistantProjectId,
        role,
        'default-connection',
        'default-model',
      );

    expect(await resolve('spec_writer')).toEqual({
      connectionId: 'override-connection',
      model: 'override-model',
      promptVersion: PROMPT_VERSIONS.spec_writer,
    });
    expect(await resolve('intake')).toMatchObject({
      connectionId: 'default-connection',
      model: 'default-model',
    });
  });
});
