import { createServer, type Server, type ServerResponse } from 'node:http';
import {
  RunnerAsRootError,
  commandWireRequestSchema,
  execCommand,
} from '@codebase-ai/server-command-runner';
import type { RunnerConfig } from '../config/runner-config';
import { logLine } from '../utils/log-line';
import { BodyTooLargeError, readJsonBody } from '../utils/read-json-body';
import { resolveWorkDirectory } from '../utils/resolve-work-directory';

const BODY_LIMIT_BYTES = 8 * 1024 * 1024;

function respond(response: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  response.end(payload);
}

/** Executes commands for the factory: the only thing it exposes is `POST /exec` plus a health probe. */
export function createRunnerServer(config: RunnerConfig): Server {
  let running = 0;

  const exec = async (
    body: unknown,
    response: ServerResponse,
  ): Promise<void> => {
    const parsed = commandWireRequestSchema.safeParse(body);
    if (!parsed.success)
      return respond(response, 400, { error: 'invalid_request' });
    const cwd = await resolveWorkDirectory(config.workRoot, parsed.data.cwd);
    if (!cwd) return respond(response, 403, { error: 'cwd_outside_work_root' });
    if (running >= config.maxConcurrent) {
      return respond(response, 503, { error: 'busy' });
    }
    // A client that goes away (abort, timeout, restart) stops the command and its children.
    const controller = new AbortController();
    const onClose = () => controller.abort();
    response.on('close', onClose);
    running += 1;
    try {
      const result = await execCommand({
        ...parsed.data,
        cwd,
        signal: controller.signal,
      });
      logLine(
        `exec exit=${result.exitCode ?? 'none'} timedOut=${result.timedOut} aborted=${result.aborted} duration=${result.durationMs}ms`,
      );
      if (!response.destroyed) respond(response, 200, result);
    } catch (error) {
      const root = error instanceof RunnerAsRootError;
      logLine(`exec failed reason=${root ? 'root' : 'error'}`);
      if (!response.destroyed) {
        respond(response, 500, { error: root ? 'runner_as_root' : 'failed' });
      }
    } finally {
      running -= 1;
      response.off('close', onClose);
    }
  };

  return createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      return respond(response, 200, { status: 'ok' });
    }
    if (request.method !== 'POST' || request.url !== '/exec') {
      return respond(response, 404, { error: 'not_found' });
    }
    readJsonBody(request, BODY_LIMIT_BYTES)
      .then((body) => exec(body, response))
      .catch((error: unknown) => {
        if (response.headersSent) return;
        respond(response, error instanceof BodyTooLargeError ? 413 : 400, {
          error:
            error instanceof BodyTooLargeError
              ? 'too_large'
              : 'invalid_request',
        });
      });
  });
}
