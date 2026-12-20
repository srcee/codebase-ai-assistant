import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ProjectIdParam } from '../../projects/dto/project-id-param.dto';
import { FactoryProjectAvailabilityGuard } from '../../projects/guards/factory-project-availability.guard';
import { UpdateProjectSettingsDto } from '../dto/update-project-settings.dto';
import { ProjectSettingsService } from '../services/project-settings.service';

@Controller('factory/projects/:projectId/settings')
@UseGuards(FactoryProjectAvailabilityGuard)
export class ProjectSettingsController {
  constructor(private readonly settings: ProjectSettingsService) {}

  @Get()
  get(@Param() { projectId }: ProjectIdParam) {
    return this.settings.get(projectId);
  }

  @Put()
  update(
    @Param() { projectId }: ProjectIdParam,
    @Body() input: UpdateProjectSettingsDto,
  ) {
    return this.settings.update(projectId, input);
  }
}
