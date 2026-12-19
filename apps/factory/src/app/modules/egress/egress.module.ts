import { Module } from '@nestjs/common';
import { FactoryEgressHttpClient } from './services/factory-egress-http-client.service';

@Module({
  providers: [FactoryEgressHttpClient],
  exports: [FactoryEgressHttpClient],
})
export class FactoryEgressModule {}
