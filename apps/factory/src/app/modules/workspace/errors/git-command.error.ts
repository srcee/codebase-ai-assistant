export class GitCommandError extends Error {
  constructor(
    readonly subcommand: string,
    readonly exitCode: number | null,
    readonly timedOut = false,
  ) {
    // Git output can carry remote URLs and paths, so it never reaches the message.
    super(
      timedOut
        ? `Git ${subcommand} timed out`
        : `Git ${subcommand} failed${exitCode === null ? '' : ` (exit ${exitCode})`}`,
    );
    this.name = 'GitCommandError';
  }
}
