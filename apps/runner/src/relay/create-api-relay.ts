import { connect, createServer, type Server } from 'node:net';

/** Lets a tool in this container reach the API on loopback; the socket behind it goes straight to the API, so a token is always required. */
export function createApiRelay(apiSocketPath: string): Server {
  return createServer((client) => {
    const upstream = connect(apiSocketPath);
    const close = () => {
      client.destroy();
      upstream.destroy();
    };
    client.on('error', close);
    upstream.on('error', close);
    client.pipe(upstream);
    upstream.pipe(client);
  });
}
