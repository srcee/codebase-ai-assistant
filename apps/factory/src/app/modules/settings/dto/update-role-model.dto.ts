import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateRoleModelDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  connectionId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  model!: string;
}
