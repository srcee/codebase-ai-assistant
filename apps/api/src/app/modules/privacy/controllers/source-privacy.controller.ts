import { Body, Controller, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import type { SourcePrivacyResponse } from '@codebase-ai/contracts';
import { SetPrivacyModeDto } from '../dto/set-privacy-mode.dto';
import { SourcePrivacyService } from '../services/source-privacy.service';

@Controller('sources')
export class SourcePrivacyController {
  constructor(private readonly privacy: SourcePrivacyService) {}

  @Put(':id/privacy-mode')
  setMode(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SetPrivacyModeDto,
  ): Promise<SourcePrivacyResponse> {
    return this.privacy.setMode(id, body);
  }
}
