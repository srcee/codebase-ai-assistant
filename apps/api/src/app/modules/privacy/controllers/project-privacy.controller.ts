import { Body, Controller, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import type { ProjectResponse } from '@codebase-ai/contracts';
import { SetPrivacyModeDto } from '../dto/set-privacy-mode.dto';
import { ProjectPrivacyService } from '../services/project-privacy.service';

@Controller('projects')
export class ProjectPrivacyController {
  constructor(private readonly privacy: ProjectPrivacyService) {}

  @Put(':id/privacy-mode')
  setMode(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SetPrivacyModeDto,
  ): Promise<ProjectResponse> {
    return this.privacy.setMode(id, body);
  }
}
