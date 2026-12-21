import { gitHubIssueFactory } from '@codebase-ai/server-testing';
import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { GitHubRestAdapter } from './github-rest.adapter';

describe('GitHubRestAdapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('paginates, excludes pull requests, and filters exact issue labels', async () => {
    const config = loadFactoryConfig({
      GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
    });
    const host = config.githubHosts.find(
      (candidate) => candidate.id === 'github-com',
    );
    if (!host) throw new Error('Configured GitHub host missing');

    const firstPage = Array.from({ length: 100 }, () =>
      gitHubIssueFactory.build({ labels: [{ name: 'other' }] }),
    );
    const matching = gitHubIssueFactory.build({
      labels: [{ name: 'factory' }],
    });
    const otherLabel = gitHubIssueFactory.build({
      labels: [{ name: 'Factory' }],
    });
    const pullRequest = gitHubIssueFactory.build({
      labels: [{ name: 'factory' }],
      pull_request: { url: faker.internet.url() },
    });
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(firstPage), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([matching, otherLabel, pullRequest]), {
          status: 200,
        }),
      );
    const client = new FactoryEgressHttpClient(config);
    const adapter = new GitHubRestAdapter(client);

    const issues = await adapter.listOpenIssues(
      host,
      'owner',
      'repo',
      'factory',
    );

    expect(issues).toEqual([
      {
        number: matching.number,
        title: matching.title,
        author: matching.user.login,
        labels: ['factory'],
        url: `https://github.com/owner/repo/issues/${matching.number}`,
        updatedAt: matching.updated_at,
      },
    ]);
    expect(String(fetch.mock.calls[0][0])).toContain('page=1');
    expect(String(fetch.mock.calls[0][0])).toContain('labels=factory');
    expect(String(fetch.mock.calls[1][0])).toContain('page=2');
  });

  describe.each([401, 403, 404])(
    'repository check with GitHub %i',
    (status) => {
      it('reports the repository as not readable', async () => {
        const { adapter, host } = setup();
        jest
          .spyOn(global, 'fetch')
          .mockResolvedValue(new Response('{}', { status }));

        await expect(
          adapter.repositoryReadable(host, 'owner', 'repo'),
        ).resolves.toBe(false);
      });
    },
  );

  it('propagates GitHub server errors from the repository check', async () => {
    const { adapter, host } = setup();
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 500 }));

    await expect(
      adapter.repositoryReadable(host, 'owner', 'repo'),
    ).rejects.toMatchObject({ reason: 'http', status: 500 });
  });

  it('reads one issue with its state and pull request flag', async () => {
    const { adapter, host } = setup();
    const issue = gitHubIssueFactory.build({
      labels: [{ name: 'factory' }],
      state: 'closed',
    });
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(issue), { status: 200 }));

    const result = await adapter.getIssue(host, 'owner', 'repo', issue.number);

    expect(result).toMatchObject({
      number: issue.number,
      title: issue.title,
      labels: ['factory'],
      open: false,
      pullRequest: false,
    });
    expect(String(fetch.mock.calls[0][0])).toContain(
      `/repos/owner/repo/issues/${issue.number}`,
    );
  });

  it('returns null for a missing issue and propagates other failures', async () => {
    const { adapter, host } = setup();
    const fetch = jest.spyOn(global, 'fetch');
    fetch.mockResolvedValueOnce(new Response('{}', { status: 404 }));
    await expect(
      adapter.getIssue(host, 'owner', 'repo', 9),
    ).resolves.toBeNull();

    fetch.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    await expect(
      adapter.getIssue(host, 'owner', 'repo', 9),
    ).rejects.toMatchObject({ reason: 'http', status: 500 });
  });

  it('rejects an issues response with an unexpected shape', async () => {
    const { adapter, host } = setup();
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify([{ title: 1 }]), { status: 200 }),
      );

    await expect(
      adapter.listOpenIssues(host, 'owner', 'repo', 'factory'),
    ).rejects.toMatchObject({ reason: 'invalid-response' });
  });

  describe('label actor', () => {
    const labeled = (label: string, login: string | null) => ({
      event: 'labeled',
      label: { name: label },
      actor: login ? { login } : null,
    });

    it('returns who added the label last, ignoring other labels and events', async () => {
      const { adapter, host } = setup();
      const fetch = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(
          new Response(
            JSON.stringify([
              labeled('factory', 'first'),
              labeled('other', 'someone'),
              { event: 'commented' },
              labeled('factory', 'second'),
            ]),
            { status: 200 },
          ),
        );

      await expect(
        adapter.getLabelActor(host, 'owner', 'repo', 7, 'factory'),
      ).resolves.toBe('second');
      expect(String(fetch.mock.calls[0][0])).toContain(
        '/repos/owner/repo/issues/7/timeline?per_page=100&page=1',
      );
    });

    it('returns null when the label was never added or has no actor', async () => {
      const { adapter, host } = setup();
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('[]', { status: 200 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify([labeled('factory', null)]), {
            status: 200,
          }),
        );

      await expect(
        adapter.getLabelActor(host, 'owner', 'repo', 7, 'factory'),
      ).resolves.toBeNull();
      await expect(
        adapter.getLabelActor(host, 'owner', 'repo', 7, 'factory'),
      ).resolves.toBeNull();
    });

    it('reads every page, and refuses to answer when the timeline is too long to read', async () => {
      const { adapter, host } = setup();
      const filler = Array.from({ length: 100 }, () => ({
        event: 'commented',
      }));
      const fetch = jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          new Response(JSON.stringify(filler), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify([labeled('factory', 'late')]), {
            status: 200,
          }),
        );

      await expect(
        adapter.getLabelActor(host, 'owner', 'repo', 7, 'factory'),
      ).resolves.toBe('late');
      expect(fetch).toHaveBeenCalledTimes(2);

      fetch.mockImplementation(
        async () => new Response(JSON.stringify(filler), { status: 200 }),
      );
      await expect(
        adapter.getLabelActor(host, 'owner', 'repo', 7, 'factory'),
      ).rejects.toMatchObject({ reason: 'invalid-response' });
    });
  });

  describe('collaborator permission', () => {
    it.each([
      [{ permission: 'write', role_name: 'maintain' }, 'maintain'],
      [{ permission: 'read', role_name: 'triage' }, 'triage'],
      [{ permission: 'admin' }, 'admin'],
      [{ permission: 'none' }, 'none'],
      [{ role_name: 'custom-role' }, 'none'],
    ])('maps %j to %s', async (wire, expected) => {
      const { adapter, host } = setup();
      const fetch = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify(wire), { status: 200 }));

      await expect(
        adapter.getCollaboratorPermission(host, 'owner', 'repo', 'some user'),
      ).resolves.toBe(expected);
      expect(String(fetch.mock.calls[0][0])).toContain(
        '/collaborators/some%20user/permission',
      );
    });

    it('treats a non-collaborator as none and propagates other failures', async () => {
      const { adapter, host } = setup();
      const fetch = jest.spyOn(global, 'fetch');
      fetch.mockResolvedValueOnce(new Response('{}', { status: 404 }));
      await expect(
        adapter.getCollaboratorPermission(host, 'owner', 'repo', 'visitor'),
      ).resolves.toBe('none');

      fetch.mockResolvedValueOnce(new Response('{}', { status: 500 }));
      await expect(
        adapter.getCollaboratorPermission(host, 'owner', 'repo', 'visitor'),
      ).rejects.toMatchObject({ reason: 'http', status: 500 });
    });
  });
});

function setup() {
  const config = loadFactoryConfig({
    GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
  });
  const host = config.githubHosts.find(
    (candidate) => candidate.id === 'github-com',
  );
  if (!host) throw new Error('Configured GitHub host missing');
  return {
    host,
    adapter: new GitHubRestAdapter(new FactoryEgressHttpClient(config)),
  };
}
