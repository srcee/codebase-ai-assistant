import {
  environmentToText,
  parseEnvironmentText,
  parsePathsText,
  pathsToText,
} from './factory-settings-text';

describe('environment text', () => {
  it('round-trips NAME=value lines', () => {
    const environment = {
      NX_DAEMON: 'false',
      // eslint-disable-next-line no-template-curly-in-string -- the factory fills this placeholder
      PORT: '4300+${FACTORY_JOB_SLOT}',
    };

    expect(parseEnvironmentText(environmentToText(environment))).toEqual({
      ok: true,
      value: environment,
    });
  });

  it('skips blank lines, trims, and keeps equals signs in the value', () => {
    expect(parseEnvironmentText('\n A = b=c \r\n\n')).toEqual({
      ok: true,
      value: { A: 'b=c' },
    });
  });

  it('reports the first line without a name', () => {
    expect(parseEnvironmentText('OK=1\nbroken\nX=2')).toEqual({
      ok: false,
      line: 2,
    });
    expect(parseEnvironmentText('=value')).toEqual({ ok: false, line: 1 });
  });
});

describe('path text', () => {
  it('splits one glob per line and drops blanks', () => {
    expect(parsePathsText('.github/**\n\n  docker/ \r\n')).toEqual([
      '.github/**',
      'docker/',
    ]);
    expect(pathsToText(['a', 'b'])).toBe('a\nb');
  });
});
