import { Module } from '@nestjs/common';
import { ApiTokenService } from './services/api-token.service';
import { FactoryApiTokenService } from './services/factory-api-token.service';
import { RetrievalTokenService } from './services/retrieval-token.service';

@Module({
  providers: [ApiTokenService, FactoryApiTokenService, RetrievalTokenService],
  exports: [ApiTokenService, FactoryApiTokenService, RetrievalTokenService],
})
export class AuthModule {}
