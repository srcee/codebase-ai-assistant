import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import type { GrepMode, GrepRequest } from '@codebase-ai/contracts';
import {
  GREP_GLOB_MAX_CHARS,
  GREP_PATTERN_MAX_CHARS,
} from '../constants/grep-limits';

const GREP_MODES: readonly GrepMode[] = ['exact', 'word', 'regex'];

/** One line without control characters; the pattern is matched per line, so it never spans lines. */
const SINGLE_LINE = /^[^\p{Cc}]+$/u;

/** Scope rules are those of `RetrieveRequestDto`: `sourceIds` needs `projectId`, and with no scope every public project is searched. */
export class GrepRequestDto implements GrepRequest {
  @IsString()
  @MaxLength(GREP_PATTERN_MAX_CHARS)
  @Matches(SINGLE_LINE, {
    message: 'pattern must be one line without control characters',
  })
  pattern!: string;

  @IsOptional()
  @IsIn(GREP_MODES)
  mode?: GrepMode;

  @IsOptional()
  @IsBoolean()
  caseSensitive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(GREP_GLOB_MAX_CHARS)
  @Matches(SINGLE_LINE, {
    message: 'pathGlob must be one line without control characters',
  })
  pathGlob?: string;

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
}
