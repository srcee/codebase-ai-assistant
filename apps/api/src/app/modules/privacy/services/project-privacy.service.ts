import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { ProjectResponse } from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { toProjectResponse } from '../../projects/mappers/to-project-response';
import type { SetPrivacyModeDto } from '../dto/set-privacy-mode.dto';

const { projects } = schema;

@Injectable()
export class ProjectPrivacyService {
  private readonly logger = new Logger(ProjectPrivacyService.name);

  constructor(private readonly database: DatabaseService) {}

  /** Changing to shareable needs the project name typed back; changing to local never does. */
  async setMode(
    id: string,
    request: SetPrivacyModeDto,
  ): Promise<ProjectResponse> {
    const { previous, row } = await this.database.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, id))
        .for('update');
      if (!current) throw new NotFoundException('Project not found.');
      if (
        request.mode === 'shareable' &&
        request.confirmName !== current.name
      ) {
        throw new BadRequestException(
          'confirmName must equal the project name to make it public.',
        );
      }
      if (current.privacyMode === request.mode) {
        return { previous: current.privacyMode, row: current };
      }
      const [updated] = await tx
        .update(projects)
        .set({
          privacyMode: request.mode,
          privacyModeChangedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning();
      return { previous: current.privacyMode, row: updated };
    });
    if (previous !== row.privacyMode) {
      this.logger.log(
        `Project privacy mode changed id=${id} from=${previous} to=${row.privacyMode}`,
      );
    }
    return toProjectResponse(row);
  }
}
