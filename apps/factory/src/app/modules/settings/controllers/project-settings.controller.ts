import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ProjectIdParam } from '../../projects/dto/project-id-param.dto';
import { FactoryProjectAvailabilityGuard } from '../../projects/guards/factory-project-availability.guard';
import { RoleModelParam } from '../dto/role-model-param.dto';
import { UpdateProjectSettingsDto } from '../dto/update-project-settings.dto';
import { UpdateRoleModelDto } from '../dto/update-role-model.dto';
import { ProjectSettingsService } from '../services/project-settings.service';

@Controller('factory/projects/:projectId/settings')
@UseGuards(FactoryProjectAvailabilityGuard)
export class ProjectSettingsController {
  constructor(private readonly settings: ProjectSettingsService) {}

  @Get('connections')
  connections(@Param() { projectId }: ProjectIdParam) {
    return this.settings.connections(projectId);
  }

  @Get('role-models')
  roleModels(@Param() { projectId }: ProjectIdParam) {
    return this.settings.roleModels(projectId);
  }

  @Put('role-models/:role')
  updateRoleModel(
    @Param() { projectId, role }: RoleModelParam,
    @Body() { connectionId, model }: UpdateRoleModelDto,
  ) {
    return this.settings.updateRoleModel(projectId, role, connectionId, model);
  }

  @Delete('role-models/:role')
  clearRoleModel(@Param() { projectId, role }: RoleModelParam) {
    return this.settings.clearRoleModel(projectId, role);
  }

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
