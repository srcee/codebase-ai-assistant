import type {
  FactoryModelConnection,
  FactoryModelProtocol,
} from '../../../config/factory-config';

export interface ModelConnectionResponse {
  id: string;
  label: string;
  protocol: FactoryModelProtocol;
  models: FactoryModelConnection['models'];
}

export interface RoleModelResponse {
  role: string;
  connectionId: string;
  model: string;
}
