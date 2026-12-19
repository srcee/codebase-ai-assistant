import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { LinkFactoryProjectDto } from '../dto/link-factory-project.dto';
import { ProjectIdParam } from '../dto/project-id-param.dto';
import { FactoryProjectAvailabilityGuard } from '../guards/factory-project-availability.guard';
import { FactoryProjectsService } from '../services/factory-projects.service';

@Controller('factory')
@UseGuards(FactoryProjectAvailabilityGuard)
export class FactoryProjectsController {
  constructor(private readonly projects: FactoryProjectsService) {}

  @Get('hosts')
  hosts() {
    return this.projects.configuredHosts();
  }

  @Get('projects')
  list() {
    return this.projects.list();
  }

  @Put('projects/:projectId')
  link(
    @Param() { projectId }: ProjectIdParam,
    @Body() input: LinkFactoryProjectDto,
  ) {
    return this.projects.link(projectId, input);
  }

  @Delete('projects/:projectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unlink(@Param() { projectId }: ProjectIdParam): Promise<void> {
    await this.projects.unlink(projectId);
  }

  @Get('projects/:projectId/issues')
  issues(@Param() { projectId }: ProjectIdParam) {
    return this.projects.issues(projectId);
  }
}
