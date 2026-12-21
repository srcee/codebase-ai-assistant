import { FACTORY_COMMENT_MARKER } from '../constants/factory-comment-marker';

const MAX_COMMENT_LENGTH = 2000;
const ZERO_WIDTH_SPACE = '\u200b';

/** Model-written text is capped and cannot notify anyone with an @mention. */
export function formatIssueComment(text: string): string {
  const trimmed = text.trim();
  const capped =
    trimmed.length > MAX_COMMENT_LENGTH
      ? `${trimmed.slice(0, MAX_COMMENT_LENGTH)}…`
      : trimmed;
  return `${capped.replace(/@/g, `@${ZERO_WIDTH_SPACE}`)}\n\n${FACTORY_COMMENT_MARKER}`;
}

export const isFactoryComment = (body: string): boolean =>
  body.includes(FACTORY_COMMENT_MARKER);
