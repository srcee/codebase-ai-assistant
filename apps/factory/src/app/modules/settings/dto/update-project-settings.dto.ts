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
  IsIn,
} from 'class-validator';
import {
  AGENT_RUNTIMES,
  type AgentRuntimeId,
} from '../../../database/schema/shared/values';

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

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxRounds?: number;

  @IsOptional()
  @IsBoolean()
  reviewSecurity?: boolean;

  @IsOptional()
  @IsBoolean()
  reviewUx?: boolean;

  @IsOptional()
  @IsBoolean()
  reviewUi?: boolean;

  @IsOptional()
  @IsIn(AGENT_RUNTIMES)
  builderRuntime?: AgentRuntimeId | null;

  @IsOptional()
  @IsInt()
  @Min(300)
  @Max(7200)
  runtimeTimeoutSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(200)
  runtimeMaxTurns?: number;
}
