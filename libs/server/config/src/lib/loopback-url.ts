// WHATWG parsing lower-cases hosts, brackets IPv6 and normalizes forms such as 127.1.
const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface LoopbackUrlOptions {
  /** Name used in error messages, for example the environment variable. */
  name: string;
  /** Allows a path such as `/api`; a query or fragment is never allowed. */
  allowPath?: boolean;
}

/** Messages name the rule and never echo the rejected value. */
export class LoopbackUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoopbackUrlError';
  }
}

/** Returns the parsed URL of an http address on this machine, or throws without echoing the input. */
export function validateLoopbackUrl(
  raw: string,
  { name, allowPath = false }: LoopbackUrlOptions,
): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LoopbackUrlError(`${name} is not a valid URL`);
  }
  if (url.protocol !== 'http:') {
    throw new LoopbackUrlError(`${name} must use http`);
  }
  if (url.username || url.password) {
    throw new LoopbackUrlError(`${name} must not contain credentials`);
  }
  if (allowPath) {
    if (url.search || url.hash) {
      throw new LoopbackUrlError(`${name} must not have a query or fragment`);
    }
  } else if (url.pathname !== '/' || url.search || url.hash) {
    throw new LoopbackUrlError(
      `${name} must not have a path, query or fragment`,
    );
  }
  if (!LOOPBACK_HOSTNAMES.has(url.hostname)) {
    throw new LoopbackUrlError(
      `${name} host must be localhost, 127.0.0.1 or ::1`,
    );
  }
  return url;
}
