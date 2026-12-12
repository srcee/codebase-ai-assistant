import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class FolderListingQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  root!: string;

  /** Forward-slash path below the root; the service refuses anything unsafe. */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  path?: string;
}
