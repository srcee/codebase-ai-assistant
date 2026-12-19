import { SetMetadata } from '@nestjs/common';

export const FACTORY_PUBLIC_ROUTE = 'factory-public-route';
export const FactoryPublic = (): MethodDecorator =>
  SetMetadata(FACTORY_PUBLIC_ROUTE, true);
