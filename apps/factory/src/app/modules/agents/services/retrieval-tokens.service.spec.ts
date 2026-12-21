import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { ProjectNotPublicError } from '../errors/project-not-public.error';
import { RetrievalTokensService } from './retrieval-tokens.service';

describe('RetrievalTokensService', () => {
  const projectId = '3f0f6c5e-8d3b-4f8e-9d58-0c7a9d0c2222';
  const build = (egress: Record<string, jest.Mock>) =>
    new RetrievalTokensService(egress as never);

  it('asks the API for a token limited to the project and returns it', async () => {
    const post = jest
      .fn()
      .mockResolvedValue({ id: 'id-1', token: 'caa_rt_x', expiresAt: 'x' });
    const service = build({
      postAssistantJson: post,
      deleteAssistant: jest.fn(),
    });

    await expect(service.mint('job-1', projectId, 900)).resolves.toEqual({
      id: 'id-1',
      token: 'caa_rt_x',
    });
    expect(post).toHaveBeenCalledWith('/retrieve/tokens', {
      projectId,
      ttlSeconds: 900,
    });
  });

  it('reports a project that is no longer shared and tolerates every other failure', async () => {
    const post = jest
      .fn()
      .mockRejectedValueOnce(new FactoryEgressError('http', 403))
      .mockRejectedValueOnce(new FactoryEgressError('network'));
    const service = build({
      postAssistantJson: post,
      deleteAssistant: jest.fn(),
    });

    await expect(service.mint('job-1', projectId, 900)).rejects.toBeInstanceOf(
      ProjectNotPublicError,
    );
    await expect(service.mint('job-1', projectId, 900)).resolves.toBeNull();
  });

  it('revokes a token and ignores a failed revoke', async () => {
    const del = jest.fn().mockRejectedValue(new FactoryEgressError('network'));
    const service = build({
      postAssistantJson: jest
        .fn()
        .mockResolvedValue({ id: 'id-1', token: 't', expiresAt: 'x' }),
      deleteAssistant: del,
    });
    await service.mint('job-1', projectId, 900);

    await expect(service.revoke('job-1', 'id-1')).resolves.toBeUndefined();

    expect(del).toHaveBeenCalledWith('/retrieve/tokens/id-1');
  });

  it('revokes everything a job still holds', async () => {
    const del = jest.fn().mockResolvedValue(undefined);
    const post = jest
      .fn()
      .mockResolvedValueOnce({ id: 'a', token: 't', expiresAt: 'x' })
      .mockResolvedValueOnce({ id: 'b', token: 't', expiresAt: 'x' });
    const service = build({ postAssistantJson: post, deleteAssistant: del });
    await service.mint('job-1', projectId, 900);
    await service.mint('job-1', projectId, 900);
    await service.mint('job-2', projectId, 900).catch(() => undefined);

    await service.revokeAll('job-1');

    expect(del.mock.calls.map(([path]) => path).sort()).toEqual([
      '/retrieve/tokens/a',
      '/retrieve/tokens/b',
    ]);
  });
});
