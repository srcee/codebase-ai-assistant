import { loadRunnerConfig } from './runner-config';

describe('loadRunnerConfig', () => {
  it('has container defaults and no relay without an API socket', () => {
    expect(loadRunnerConfig({})).toEqual({
      socketPath: '/run/runner/runner.sock',
      workRoot: '/work',
      apiSocketPath: undefined,
      relayPort: 3000,
      maxConcurrent: 16,
    });
  });

  it('reads overrides and treats empty values as unset', () => {
    expect(
      loadRunnerConfig({
        RUNNER_SOCKET: '/tmp/r.sock',
        RUNNER_WORK_ROOT: '/jobs',
        RUNNER_API_SOCKET: '/run/api.sock',
        RUNNER_RELAY_PORT: '3001',
        RUNNER_MAX_CONCURRENT: '',
      }),
    ).toMatchObject({
      socketPath: '/tmp/r.sock',
      workRoot: '/jobs',
      apiSocketPath: '/run/api.sock',
      relayPort: 3001,
      maxConcurrent: 16,
    });
  });

  it('rejects an invalid value', () => {
    expect(() => loadRunnerConfig({ RUNNER_RELAY_PORT: '0' })).toThrow(
      'RUNNER_RELAY_PORT',
    );
  });
});
