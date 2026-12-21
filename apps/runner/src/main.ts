import { start } from './start';

start()
  .then((runner) => {
    const stop = () => void runner.close().then(() => process.exit(0));
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
  })
  .catch((error: unknown) => {
    process.stderr.write(
      `runner failed to start: ${error instanceof Error ? error.message : 'error'}\n`,
    );
    process.exit(1);
  });
