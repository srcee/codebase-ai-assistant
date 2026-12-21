import { RetrievalTokenLimitError } from '../errors/retrieval-token-limit.error';
import { RetrievalTokenService } from './retrieval-token.service';

describe('RetrievalTokenService', () => {
  const projectId = '5f0b6a0e-8d3b-4f8e-9d58-0c7a9d0c1111';
  const start = new Date('2030-01-01T00:00:00Z');
  const later = (seconds: number) => new Date(start.getTime() + seconds * 1000);

  it('issues a token that names its project until it expires', () => {
    const service = new RetrievalTokenService();

    const issued = service.issue(projectId, 600, start);

    expect(issued.expiresAt).toEqual(later(600));
    expect(service.verify(issued.token, later(599))).toEqual({
      tokenId: issued.id,
      projectId,
      expiresAt: later(600),
    });
    expect(service.verify(issued.token, later(600))).toBeUndefined();
  });

  it('knows no token it did not issue and never stores the token itself', () => {
    const service = new RetrievalTokenService();
    const issued = service.issue(projectId, 600, start);

    expect(service.verify(`${issued.token}x`, start)).toBeUndefined();
    expect(service.verify('', start)).toBeUndefined();
    expect(
      JSON.stringify([...(service['grants'] as Map<string, unknown>)]),
    ).not.toContain(issued.token);
  });

  it('issues different tokens each time', () => {
    const service = new RetrievalTokenService();

    expect(service.issue(projectId, 60, start).token).not.toBe(
      service.issue(projectId, 60, start).token,
    );
  });

  it('stops honoring a revoked token and reports unknown ids', () => {
    const service = new RetrievalTokenService();
    const issued = service.issue(projectId, 600, start);

    expect(service.revoke(issued.id)).toBe(true);
    expect(service.verify(issued.token, start)).toBeUndefined();
    expect(service.revoke(issued.id)).toBe(false);
  });

  it('refuses new tokens when too many are active and frees expired ones', () => {
    const service = new RetrievalTokenService();
    for (let count = 0; count < 200; count += 1) {
      service.issue(projectId, 60, start);
    }

    expect(() => service.issue(projectId, 60, start)).toThrow(
      RetrievalTokenLimitError,
    );
    expect(() => service.issue(projectId, 60, later(61))).not.toThrow();
  });
});
