import { Inject, Injectable } from '@nestjs/common';
import { eq, and, sum } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
  type FactoryModelConnection,
} from '../../../config/factory-config';
import { factoryRoleModels } from '../../../database/schema/factory-role-models/table';
import { factoryUsage } from '../../../database/schema/factory-usage/table';
import { FactoryDatabaseService } from '../../database/database.service';
import { PROMPT_VERSIONS } from '../../agents/constants/prompt-versions';
import {
  MODEL_CLIENTS,
  type ModelClientRegistry,
} from '../constants/model-clients';
import { ProviderRateLimitedError } from '../errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../errors/provider-unavailable.error';
import type { AgentRole } from '../types/agent-role';
import type {
  ModelCompleteOptions,
  ModelCompletion,
  ModelMessage,
  ModelUsage,
} from '../types/model-client';
import { ConnectionSemaphore } from '../utils/connection-semaphore';

@Injectable()
export class ModelsService {
  private readonly semaphores = new Map<string, ConnectionSemaphore>();
  private readonly backedOffUntil = new Map<string, number>();

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    @Inject(MODEL_CLIENTS) private readonly clients: ModelClientRegistry,
  ) {}

  availableConnections(
    hostAllowed: string[] | undefined,
  ): FactoryModelConnection[] {
    return this.config.modelConnections.filter(
      (connection) =>
        connection.available &&
        (!hostAllowed || hostAllowed.includes(connection.id)),
    );
  }

  async resolveRole(
    projectId: string,
    role: AgentRole,
    defaultConnectionId: string | null,
    defaultModel: string | null,
  ) {
    const [override] = await this.database
      .requireDatabase()
      .select()
      .from(factoryRoleModels)
      .where(
        and(
          eq(factoryRoleModels.projectId, projectId),
          eq(factoryRoleModels.role, role),
        ),
      );
    const roleOverride = override;
    return {
      connectionId: roleOverride?.connectionId ?? defaultConnectionId,
      model: roleOverride?.model ?? defaultModel,
      promptVersion: PROMPT_VERSIONS[role],
    };
  }

  async jobCost(jobId: string): Promise<number> {
    const [row] = await this.database
      .requireDatabase()
      .select({ total: sum(factoryUsage.cost) })
      .from(factoryUsage)
      .where(eq(factoryUsage.jobId, jobId));
    return Number(row?.total ?? 0);
  }

  async complete(params: {
    projectId: string;
    jobId?: string;
    round?: number;
    role: AgentRole;
    connectionId: string;
    model: string;
    promptVersion: string;
    messages: ModelMessage[];
    options?: Omit<ModelCompleteOptions, 'model'>;
  }): Promise<ModelCompletion> {
    const connection = this.config.modelConnections.find(
      (candidate) => candidate.id === params.connectionId,
    );
    if (!connection?.available) throw new ProviderUnavailableError();
    const model = connection.models.find(
      (candidate) => candidate.id === params.model,
    );
    if (!model) throw new ProviderUnavailableError();
    this.throwIfBackedOff(connection.id);
    const release = await this.semaphore(connection).acquire();
    try {
      // The connection may have been backed off while this call waited for a slot.
      this.throwIfBackedOff(connection.id);
      const started = Date.now();
      try {
        const result = await this.clients[connection.protocol].complete(
          connection,
          params.messages,
          { ...params.options, model: params.model },
        );
        await this.record(
          params,
          model.pricesPerMillion,
          model.estimated,
          started,
          'ok',
          result,
        );
        return result;
      } catch (error) {
        const rateLimited = error instanceof ProviderRateLimitedError;
        if (rateLimited) {
          this.backedOffUntil.set(
            connection.id,
            Date.now() + error.retryAfterMs,
          );
        }
        await this.record(
          params,
          model.pricesPerMillion,
          model.estimated,
          started,
          rateLimited ? 'rate_limited' : 'error',
          undefined,
        );
        throw error;
      }
    } finally {
      release();
    }
  }

  /** True while a rate-limited connection is backed off. */
  isBackedOff(connectionId: string): boolean {
    return Date.now() < (this.backedOffUntil.get(connectionId) ?? 0);
  }

  /** An available connection by id; anything else is unavailable on this machine. */
  connection(connectionId: string): FactoryModelConnection {
    const connection = this.config.modelConnections.find(
      (candidate) => candidate.id === connectionId,
    );
    if (!connection?.available) throw new ProviderUnavailableError();
    return connection;
  }

  /** Holds one of the connection's `maxConcurrent` places for a whole run, such as a coding agent session. */
  async withConnectionPermit<T>(
    connectionId: string,
    run: (connection: FactoryModelConnection) => Promise<T>,
  ): Promise<T> {
    const connection = this.connection(connectionId);
    this.throwIfBackedOff(connection.id);
    const release = await this.semaphore(connection).acquire();
    try {
      return await run(connection);
    } finally {
      release();
    }
  }

  /** A runtime that was rate limited backs the connection off like a direct call would. */
  backOff(connectionId: string, retryAfterMs: number): void {
    this.backedOffUntil.set(connectionId, Date.now() + retryAfterMs);
  }

  /**
   * One ledger row for a coding runtime run. Without a usage report the run is recorded as an error and
   * estimated from the text sizes (about four bytes per token), flagged `costEstimated`.
   */
  async recordRuntimeRun(params: {
    projectId: string;
    jobId: string;
    round: number;
    role: AgentRole;
    connectionId: string;
    model: string;
    promptVersion: string;
    runtime: string;
    usage: ModelUsage | null;
    durationMs: number;
    failed: boolean;
    inputBytes: number;
    outputBytes: number;
  }): Promise<void> {
    const connection = this.connection(params.connectionId);
    const model = connection.models.find(
      (candidate) => candidate.id === params.model,
    );
    if (!model) throw new ProviderUnavailableError();
    const reported = params.usage !== null;
    const usage = params.usage ?? {
      input: Math.ceil(params.inputBytes / 4),
      output: Math.ceil(params.outputBytes / 4),
      cacheRead: 0,
      cacheWrite: 0,
    };
    const prices = model.pricesPerMillion;
    const cost =
      (usage.input * prices.input +
        usage.output * prices.output +
        usage.cacheRead * prices.cacheRead +
        usage.cacheWrite * prices.cacheWrite) /
      1_000_000;
    await this.database
      .requireDatabase()
      .insert(factoryUsage)
      .values({
        projectId: params.projectId,
        jobId: params.jobId,
        round: params.round,
        role: params.role,
        connectionId: params.connectionId,
        model: params.model,
        runtime: params.runtime,
        promptVersion: params.promptVersion,
        inputTokens: usage.input,
        outputTokens: usage.output,
        cacheReadTokens: usage.cacheRead,
        cacheWriteTokens: usage.cacheWrite,
        durationMs: params.durationMs,
        outcome: reported && !params.failed ? 'ok' : 'error',
        cost: cost.toFixed(6),
        costEstimated: model.estimated || !reported,
      });
  }

  private throwIfBackedOff(connectionId: string): void {
    const remaining = (this.backedOffUntil.get(connectionId) ?? 0) - Date.now();
    if (remaining > 0) throw new ProviderRateLimitedError(remaining);
  }

  private semaphore(connection: FactoryModelConnection): ConnectionSemaphore {
    let semaphore = this.semaphores.get(connection.id);
    if (!semaphore) {
      semaphore = new ConnectionSemaphore(connection.maxConcurrent);
      this.semaphores.set(connection.id, semaphore);
    }
    return semaphore;
  }

  private async record(
    params: {
      projectId: string;
      jobId?: string;
      round?: number;
      role: AgentRole;
      connectionId: string;
      model: string;
      promptVersion: string;
    },
    prices: {
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
    },
    estimated: boolean,
    started: number,
    outcome: 'ok' | 'error' | 'rate_limited',
    result?: ModelCompletion,
  ): Promise<void> {
    const usage = result?.usage ?? {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    };
    const cost =
      (usage.input * prices.input +
        usage.output * prices.output +
        usage.cacheRead * prices.cacheRead +
        usage.cacheWrite * prices.cacheWrite) /
      1_000_000;
    await this.database
      .requireDatabase()
      .insert(factoryUsage)
      .values({
        projectId: params.projectId,
        jobId: params.jobId,
        round: params.round,
        role: params.role,
        connectionId: params.connectionId,
        model: params.model,
        runtime: null,
        promptVersion: params.promptVersion,
        inputTokens: usage.input,
        outputTokens: usage.output,
        cacheReadTokens: usage.cacheRead,
        cacheWriteTokens: usage.cacheWrite,
        durationMs: Date.now() - started,
        outcome,
        cost: cost.toFixed(6),
        costEstimated: estimated,
      });
  }
}
