import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import type {
  AddLinkedSourceRequest,
  SourceKind,
} from '@codebase-ai/contracts';
import { trimString } from '../../projects/utils/trim-string';

export class AddLinkedSourceDto implements AddLinkedSourceRequest {
  @IsIn(['code_repository', 'document_collection'])
  kind!: SourceKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  root!: string;

  /** Forward-slash path below the root; the folder browser service refuses anything unsafe. */
  @IsString()
  @MaxLength(4096)
  path!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}]+$/u, {
    message: 'name must not contain control characters',
  })
  name?: string;
}
