import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import type { SourceKind, SourceOrigin } from '@codebase-ai/contracts';
import { trimString } from '../../projects/utils/trim-string';

const isUpload = (body: AddSourceDto) => body.origin === 'upload';

/** A linked folder (`root` and `path` from the folder browser) or an upload source (`name` only). */
export class AddSourceDto {
  @IsIn(['code_repository', 'document_collection'])
  kind!: SourceKind;

  @IsOptional()
  @IsIn(['folder', 'upload'])
  origin?: SourceOrigin;

  @ValidateIf((body: AddSourceDto) => !isUpload(body))
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  root?: string;

  /** Forward-slash path below the root; the folder browser service refuses anything unsafe. */
  @ValidateIf((body: AddSourceDto) => !isUpload(body))
  @IsString()
  @MaxLength(4096)
  path?: string;

  // Required for an upload source, which has no folder to take a name from.
  @ValidateIf((body: AddSourceDto) => isUpload(body) || body.name !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}]+$/u, {
    message: 'name must not contain control characters',
  })
  name?: string;
}
