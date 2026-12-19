import { Module } from '@nestjs/common';
import { FactoryTokenService } from './services/factory-token.service';

@Module({
  providers: [FactoryTokenService],
  exports: [FactoryTokenService],
})
export class AuthModule {}
