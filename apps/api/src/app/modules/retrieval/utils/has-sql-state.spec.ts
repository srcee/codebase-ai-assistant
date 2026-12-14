import { hasSqlState } from './has-sql-state';

describe('hasSqlState', () => {
  it('finds the state on the error itself', () => {
    expect(hasSqlState({ code: '2201B' }, '2201B')).toBe(true);
  });

  it('finds the state on a wrapped cause', () => {
    const wrapped = Object.assign(new Error('Failed query'), {
      cause: { code: '2201B' },
    });
    expect(hasSqlState(wrapped, '2201B')).toBe(true);
  });

  it.each([undefined, null, 'text', 42, new Error('x'), { code: '57014' }])(
    'does not match %p',
    (error) => {
      expect(hasSqlState(error, '2201B')).toBe(false);
    },
  );

  it('stops on a cause that loops back', () => {
    const looped: { cause?: unknown } = {};
    looped.cause = looped;
    expect(hasSqlState(looped, '2201B')).toBe(false);
  });
});
