import { extractJson } from './extract-json';

describe('extractJson', () => {
  it('reads plain JSON and one fenced block', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('```\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it.each(['', 'Sure! {"a":1}', '{"a":', '```json\n{"a":1}\n``` and more'])(
    'returns undefined for %p',
    (text) => {
      expect(extractJson(text)).toBeUndefined();
    },
  );
});
