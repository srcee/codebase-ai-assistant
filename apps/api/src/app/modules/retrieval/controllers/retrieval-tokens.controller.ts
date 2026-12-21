import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { RetrievalTokenResponse } from '@codebase-ai/contracts';
import { Credentials } from '../../../decorators/credentials.decorator';
import { RetrievalTokenService } from '../../auth/services/retrieval-token.service';
import { DisclosurePolicyService } from '../../privacy/services/disclosure-policy.service';
import { RetrievalTokenRequestDto } from '../dto/retrieval-token-request.dto';
import { ExternalDisclosureEnabledGuard } from '../guards/external-disclosure-enabled.guard';
import { NOT_SHAREABLE_MESSAGE } from '../services/external-scope.service';

/** Only the factory's own credential mints or revokes retrieval tokens; the token value is never logged. */
@Controller('retrieve/tokens')
@UseGuards(ExternalDisclosureEnabledGuard)
@Credentials('factory')
export class RetrievalTokensController {
  private readonly logger = new Logger(RetrievalTokensController.name);

  constructor(
    private readonly tokens: RetrievalTokenService,
    private readonly policy: DisclosurePolicyService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async issue(
    @Body() body: RetrievalTokenRequestDto,
  ): Promise<RetrievalTokenResponse> {
    const projects = await this.policy.disclosableProjects('external_client');
    if (!projects.some((project) => project.id === body.projectId)) {
      throw new ForbiddenException(NOT_SHAREABLE_MESSAGE);
    }
    const issued = this.tokens.issue(body.projectId, body.ttlSeconds);
    this.logger.log(`retrieval token issued id=${issued.id}`);
    return {
      id: issued.id,
      token: issued.token,
      expiresAt: issued.expiresAt.toISOString(),
    };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(@Param('id', ParseUUIDPipe) id: string): void {
    this.tokens.revoke(id);
    this.logger.log(`retrieval token revoked id=${id}`);
  }
}
