import { IsIn, IsOptional } from 'class-validator';

export class CompleteUploadQueryDto {
  /** `true` on the last batch of an upload: it starts the one index job. */
  @IsOptional()
  @IsIn(['true', 'false'])
  complete?: 'true' | 'false';
}
