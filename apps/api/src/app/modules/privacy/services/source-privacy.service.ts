import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { SourcePrivacyResponse } from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import type { SetPrivacyModeDto } from '../dto/set-privacy-mode.dto';
import { toSourcePrivacyResponse } from '../mappers/to-source-privacy-response';

const { sources } = schema;

@Injectable()
export class SourcePrivacyService {
  private readonly logger = new Logger(SourcePrivacyService.name);

  constructor(private readonly database: DatabaseService) {}

  /** Changing to shareable needs the source name typed back; changing to local never does. */
  async setMode(
    id: string,
    request: SetPrivacyModeDto,
  ): Promise<SourcePrivacyResponse> {
    const { previous, row } = await this.database.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(sources)
        .where(eq(sources.id, id))
        .for('update');
      if (!current) throw new NotFoundException('Source not found.');
      if (
        request.mode === 'shareable' &&
        request.confirmName !== current.name
      ) {
        throw new BadRequestException(
          'confirmName must equal the source name to make it shareable.',
        );
      }
      if (current.privacyMode === request.mode) {
        return { previous: current.privacyMode, row: current };
      }
      const [updated] = await tx
        .update(sources)
        .set({
          privacyMode: request.mode,
          privacyModeChangedAt: new Date(),
        })
        .where(eq(sources.id, id))
        .returning();
      return { previous: current.privacyMode, row: updated };
    });
    if (previous !== row.privacyMode) {
      this.logger.log(
        `Source privacy mode changed id=${id} from=${previous} to=${row.privacyMode}`,
      );
    }
    return toSourcePrivacyResponse(row);
  }
}
