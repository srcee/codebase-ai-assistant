/** A 400 carries a fixed, value-free message from the API's validation; anything else gets the generic text. */
const MAX_MESSAGE_CHARS = 300;

export async function readBadRequestMessage(
  response: Response,
): Promise<string | undefined> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return undefined;
  }
  const message = (body as { message?: unknown } | null)?.message;
  const text = Array.isArray(message)
    ? message.filter((part) => typeof part === 'string').join('; ')
    : message;
  if (typeof text !== 'string') return undefined;
  const clean = text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  return clean === '' ? undefined : clean.slice(0, MAX_MESSAGE_CHARS);
}
