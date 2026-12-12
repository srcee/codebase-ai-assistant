import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { RelinkSourceRequest } from '@codebase-ai/contracts';

export class RelinkSourceDto implements RelinkSourceRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  root!: string;

  @IsString()
  @MaxLength(4096)
  path!: string;
}
