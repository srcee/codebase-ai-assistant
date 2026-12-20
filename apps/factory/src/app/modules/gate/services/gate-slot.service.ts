import { Inject, Injectable } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';

/** Machine-wide gate limit. A slot number doubles as FACTORY_JOB_SLOT, so parallel gates never share one. */
@Injectable()
export class GateSlotService {
  private readonly held = new Set<number>();

  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  tryAcquire(): number | null {
    for (let slot = 0; slot < this.config.maxConcurrentGates; slot += 1) {
      if (!this.held.has(slot)) {
        this.held.add(slot);
        return slot;
      }
    }
    return null;
  }

  release(slot: number): void {
    this.held.delete(slot);
  }

  inUse(): number {
    return this.held.size;
  }
}
