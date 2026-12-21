import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  IsBoolean,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  IsOptional,
  IsNumber,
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

  @IsOptional()
  @IsString()
  defaultConnectionId?: string | null;

  @IsOptional()
  @IsString()
  defaultModel?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  budgetUsd?: number | null;

  @IsOptional()
  @IsBoolean()
  autoStart?: boolean;
}
