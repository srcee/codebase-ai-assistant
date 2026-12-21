import { baseEnvironment } from './base-environment';

describe('baseEnvironment', () => {
  it('keeps the path, home, and locale variables and drops everything else', () => {
    const environment = baseEnvironment({
      PATH: '/bin',
      HOME: '/home/node',
      LANG: 'C',
      LC_ALL: 'C',
      GITHUB_COM_TOKEN: 'secret',
      FACTORY_DATABASE_URL: 'postgres://factory@db/factory',
    });

    expect(environment).toEqual({
      PATH: '/bin',
      HOME: '/home/node',
      LANG: 'C',
      LC_ALL: 'C',
    });
  });

  it('skips variables that are not set', () => {
    expect(baseEnvironment({ PATH: undefined, TZ: 'UTC' })).toEqual({
      TZ: 'UTC',
    });
  });
});
