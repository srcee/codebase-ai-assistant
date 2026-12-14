import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { RetrieveRequest } from '@codebase-ai/contracts';
import { RETRIEVE_MAX_LIMIT } from '../constants/retrieve-limits';

/** ExternalScopeService rejects `sourceIds` without `projectId`; with no scope, every public project is searched. */
export class RetrieveRequestDto implements RetrieveRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  query!: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  sourceIds?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RETRIEVE_MAX_LIMIT)
  limit?: number;
}
