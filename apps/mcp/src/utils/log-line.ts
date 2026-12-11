/** stdout carries the protocol, so every log line goes to stderr. */
export function logLine(message: string): void {
  process.stderr.write(`${message}\n`);
}
