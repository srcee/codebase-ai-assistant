import { buildInvocation } from './build-invocation';

describe('buildInvocation', () => {
  it('starts the runtime by name outside Windows', () => {
    expect(
      buildInvocation('claude', ['-p', '--max-turns', '5'], 'linux'),
    ).toEqual({
      kind: 'exec',
      file: 'claude',
      args: ['-p', '--max-turns', '5'],
    });
  });

  it('builds a checked command line on Windows and quotes paths with spaces', () => {
    expect(
      buildInvocation(
        'claude',
        ['--mcp-config', 'C:\\Users\\A B\\mcp.json'],
        'win32',
      ),
    ).toEqual({
      kind: 'shell',
      command: 'claude --mcp-config "C:\\Users\\A B\\mcp.json"',
    });
  });

  it('accepts Windows short paths with a tilde', () => {
    expect(
      buildInvocation('claude', ['C:\\Users\\RUNNER~1\\mcp.json'], 'win32'),
    ).toEqual({
      kind: 'shell',
      command: 'claude C:\\Users\\RUNNER~1\\mcp.json',
    });
  });

  it.each(['a&b', 'a|b', 'a;b', '$(x)', 'a"b', 'a%PATH%', 'a>b', 'a\nb'])(
    'refuses the argument %j on Windows',
    (argument) => {
      expect(() => buildInvocation('claude', [argument], 'win32')).toThrow(
        'unsafe argument',
      );
    },
  );
});
