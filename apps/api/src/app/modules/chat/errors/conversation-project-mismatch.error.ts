import { ConflictException } from '@nestjs/common';

export class ConversationProjectMismatchError extends ConflictException {
  constructor() {
    super(
      'This conversation belongs to another project; start a new chat to ask about a different project.',
    );
    this.name = 'ConversationProjectMismatchError';
  }
}
