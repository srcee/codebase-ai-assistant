import { request } from 'node:http';

export interface SocketResponse {
  status: number;
  body: Record<string, unknown>;
}

/** A request over a socket path; `abort` drops the connection the way a stopped factory would. */
export function socketRequest(
  socketPath: string,
  method: string,
  path: string,
  body?: unknown,
): { response: Promise<SocketResponse>; abort: () => void } {
  let abort = () => undefined as void;
  const response = new Promise<SocketResponse>((resolve, reject) => {
    const outgoing = request(
      { socketPath, method, path, agent: false },
      (incoming) => {
        const chunks: Buffer[] = [];
        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('end', () =>
          resolve({
            status: incoming.statusCode ?? 0,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'),
          }),
        );
      },
    );
    outgoing.on('error', reject);
    abort = () => outgoing.destroy();
    outgoing.end(
      typeof body === 'string' || body === undefined
        ? body
        : JSON.stringify(body),
    );
  });
  response.catch(() => undefined);
  return { response, abort: () => abort() };
}
