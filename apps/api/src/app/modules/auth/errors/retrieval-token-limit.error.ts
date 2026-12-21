import { HttpException, HttpStatus } from '@nestjs/common';

export class RetrievalTokenLimitError extends HttpException {
  constructor() {
    super('Too many active retrieval tokens', HttpStatus.TOO_MANY_REQUESTS);
    this.name = 'RetrievalTokenLimitError';
  }
}
