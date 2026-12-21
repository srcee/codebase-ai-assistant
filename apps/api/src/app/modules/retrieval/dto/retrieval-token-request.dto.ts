import { IsInt, IsUUID, Max, Min } from 'class-validator';
import type { RetrievalTokenRequest } from '@codebase-ai/contracts';

export class RetrievalTokenRequestDto implements RetrievalTokenRequest {
  @IsUUID()
  projectId!: string;

  @IsInt()
  @Min(60)
  @Max(14400)
  ttlSeconds!: number;
}
