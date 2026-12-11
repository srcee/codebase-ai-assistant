import type { RetrieveRequest } from '@codebase-ai/contracts';
import { SearchRequestDto } from './search-request.dto';

/** Same limits as the debug search; with no scope every shareable source is searched. */
export class RetrieveRequestDto
  extends SearchRequestDto
  implements RetrieveRequest {}
