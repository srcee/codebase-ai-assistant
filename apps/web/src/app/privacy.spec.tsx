import type { SetPrivacyModeRequest } from '@codebase-ai/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  codebaseResponseFactory,
  documentCollectionResponseFactory,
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

const openSources = async (routes: Routes) => {
  const fetchMock = mockApi(routes);
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Sources' }));
  await screen.findByRole('heading', { name: 'Repositories' });
  return fetchMock;
};

const card = (name: string) => screen.findByRole('listitem', { name });

const sharing = (enabled: boolean) => ({
  'GET /settings': () =>
    json(
      200,
      settingsResponseFactory.build({ externalDisclosureEnabled: enabled }),
    ),
});

describe('Source privacy', () => {
  describe('badges', () => {
    it('shows Private or Public on every source', async () => {
      const privateRepository = codebaseResponseFactory.build({
        privacyMode: 'local',
      });
      const publicCollection = documentCollectionResponseFactory.build({
        privacyMode: 'shareable',
      });
      await openSources({
        'GET /codebases': () => json(200, [privateRepository]),
        'GET /document-collections': () => json(200, [publicCollection]),
      });

      const repository = await card(privateRepository.name);
      expect(within(repository).getByText('Private')).toBeTruthy();
      const collection = await card(publicCollection.name);
      expect(within(collection).getByText('Public')).toBeTruthy();
    });

    it('labels the scope picker options with the mode', async () => {
      const project = projectResponseFactory.build({
        effectiveMode: 'shareable',
        shareableSourceCount: 1,
        localSourceCount: 0,
      });
      const codebase = codebaseResponseFactory.build({ privacyMode: 'local' });
      mockApi({
        'GET /projects': () => json(200, [project]),
        'GET /codebases': () => json(200, [codebase]),
      });
      render(<App />);

      expect(
        await screen.findByRole('option', { name: `${project.name} (public)` }),
      ).toBeTruthy();
      expect(
        screen.getByRole('option', { name: `${codebase.name} (private)` }),
      ).toBeTruthy();
    });

    it('summarizes the effective mode and public count of a project', async () => {
      const project = projectResponseFactory.build({
        effectiveMode: 'local',
        shareableSourceCount: 1,
        localSourceCount: 2,
      });
      mockApi({ 'GET /projects': () => json(200, [project]) });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${project.name} (private)` });

      fireEvent.change(select, { target: { value: `project:${project.id}` } });

      expect(screen.getByText('Private')).toBeTruthy();
      expect(screen.getByText('1 of 3 sources public')).toBeTruthy();
    });

    it('shows the mode of a single selected source', async () => {
      const codebase = codebaseResponseFactory.build({
        privacyMode: 'shareable',
      });
      mockApi({ 'GET /codebases': () => json(200, [codebase]) });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${codebase.name} (public)` });

      fireEvent.change(select, { target: { value: `source:${codebase.id}` } });

      expect(screen.getByText('Public')).toBeTruthy();
    });
  });

  describe('making a source public', () => {
    const setup = async (enabled = true) => {
      const codebase = codebaseResponseFactory.build({ privacyMode: 'local' });
      let current = codebase;
      const fetchMock = await openSources({
        ...sharing(enabled),
        'GET /codebases': () => json(200, [current]),
        [`PUT /sources/${codebase.id}/privacy-mode`]: (init) => {
          const body = JSON.parse(String(init?.body)) as SetPrivacyModeRequest;
          if (body.confirmName !== codebase.name && body.mode === 'shareable') {
            return json(400, { message: 'The name does not match.' });
          }
          current = { ...codebase, privacyMode: body.mode };
          return json(200, {
            id: codebase.id,
            privacyMode: body.mode,
            privacyModeChangedAt: new Date().toISOString(),
          });
        },
      });
      const repository = await card(codebase.name);
      fireEvent.click(
        within(repository).getByRole('button', {
          name: `Make ${codebase.name} public`,
        }),
      );
      const dialog = await screen.findByRole('dialog');
      return { codebase, fetchMock, dialog };
    };

    it('keeps the confirm button disabled until the exact name is typed', async () => {
      const { codebase, fetchMock, dialog } = await setup();
      const confirm = within(dialog).getByRole('button', {
        name: 'Make public',
      }) as HTMLButtonElement;
      const input = within(dialog).getByLabelText(
        'Type the source name to confirm',
      );

      expect(confirm.disabled).toBe(true);
      fireEvent.change(input, { target: { value: `${codebase.name} ` } });
      expect(confirm.disabled).toBe(true);
      fireEvent.change(input, {
        target: { value: codebase.name.toUpperCase() + 'x' },
      });
      expect(confirm.disabled).toBe(true);
      expect(putBodies(fetchMock)).toEqual([]);

      fireEvent.change(input, { target: { value: codebase.name } });
      expect(confirm.disabled).toBe(false);
    });

    it('sends the typed name, closes the dialog, and shows the new badge', async () => {
      const { codebase, fetchMock, dialog } = await setup();

      fireEvent.change(
        within(dialog).getByLabelText('Type the source name to confirm'),
        { target: { value: codebase.name } },
      );
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Make public' }),
      );

      const repository = await card(codebase.name);
      expect(await within(repository).findByText('Public')).toBeTruthy();
      expect(putBodies(fetchMock)).toEqual([
        {
          url: `/api/sources/${codebase.id}/privacy-mode`,
          body: { mode: 'shareable', confirmName: codebase.name },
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
      const codebase = codebaseResponseFactory.build({ privacyMode: 'local' });
      const message = faker.lorem.sentence();
      await openSources({
        ...sharing(true),
        'GET /codebases': () => json(200, [codebase]),
        [`PUT /sources/${codebase.id}/privacy-mode`]: () =>
          json(400, { message }),
      });
      fireEvent.click(
        within(await card(codebase.name)).getByRole('button', {
          name: `Make ${codebase.name} public`,
        }),
      );
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(
        within(dialog).getByLabelText('Type the source name to confirm'),
        { target: { value: codebase.name } },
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

  describe('making a source private', () => {
    it('changes the mode at once, without a name', async () => {
      const codebase = codebaseResponseFactory.build({
        privacyMode: 'shareable',
      });
      let current = codebase;
      const fetchMock = await openSources({
        ...sharing(true),
        'GET /codebases': () => json(200, [current]),
        [`PUT /sources/${codebase.id}/privacy-mode`]: () => {
          current = { ...codebase, privacyMode: 'local' };
          return json(200, {
            id: codebase.id,
            privacyMode: 'local',
            privacyModeChangedAt: new Date().toISOString(),
          });
        },
      });
      const repository = await card(codebase.name);
      expect(within(repository).getByText(NO_RECALL)).toBeTruthy();

      fireEvent.click(
        within(repository).getByRole('button', {
          name: `Make ${codebase.name} private`,
        }),
      );

      expect(await within(repository).findByText('Private')).toBeTruthy();
      expect(putBodies(fetchMock)).toEqual([
        {
          url: `/api/sources/${codebase.id}/privacy-mode`,
          body: { mode: 'local' },
        },
      ]);
    });

    it('shows an error when the change fails', async () => {
      const codebase = codebaseResponseFactory.build({
        privacyMode: 'shareable',
      });
      const message = faker.lorem.sentence();
      await openSources({
        ...sharing(true),
        'GET /codebases': () => json(200, [codebase]),
        [`PUT /sources/${codebase.id}/privacy-mode`]: () =>
          json(404, { message }),
      });
      const repository = await card(codebase.name);

      fireEvent.click(
        within(repository).getByRole('button', {
          name: `Make ${codebase.name} private`,
        }),
      );

      expect((await within(repository).findByRole('alert')).textContent).toBe(
        message,
      );
    });
  });

  describe('sharing switch hint', () => {
    const publicCollection = () =>
      documentCollectionResponseFactory.build({ privacyMode: 'shareable' });

    it('is shown on a public source when sharing is off', async () => {
      const collection = publicCollection();
      await openSources({
        ...sharing(false),
        'GET /document-collections': () => json(200, [collection]),
      });

      const item = await card(collection.name);
      expect(
        await within(item).findByText(new RegExp(SHARING_DISABLED)),
      ).toBeTruthy();
      expect(within(item).getByText('Public')).toBeTruthy();
    });

    it('is shown when the setting cannot be read', async () => {
      const collection = publicCollection();
      await openSources({
        'GET /settings': () => json(500, { message: faker.lorem.sentence() }),
        'GET /document-collections': () => json(200, [collection]),
      });

      const item = await card(collection.name);
      expect(
        await within(item).findByText(new RegExp(SHARING_DISABLED)),
      ).toBeTruthy();
    });

    it('is absent when sharing is on', async () => {
      const collection = publicCollection();
      await openSources({
        ...sharing(true),
        'GET /document-collections': () => json(200, [collection]),
      });

      const item = await card(collection.name);
      await within(item).findByText(NO_RECALL);
      expect(within(item).queryByText(new RegExp(SHARING_DISABLED))).toBeNull();
    });

    it('is shown under the scope picker for a project with public sources', async () => {
      const project = projectResponseFactory.build({
        effectiveMode: 'shareable',
        shareableSourceCount: 2,
        localSourceCount: 0,
      });
      mockApi({
        ...sharing(false),
        'GET /projects': () => json(200, [project]),
      });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${project.name} (public)` });

      fireEvent.change(select, { target: { value: `project:${project.id}` } });

      expect(await screen.findByText(SHARING_DISABLED)).toBeTruthy();
      expect(screen.getByText('2 of 2 sources public')).toBeTruthy();
    });

    it('is not shown for a private project', async () => {
      const project = projectResponseFactory.build({
        effectiveMode: 'local',
        shareableSourceCount: 0,
        localSourceCount: 1,
      });
      mockApi({
        ...sharing(false),
        'GET /projects': () => json(200, [project]),
      });
      render(<App />);
      const select = await screen.findByLabelText('Ask about');
      await screen.findByRole('option', { name: `${project.name} (private)` });

      fireEvent.change(select, { target: { value: `project:${project.id}` } });

      expect(screen.getByText('0 of 1 sources public')).toBeTruthy();
      expect(screen.queryByText(SHARING_DISABLED)).toBeNull();
    });
  });
});
