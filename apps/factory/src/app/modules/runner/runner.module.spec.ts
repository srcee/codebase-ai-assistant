import { loadFactoryConfig } from '../../config/factory-config';
import { ContainerRunnerAdapter } from './adapters/container/container-runner.adapter';
import { HostRunnerAdapter } from './adapters/host/host-runner.adapter';
import { selectRunner } from './runner.module';

describe('selectRunner', () => {
  it('uses the runner container by default', () => {
    const warn = jest.fn();

    expect(selectRunner(loadFactoryConfig({}), { warn })).toBeInstanceOf(
      ContainerRunnerAdapter,
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('runs on the host only when asked to, and warns about it', () => {
    const warn = jest.fn();

    expect(
      selectRunner(loadFactoryConfig({ FACTORY_RUNNER: 'host' }), { warn }),
    ).toBeInstanceOf(HostRunnerAdapter);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('trusted'));
  });
});
