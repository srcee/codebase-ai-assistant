/** One line per event; never carries a body, an environment, or command output. */
export function logLine(message: string): void {
  process.stdout.write(`${new Date().toISOString()} ${message}\n`);
}
