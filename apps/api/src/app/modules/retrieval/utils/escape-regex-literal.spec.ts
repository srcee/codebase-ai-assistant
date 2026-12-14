import { escapeRegexLiteral } from './escape-regex-literal';

describe('escapeRegexLiteral', () => {
  it('matches the text literally', () => {
    const text = 'a.b*c+d?(e)[f]{g}|h^i$j\\k';
    expect(new RegExp(`^${escapeRegexLiteral(text)}$`).test(text)).toBe(true);
    expect(new RegExp(`^${escapeRegexLiteral(text)}$`).test('axb')).toBe(false);
  });

  it('leaves plain text alone', () => {
    expect(escapeRegexLiteral('findingsReport_1')).toBe('findingsReport_1');
  });
});
