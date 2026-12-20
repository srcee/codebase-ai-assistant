/** Orders jobs so each project gets one turn per round, oldest waiting job first. Input must be oldest first. */
export function interleaveByProject<T extends { projectId: string }>(
  jobs: readonly T[],
): T[] {
  const queues = new Map<string, T[]>();
  for (const job of jobs) {
    const queue = queues.get(job.projectId) ?? [];
    queue.push(job);
    queues.set(job.projectId, queue);
  }
  const ordered: T[] = [];
  const lists = [...queues.values()];
  for (let round = 0; ordered.length < jobs.length; round += 1) {
    for (const list of lists) {
      if (round < list.length) ordered.push(list[round]);
    }
  }
  return ordered;
}
