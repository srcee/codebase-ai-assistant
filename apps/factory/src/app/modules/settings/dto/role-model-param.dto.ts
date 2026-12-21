import { IsIn, IsUUID } from 'class-validator';
import {
  AGENT_ROLES,
  type AgentRole,
} from '../../../database/schema/shared/values';

export class RoleModelParam {
  @IsUUID()
  projectId!: string;

  @IsIn(AGENT_ROLES)
  role!: AgentRole;
}
