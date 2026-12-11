import { start } from './start';

start(process.env).catch(() => {
  // The error is not printed: it could hold input or paths.
  process.stderr.write('codebase-ai MCP server: failed to start.\n');
  process.exit(1);
});
