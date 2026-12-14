import type {
  ProjectResponse,
  SetPrivacyModeRequest,
} from '@codebase-ai/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  faker,
  projectResponseFactory,
  settingsResponseFactory,
} from '@codebase-ai/shared-testing';
import { json, mockApi } from '../testing/mock-api';
import { render } from '../testing/render';
import App from './app';

type Routes = Parameters<typeof mockApi>[0];

const SHARING_DISABLED = 'Sharing is disabled on this machine.';
const NO_RECALL = /does not recall content already shared/;

const putBodies = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'PUT')
    .map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String(init?.body)) as SetPrivacyModeRequest,
    }));

const openProjects = async (routes: Routes) => {
  const fetchMock = mockApi(routes);
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
  await screen.findByRole('list', { name: 'Projects' });
  return fetchMock;
};

const card = (name: string) => screen.findByRole('listitem', { name });

/** Opens the project and its Settings tab, where the privacy control lives. */
const openSettings = async ({ name }: { name: string }) => {
  fireEvent.click(await screen.findByRole('button', { name: `Open ${name}` }));
  fireEvent.click(await screen.findByRole('tab', { name: 'Settings' }));
  return screen.findByRole('region', { name });
};

const sharing = (enabled: boolean) => ({
  'GET /settings': () =>
    json(
      200,
      settingsResponseFactory.build({ externalDisclosureEnabled: enabled }),
    ),
});

const withMode = (
  project: ProjectResponse,
  mode: SetPrivacyModeRequest['mode'],
) =>
  ({
    ...project,
    privacyMode: mode,
    privacyModeChangedAt: new Date().toISOString(),
  }) satisfies ProjectResponse;

describe('Project privacy', () => {
  describe('badges', () => {
    it('shows Private or Public on every project', async () => {
      const privateProject = projectResponseFactory.build({
        privacyMode: 'local',
      });
      const publicProject = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      await openProjects({
        'GET /projects': () => json(200, [privateProject, publicProject]),
      });

      expect(
        within(await card(privateProject.name)).getByText('Private'),
      ).toBeTruthy();
      expect(
        within(await card(publicProject.name)).getByText('Public'),
      ).toBeTruthy();
    });

    it('lists projects only in the scope picker, labelled with the mode', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      mockApi({ 'GET /projects': () => json(200, [project]) });
      render(<App />);

      expect(
        await screen.findByRole('option', { name: `${project.name} (public)` }),
      ).toBeTruthy();
      expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('shows the mode of the chosen project', async () => {
      const project = projectResponseFactory.build({ privacyMode: 'local' });
      mockApi({ 'GET /projects': () => json(200, [project]) });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${project.name} (private)` });

      fireEvent.change(select, { target: { value: project.id } });

      expect(screen.getByText('Private')).toBeTruthy();
    });
  });

  describe('making a project public', () => {
    const setup = async (enabled = true) => {
      const project = projectResponseFactory.build({ privacyMode: 'local' });
      let current = project;
      const fetchMock = await openProjects({
        ...sharing(enabled),
        'GET /projects': () => json(200, [current]),
        [`PUT /projects/${project.id}/privacy-mode`]: (init) => {
          const body = JSON.parse(String(init?.body)) as SetPrivacyModeRequest;
          if (body.confirmName !== project.name && body.mode === 'shareable') {
            return json(400, { message: 'The name does not match.' });
          }
          current = withMode(project, body.mode);
          return json(200, current);
        },
      });
      fireEvent.click(
        within(await openSettings(project)).getByRole('button', {
          name: `Make ${project.name} public`,
        }),
      );
      const dialog = await screen.findByRole('dialog');
      return { project, fetchMock, dialog };
    };

    it('keeps the confirm button disabled until the exact name is typed', async () => {
      const { project, fetchMock, dialog } = await setup();
      const confirm = within(dialog).getByRole('button', {
        name: 'Make public',
      }) as HTMLButtonElement;
      const input = within(dialog).getByLabelText(
        'Type the project name to confirm',
      );

      expect(confirm.disabled).toBe(true);
      fireEvent.change(input, { target: { value: `${project.name} ` } });
      expect(confirm.disabled).toBe(true);
      fireEvent.change(input, {
        target: { value: project.name.toUpperCase() + 'x' },
      });
      expect(confirm.disabled).toBe(true);
      expect(putBodies(fetchMock)).toEqual([]);

      fireEvent.change(input, { target: { value: project.name } });
      expect(confirm.disabled).toBe(false);
    });

    it('sends the typed name, closes the dialog, and shows the new badge', async () => {
      const { project, fetchMock, dialog } = await setup();

      fireEvent.change(
        within(dialog).getByLabelText('Type the project name to confirm'),
        { target: { value: project.name } },
      );
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Make public' }),
      );

      const item = await screen.findByRole('region', { name: project.name });
      expect(await within(item).findByText('Public')).toBeTruthy();
      expect(putBodies(fetchMock)).toEqual([
        {
          url: `/api/projects/${project.id}/privacy-mode`,
          body: { mode: 'shareable', confirmName: project.name },
        },
      ]);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('explains where content may go and that sharing is enabled', async () => {
      const { dialog } = await setup(true);

      expect(
        within(dialog).getByText(/may be sent to external clients/),
      ).toBeTruthy();
      expect(
        await within(dialog).findByText(/Sharing is enabled on this machine/),
      ).toBeTruthy();
    });

    it('warns in the dialog that sharing is off', async () => {
      const { dialog } = await setup(false);

      expect(
        await within(dialog).findByText(/EXTERNAL_DISCLOSURE_ENABLED/),
      ).toBeTruthy();
      expect(
        within(dialog).getByText(new RegExp(SHARING_DISABLED)),
      ).toBeTruthy();
    });

    it('shows a server error and keeps the dialog open', async () => {
      const project = projectResponseFactory.build({ privacyMode: 'local' });
      const message = faker.lorem.sentence();
      await openProjects({
        ...sharing(true),
        'GET /projects': () => json(200, [project]),
        [`PUT /projects/${project.id}/privacy-mode`]: () =>
          json(400, { message }),
      });
      fireEvent.click(
        within(await openSettings(project)).getByRole('button', {
          name: `Make ${project.name} public`,
        }),
      );
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(
        within(dialog).getByLabelText('Type the project name to confirm'),
        { target: { value: project.name } },
      );
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Make public' }),
      );

      expect((await within(dialog).findByRole('alert')).textContent).toBe(
        message,
      );
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('sends nothing when cancelled', async () => {
      const { fetchMock, dialog } = await setup();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(putBodies(fetchMock)).toEqual([]);
    });
  });

  describe('making a project private', () => {
    it('changes the mode at once, without a name', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      let current = project;
      const fetchMock = await openProjects({
        ...sharing(true),
        'GET /projects': () => json(200, [current]),
        [`PUT /projects/${project.id}/privacy-mode`]: () => {
          current = withMode(project, 'local');
          return json(200, current);
        },
      });
      const item = await openSettings(project);
      expect(within(item).getByText(NO_RECALL)).toBeTruthy();

      fireEvent.click(
        within(item).getByRole('button', {
          name: `Make ${project.name} private`,
        }),
      );

      expect(await within(item).findByText('Private')).toBeTruthy();
      expect(putBodies(fetchMock)).toEqual([
        {
          url: `/api/projects/${project.id}/privacy-mode`,
          body: { mode: 'local' },
        },
      ]);
    });

    it('shows an error when the change fails', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      const message = faker.lorem.sentence();
      await openProjects({
        ...sharing(true),
        'GET /projects': () => json(200, [project]),
        [`PUT /projects/${project.id}/privacy-mode`]: () =>
          json(404, { message }),
      });
      const item = await openSettings(project);

      fireEvent.click(
        within(item).getByRole('button', {
          name: `Make ${project.name} private`,
        }),
      );

      expect((await within(item).findByRole('alert')).textContent).toBe(
        message,
      );
    });
  });

  describe('sharing switch hint', () => {
    it('is shown on a public project when sharing is off', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      await openProjects({
        ...sharing(false),
        'GET /projects': () => json(200, [project]),
      });

      const item = await openSettings(project);
      expect(
        await within(item).findByText(new RegExp(SHARING_DISABLED)),
      ).toBeTruthy();
    });

    it('is shown when the setting cannot be read', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      await openProjects({
        'GET /settings': () => json(500, { message: faker.lorem.sentence() }),
        'GET /projects': () => json(200, [project]),
      });

      const item = await openSettings(project);
      expect(
        await within(item).findByText(new RegExp(SHARING_DISABLED)),
      ).toBeTruthy();
    });

    it('is absent when sharing is on', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      await openProjects({
        ...sharing(true),
        'GET /projects': () => json(200, [project]),
      });

      const item = await openSettings(project);
      await within(item).findByText(NO_RECALL);
      expect(within(item).queryByText(new RegExp(SHARING_DISABLED))).toBeNull();
    });

    it('is shown under the scope picker for a public project', async () => {
      const project = projectResponseFactory.build({
        privacyMode: 'shareable',
      });
      mockApi({
        ...sharing(false),
        'GET /projects': () => json(200, [project]),
      });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${project.name} (public)` });

      fireEvent.change(select, { target: { value: project.id } });

      expect(await screen.findByText(SHARING_DISABLED)).toBeTruthy();
    });

    it('is not shown for a private project', async () => {
      const project = projectResponseFactory.build({ privacyMode: 'local' });
      mockApi({
        ...sharing(false),
        'GET /projects': () => json(200, [project]),
      });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${project.name} (private)` });

      fireEvent.change(select, { target: { value: project.id } });

      expect(screen.getByText('Private')).toBeTruthy();
      expect(screen.queryByText(SHARING_DISABLED)).toBeNull();
    });
  });
});
