import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class LinkFactoryProjectDto {
  @IsString()
  @Matches(/^[a-z0-9-]{1,64}$/)
  hostId!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_.-]{1,100}$/)
  owner!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_.-]{1,100}$/)
  repo!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @Matches(/^[^\p{Cc}]+$/u)
  baseBranch!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(/^[^\p{Cc}]+$/u)
  label!: string;
}
