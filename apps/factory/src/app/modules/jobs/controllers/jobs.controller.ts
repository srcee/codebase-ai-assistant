import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ProjectIdParam } from '../../projects/dto/project-id-param.dto';
import { FactoryProjectAvailabilityGuard } from '../../projects/guards/factory-project-availability.guard';
import { CreateJobDto } from '../dto/create-job.dto';
import { JobIdParam } from '../dto/job-id-param.dto';
import { RejectJobDto } from '../dto/reject-job.dto';
import { JobsService } from '../services/jobs.service';

@Controller('factory')
@UseGuards(FactoryProjectAvailabilityGuard)
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Post('projects/:projectId/jobs')
  create(
    @Param() { projectId }: ProjectIdParam,
    @Body() { issueNumber }: CreateJobDto,
  ) {
    return this.jobs.create(projectId, issueNumber);
  }

  @Get('projects/:projectId/jobs')
  list(@Param() { projectId }: ProjectIdParam) {
    return this.jobs.list(projectId);
  }

  @Get('jobs/:id')
  get(@Param() { id }: JobIdParam) {
    return this.jobs.get(id);
  }

  @Post('jobs/:id/run')
  @HttpCode(HttpStatus.OK)
  run(@Param() { id }: JobIdParam) {
    return this.jobs.run(id);
  }

  @Post('jobs/:id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@Param() { id }: JobIdParam) {
    return this.jobs.pause(id);
  }

  @Post('jobs/:id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@Param() { id }: JobIdParam) {
    return this.jobs.resume(id);
  }

  @Post('jobs/:id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@Param() { id }: JobIdParam, @Body() { reason }: RejectJobDto) {
    return this.jobs.reject(id, reason);
  }
}
