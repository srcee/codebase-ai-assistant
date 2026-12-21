import { RoutingService } from './routing.service';

describe('RoutingService', () => {
  const routing = new RoutingService();
  const all = { reviewSecurity: true, reviewUx: true, reviewUi: true };

  it.each([
    [{ risk: 'low', surfaces: [] }, ['code']],
    [{ risk: null, surfaces: ['api', 'data'] }, ['code']],
    [{ risk: 'medium', surfaces: ['ui'] }, ['code', 'ux', 'ui']],
    [{ risk: 'low', surfaces: ['security'] }, ['code', 'security']],
    [{ risk: 'high', surfaces: [] }, ['code', 'security']],
    [
      { risk: 'high', surfaces: ['ui', 'security'] },
      ['code', 'ux', 'ui', 'security'],
    ],
  ])('routes %j to %j', (input, expected) => {
    expect(routing.reviewersFor({ ...all, ...input })).toEqual(expected);
  });

  it('lets settings switch off the specialist reviewers', () => {
    const input = { risk: 'high', surfaces: ['ui', 'security'] };

    expect(
      routing.reviewersFor({ ...all, ...input, reviewSecurity: false }),
    ).toEqual(['code', 'ux', 'ui']);
    expect(
      routing.reviewersFor({
        ...all,
        ...input,
        reviewUx: false,
        reviewUi: false,
      }),
    ).toEqual(['code', 'security']);
  });

  it('never drops the code reviewer, even with every toggle off', () => {
    expect(
      routing.reviewersFor({
        risk: 'high',
        surfaces: ['ui', 'security'],
        reviewSecurity: false,
        reviewUx: false,
        reviewUi: false,
      }),
    ).toEqual(['code']);
  });
});
