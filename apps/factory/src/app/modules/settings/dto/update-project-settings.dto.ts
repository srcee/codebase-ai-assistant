import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateProjectSettingsDto {
  @IsInt()
  @Min(1)
  @Max(16)
  concurrency!: number;

  @IsString()
  @MaxLength(2000)
  @Matches(/^[^\0]*$/)
  checksCommand!: string;

  @IsInt()
  @Min(10)
  @Max(7200)
  checkTimeoutSeconds!: number;

  @IsObject()
  checkEnvironment!: Record<string, string>;

  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  protectedPaths!: string[];

  @IsInt()
  @Min(0)
  @Max(720)
  worktreeRetentionHours!: number;
}
