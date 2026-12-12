import { BadRequestException } from '@nestjs/common';

/** One fixed message for every refusal, so a caller cannot probe the filesystem. */
export class FolderRejectedError extends BadRequestException {
  constructor() {
    super('Folder is not available.');
    this.name = 'FolderRejectedError';
  }
}
