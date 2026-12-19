import {
  Inject,
  Injectable,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../database/schema';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../config/factory-config';

export type FactoryDatabase = NodePgDatabase<typeof schema>;

@Injectable()
export class FactoryDatabaseService implements OnApplicationShutdown {
  private readonly pool?: Pool;
  readonly db?: FactoryDatabase;

  constructor(@Inject(FACTORY_CONFIG) config: FactoryConfig) {
    if (config.databaseUrl) {
      this.pool = new Pool({
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: 3000,
        max: 5,
      });
      this.pool.on('error', () => undefined);
      this.db = drizzle(this.pool, { schema });
    }
  }

  requireDatabase(): FactoryDatabase {
    if (!this.db) {
      throw new ServiceUnavailableException('Factory database unavailable');
    }
    return this.db;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
  }
}
