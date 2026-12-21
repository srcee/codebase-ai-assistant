import { Injectable } from '@nestjs/common';
import type { ReviewKind } from '../../../database/schema/shared/values';

export interface RoutingInput {
  risk: string | null;
  surfaces: string[];
  reviewSecurity: boolean;
  reviewUx: boolean;
  reviewUi: boolean;
}

/** Picks the reviewers a change needs from the intake's risk and surfaces; the code reviewer always runs. */
@Injectable()
export class RoutingService {
  reviewersFor(input: RoutingInput): ReviewKind[] {
    const kinds: ReviewKind[] = ['code'];
    if (input.surfaces.includes('ui')) {
      if (input.reviewUx) kinds.push('ux');
      if (input.reviewUi) kinds.push('ui');
    }
    if (
      input.reviewSecurity &&
      (input.surfaces.includes('security') || input.risk === 'high')
    ) {
      kinds.push('security');
    }
    return kinds;
  }
}
