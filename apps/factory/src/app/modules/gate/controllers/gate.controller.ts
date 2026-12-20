import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JobIdParam } from '../../jobs/dto/job-id-param.dto';
import { ProjectIdParam } from '../../projects/dto/project-id-param.dto';
import { FactoryProjectAvailabilityGuard } from '../../projects/guards/factory-project-availability.guard';
import { JobGateService } from '../services/job-gate.service';
import { VerifyService } from '../services/verify.service';

@Controller('factory')
@UseGuards(FactoryProjectAvailabilityGuard)
export class GateController {
  constructor(
    private readonly verifyService: VerifyService,
    private readonly jobGate: JobGateService,
  ) {}

  @Post('projects/:projectId/verify')
  @HttpCode(HttpStatus.OK)
  verify(@Param() { projectId }: ProjectIdParam) {
    return this.verifyService.verify(projectId);
  }

  @Post('jobs/:id/gate')
  @HttpCode(HttpStatus.ACCEPTED)
  gate(@Param() { id }: JobIdParam) {
    return this.jobGate.request(id);
  }
}
