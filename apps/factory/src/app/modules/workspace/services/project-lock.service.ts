import { Injectable } from '@nestjs/common';

/** Serializes operations that touch one project's shared clone. */
@Injectable()
export class ProjectLockService {
  private readonly tails = new Map<string, Promise<unknown>>();

  async runExclusive<T>(
    projectId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = this.tails.get(projectId) ?? Promise.resolve();
    const current = previous.then(operation, operation);
    const tail = current.catch(() => undefined);
    this.tails.set(projectId, tail);
    try {
      return await current;
    } finally {
      if (this.tails.get(projectId) === tail) this.tails.delete(projectId);
    }
  }
}
