import { Injectable } from '@nestjs/common';

/** Tracks work running in this process so pausing or rejecting a job can stop it. */
@Injectable()
export class RunningWorkRegistry {
  private readonly controllers = new Map<string, AbortController>();

  register(jobId: string): AbortController {
    const controller = new AbortController();
    this.controllers.set(jobId, controller);
    return controller;
  }

  release(jobId: string, controller: AbortController): void {
    if (this.controllers.get(jobId) === controller) {
      this.controllers.delete(jobId);
    }
  }

  has(jobId: string): boolean {
    return this.controllers.has(jobId);
  }

  abort(jobId: string): void {
    this.controllers.get(jobId)?.abort();
  }
}
