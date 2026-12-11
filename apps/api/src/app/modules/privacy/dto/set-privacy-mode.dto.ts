import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type {
  PrivacyMode,
  SetPrivacyModeRequest,
} from '@codebase-ai/contracts';

export class SetPrivacyModeDto implements SetPrivacyModeRequest {
  @IsIn(['local', 'shareable'])
  mode!: PrivacyMode;

  // Not trimmed: the user must type the stored name exactly.
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  confirmName?: string;
}
