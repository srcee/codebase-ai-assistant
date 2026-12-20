import { IsUUID } from 'class-validator';

export class JobIdParam {
  @IsUUID()
  id!: string;
}
