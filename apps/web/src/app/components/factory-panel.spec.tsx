import { screen } from '@testing-library/react';
import { faker } from '@codebase-ai/shared-testing';
import { json, mockApi } from '../../testing/mock-api';
import { render } from '../../testing/render';
import { FactoryPanel } from './factory-panel';

describe('FactoryPanel', () => {
  it('shows an unavailable state when the factory API is down', async () => {
    mockApi({
      'GET /factory-api/factory/hosts': () =>
        json(503, { message: 'Factory unavailable' }),
      'GET /factory-api/factory/projects': () =>
        json(503, { message: 'Factory unavailable' }),
    });
    render(<FactoryPanel projectId={faker.string.uuid()} />);

    expect(await screen.findByText('Eddie unavailable')).toBeTruthy();
  });

  it('shows token status and the read-only queue for a linked public project', async () => {
    const projectId = faker.string.uuid();
    const issue = {
      number: faker.number.int({ min: 1, max: 10000 }),
      title: faker.lorem.sentence(),
      author: faker.internet.username(),
      labels: ['factory'],
      url: 'https://github.com/acme/app/issues/1',
      updatedAt: faker.date.recent().toISOString(),
    };
    mockApi({
      'GET /factory-api/factory/hosts': () =>
        json(200, [
          {
            id: 'github-com',
            label: 'GitHub.com',
            webUrl: 'https://github.com',
            tokenConfigured: true,
          },
        ]),
      'GET /factory-api/factory/projects': () =>
        json(200, [
          {
            projectId,
            name: faker.word.noun(),
            status: 'public',
            repository: {
              hostId: 'github-com',
              owner: 'acme',
              repo: 'app',
              baseBranch: 'main',
              label: 'factory',
              enabled: true,
              tokenConfigured: true,
              hostLabel: 'GitHub.com',
            },
          },
        ]),
      [`GET /factory-api/factory/projects/${projectId}/issues`]: () =>
        json(200, [issue]),
    });
    render(<FactoryPanel projectId={projectId} />);

    expect(
      await screen.findByText(/token configured · repository readable/),
    ).toBeTruthy();
    expect(
      await screen.findByRole('link', {
        name: `#${issue.number} ${issue.title}`,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('list', { name: 'Factory issue queue' }),
    ).toBeTruthy();
  });

  it('reports when the linked project is no longer public', async () => {
    const projectId = faker.string.uuid();
    mockApi({
      'GET /factory-api/factory/hosts': () =>
        json(200, [
          {
            id: 'github-com',
            label: 'GitHub.com',
            webUrl: 'https://github.com',
            tokenConfigured: true,
          },
        ]),
      'GET /factory-api/factory/projects': () =>
        json(200, [
          {
            projectId,
            name: faker.word.noun(),
            status: 'public',
            repository: {
              hostId: 'github-com',
              owner: 'acme',
              repo: 'app',
              baseBranch: 'main',
              label: 'factory',
              enabled: true,
              tokenConfigured: true,
              hostLabel: 'GitHub.com',
            },
          },
        ]),
      [`GET /factory-api/factory/projects/${projectId}/issues`]: () =>
        json(403, { message: 'Project is not public' }),
    });
    render(<FactoryPanel projectId={projectId} />);

    expect(
      await screen.findByText(
        'This project is no longer public. Eddie has stopped accessing it.',
      ),
    ).toBeTruthy();
  });

  it('keeps the repository link form available for a public project', async () => {
    const projectId = faker.string.uuid();
    mockApi({
      'GET /factory-api/factory/hosts': () =>
        json(200, [
          {
            id: 'github-com',
            label: 'GitHub.com',
            webUrl: 'https://github.com',
            tokenConfigured: true,
          },
        ]),
      'GET /factory-api/factory/projects': () =>
        json(200, [
          {
            projectId,
            name: faker.word.noun(),
            status: 'public',
            repository: null,
          },
        ]),
    });
    render(<FactoryPanel projectId={projectId} />);

    expect(
      await screen.findByRole('form', { name: 'Link factory repository' }),
    ).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Owner' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Repository' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Base branch' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Issue label' })).toBeTruthy();
  });
});
