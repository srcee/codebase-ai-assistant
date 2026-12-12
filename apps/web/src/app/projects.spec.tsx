import type {
  DocumentCollectionResponse,
  FolderListingResponse,
  LatestIndexJobResponse,
  ProjectResponse,
  UploadDocumentsResponse,
} from '@codebase-ai/contracts';
import { fireEvent, screen, within } from '@testing-library/react';
import {
  codebaseResponseFactory,
  createProjectRequestFactory,
  documentCollectionResponseFactory,
  documentSummaryFactory,
  faker,
  indexJobResponseFactory,
  projectResponseFactory,
  settingsResponseFactory,
} from '@codebase-ai/shared-testing';
import { json, mockApi } from '../testing/mock-api';
import { render } from '../testing/render';
import App from './app';
import { POLL_INTERVAL_MS } from './hooks/use-index-job';

type Routes = Parameters<typeof mockApi>[0];

const noJob = () => json(404, { message: 'No index job yet.' });
const latest = (value: LatestIndexJobResponse) => () => json(200, value);

const calls = (fetchMock: ReturnType<typeof mockApi>, method: string) =>
  fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? 'GET') === method)
    .map(([url, init]) => ({ url: String(url), init }));

const bodies = (fetchMock: ReturnType<typeof mockApi>, method: string) =>
  calls(fetchMock, method).map(({ init }) => JSON.parse(String(init?.body)));

const card = (name: string) => screen.findByRole('listitem', { name });

const openProjects = async (routes: Routes) => {
  const fetchMock = mockApi(routes);
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
  await screen.findByRole('list', { name: 'Projects' });
  return fetchMock;
};

describe('Projects view', () => {
  const project = projectResponseFactory.build();
  const projectRoutes = (extra: Routes): Routes => ({
    'GET /projects': () => json(200, [project]),
    ...extra,
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('projects', () => {
    it('creates a project and lists it', async () => {
      const request = createProjectRequestFactory.build();
      let created: ProjectResponse[] = [];
      const fetchMock = await openProjects({
        'GET /projects': () => json(200, created),
        'POST /projects': (init) => {
          const body = JSON.parse(String(init?.body)) as { name: string };
          created = [projectResponseFactory.build({ name: body.name })];
          return json(201, created[0]);
        },
      });
      expect(
        screen.getByText(/No projects yet/, { exact: false }),
      ).toBeTruthy();
      const form = screen.getByRole('form', { name: 'Create a project' });

      fireEvent.change(within(form).getByLabelText('Project name'), {
        target: { value: `  ${request.name}  ` },
      });
      fireEvent.click(within(form).getByRole('button'));

      expect(await card(request.name)).toBeTruthy();
      expect(bodies(fetchMock, 'POST')).toEqual([{ name: request.name }]);
    });

    it('shows a server error when creating fails', async () => {
      const message = faker.lorem.sentence();
      await openProjects({ 'POST /projects': () => json(400, { message }) });
      const form = screen.getByRole('form', { name: 'Create a project' });

      fireEvent.change(within(form).getByLabelText('Project name'), {
        target: { value: 'x' },
      });
      fireEvent.click(within(form).getByRole('button'));

      expect((await within(form).findByRole('alert')).textContent).toBe(
        message,
      );
    });

    it('renames a project', async () => {
      let current = project;
      const fetchMock = await openProjects({
        'GET /projects': () => json(200, [current]),
        [`PATCH /projects/${project.id}`]: (init) => {
          current = {
            ...project,
            ...(JSON.parse(String(init?.body)) as { name: string }),
          };
          return json(200, current);
        },
      });
      const item = await card(project.name);

      fireEvent.click(
        within(item).getByRole('button', { name: `Rename ${project.name}` }),
      );
      fireEvent.change(within(item).getByLabelText('Project name'), {
        target: { value: ' Renamed ' },
      });
      fireEvent.click(within(item).getByRole('button', { name: 'Save name' }));

      expect(await card('Renamed')).toBeTruthy();
      expect(bodies(fetchMock, 'PATCH')).toEqual([{ name: 'Renamed' }]);
    });

    it('deletes a project after a confirmation and clears it as the chat scope', async () => {
      let deleted = false;
      const fetchMock = mockApi({
        'GET /projects': () => json(200, deleted ? [] : [project]),
        [`DELETE /projects/${project.id}`]: () => {
          deleted = true;
          return new Response(null, { status: 204 });
        },
      });
      render(<App />);
      const select = (await screen.findByLabelText(
        'Ask about',
      )) as HTMLSelectElement;
      await screen.findByRole('option', { name: `${project.name} (private)` });
      fireEvent.change(select, { target: { value: project.id } });

      fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
      const item = await card(project.name);
      const label = `Delete project ${project.name}`;
      fireEvent.click(within(item).getByRole('button', { name: label }));
      fireEvent.click(within(item).getByRole('button', { name: 'Cancel' }));
      expect(calls(fetchMock, 'DELETE')).toEqual([]);
      fireEvent.click(within(item).getByRole('button', { name: label }));
      fireEvent.click(
        within(item).getByRole('button', { name: `Confirm: ${label}` }),
      );

      expect(await screen.findByText(/No projects yet/)).toBeTruthy();
      expect(calls(fetchMock, 'DELETE')).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
      expect(
        ((await screen.findByLabelText('Ask about')) as HTMLSelectElement)
          .value,
      ).toBe('');
    });
  });

  describe('sources', () => {
    it('groups sources by kind with their status and location', async () => {
      const codebase = codebaseResponseFactory.build({
        projectId: project.id,
        origin: 'folder',
        status: 'ready',
      });
      const job = indexJobResponseFactory.build({ sourceId: codebase.id });
      const linked = documentCollectionResponseFactory.build({
        projectId: project.id,
        origin: 'folder',
        relativePath: 'product/specs',
      });
      const uploaded = documentCollectionResponseFactory.build({
        projectId: project.id,
        origin: 'upload',
        relativePath: null,
      });
      const elsewhere = codebaseResponseFactory.build();
      await openProjects(
        projectRoutes({
          'GET /codebases': () => json(200, [codebase, elsewhere]),
          'GET /document-collections': () => json(200, [linked, uploaded]),
          [`GET /codebases/${codebase.id}/index-jobs/latest`]: latest({
            job,
            issues: [],
          }),
          [`GET /document-collections/${linked.id}/index-jobs/latest`]: noJob,
          [`GET /document-collections/${linked.id}/changes`]: () =>
            json(200, { new: 2, changed: 1, removed: 0 }),
          [`GET /document-collections/${uploaded.id}/index-jobs/latest`]: noJob,
          [`GET /document-collections/${uploaded.id}/changes`]: () =>
            json(200, { new: 0, changed: 0, removed: 0 }),
          [`GET /document-collections/${uploaded.id}/documents`]: () =>
            json(200, { items: [], nextCursor: null }),
        }),
      );

      const code = await screen.findByRole('list', {
        name: `Code of ${project.name}`,
      });
      const docs = screen.getByRole('list', {
        name: `Documentation of ${project.name}`,
      });
      const repository = await within(code).findByRole('listitem', {
        name: codebase.name,
      });
      expect(within(repository).getByText('ready')).toBeTruthy();
      expect(within(repository).getByText('linked')).toBeTruthy();
      expect(await within(repository).findByText(/Job succeeded/)).toBeTruthy();
      expect(within(code).queryByText(elsewhere.name)).toBeNull();
      const folder = await within(docs).findByRole('listitem', {
        name: linked.name,
      });
      expect(within(folder).getByText('product/specs')).toBeTruthy();
      expect(
        await within(folder).findByText('3 changes available'),
      ).toBeTruthy();
      const upload = within(docs).getByRole('listitem', {
        name: uploaded.name,
      });
      expect(within(upload).getByText('uploaded')).toBeTruthy();
    });

    describe('adding a folder', () => {
      const home = { id: 'root-home', label: 'Home' };
      const listing = (
        path: string,
        folders: FolderListingResponse['folders'],
      ): FolderListingResponse => ({
        root: home.id,
        path,
        folders,
        truncated: false,
      });
      const listings: Record<string, FolderListingResponse> = {
        '': listing('', [{ name: 'work', containsGit: false }]),
        work: listing('work', [
          { name: 'app', containsGit: true },
          { name: 'notes', containsGit: false },
        ]),
        'work/app': listing('work/app', []),
        'work/notes': listing('work/notes', []),
      };
      const folderRoutes = (extra: Routes): Routes =>
        projectRoutes({
          'GET /folders/roots': () => json(200, { roots: [home] }),
          'GET /folders': (_init, url) => {
            const path =
              new URL(url, 'http://local').searchParams.get('path') ?? '';
            return listings[path]
              ? json(200, listings[path])
              : json(400, { message: 'Folder is not available.' });
          },
          ...extra,
        });
      const openPicker = async () => {
        fireEvent.click(
          await screen.findByRole('button', {
            name: `Add folder to ${project.name}`,
          }),
        );
        return screen.findByRole('dialog');
      };
      const open = async (dialog: HTMLElement, name: string) =>
        fireEvent.click(
          await within(dialog).findByRole('button', { name: `Open ${name}` }),
        );
      const kindChecked = (dialog: HTMLElement, name: string) =>
        (within(dialog).getByRole('radio', { name }) as HTMLInputElement)
          .checked;

      it('browses to a folder, asks for the kind, and links it without typing a path', async () => {
        const created = codebaseResponseFactory.build({
          projectId: project.id,
        });
        const fetchMock = await openProjects(
          folderRoutes({
            [`POST /projects/${project.id}/sources`]: () => json(201, created),
          }),
        );
        const dialog = await openPicker();
        expect(within(dialog).queryByLabelText(/path/i)).toBeNull();

        await open(dialog, 'work');
        await open(dialog, 'app');
        expect(
          await within(dialog).findByText('No folders here.'),
        ).toBeTruthy();
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Use this folder' }),
        );

        expect(kindChecked(dialog, 'Code')).toBe(true);
        fireEvent.change(within(dialog).getByLabelText('Name (optional)'), {
          target: { value: ' My app ' },
        });
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Add folder' }),
        );

        await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(bodies(fetchMock, 'POST')).toEqual([
          {
            kind: 'code_repository',
            root: home.id,
            path: 'work/app',
            name: 'My app',
          },
        ]);
      });

      it('offers documentation for a folder without .git', async () => {
        const fetchMock = await openProjects(
          folderRoutes({
            [`POST /projects/${project.id}/sources`]: () =>
              json(
                201,
                documentCollectionResponseFactory.build({
                  projectId: project.id,
                }),
              ),
          }),
        );
        const dialog = await openPicker();

        await open(dialog, 'work');
        await open(dialog, 'notes');
        await within(dialog).findByText('No folders here.');
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Use this folder' }),
        );

        expect(kindChecked(dialog, 'Documentation')).toBe(true);
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Add folder' }),
        );

        await vi.waitFor(() =>
          expect(calls(fetchMock, 'POST')).toHaveLength(1),
        );
        expect(bodies(fetchMock, 'POST')).toEqual([
          { kind: 'document_collection', root: home.id, path: 'work/notes' },
        ]);
      });

      it('goes back up through the breadcrumb and shows a server error on the last step', async () => {
        const message = faker.lorem.sentence();
        await openProjects(
          folderRoutes({
            [`POST /projects/${project.id}/sources`]: () =>
              json(409, { message }),
          }),
        );
        const dialog = await openPicker();

        await open(dialog, 'work');
        await within(dialog).findByRole('button', { name: 'Open app' });
        fireEvent.click(
          within(dialog).getByRole('button', { name: home.label }),
        );
        await within(dialog).findByRole('button', { name: 'Open work' });

        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Use this folder' }),
        );
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Add folder' }),
        );

        expect((await within(dialog).findByRole('alert')).textContent).toBe(
          message,
        );
        expect(screen.getByRole('dialog')).toBeTruthy();
      });

      it('shows a refusal from the folder browser', async () => {
        const message = 'Folder is not available.';
        await openProjects(
          projectRoutes({
            'GET /folders/roots': () => json(200, { roots: [home] }),
            'GET /folders': () => json(400, { message }),
          }),
        );
        const dialog = await openPicker();

        expect((await within(dialog).findByRole('alert')).textContent).toBe(
          message,
        );
      });
    });

    it('adds an upload source of the chosen kind to the project', async () => {
      const fetchMock = await openProjects(
        projectRoutes({
          [`POST /projects/${project.id}/sources`]: (init) =>
            json(201, {
              ...codebaseResponseFactory.build({ projectId: project.id }),
              ...JSON.parse(String(init?.body)),
            }),
        }),
      );
      const form = await screen.findByRole('form', {
        name: 'Add an upload source',
      });

      fireEvent.change(within(form).getByLabelText('Upload source name'), {
        target: { value: ' Uploads ' },
      });
      fireEvent.click(
        within(form).getByRole('button', { name: 'Add upload source' }),
      );
      await vi.waitFor(() => expect(calls(fetchMock, 'POST')).toHaveLength(1));
      await vi.waitFor(() =>
        expect(
          (
            within(form).getByLabelText(
              'Upload source name',
            ) as HTMLInputElement
          ).value,
        ).toBe(''),
      );
      fireEvent.click(
        within(form).getByRole('radio', { name: 'Documentation' }),
      );
      fireEvent.change(within(form).getByLabelText('Upload source name'), {
        target: { value: 'Specs' },
      });
      fireEvent.click(
        within(form).getByRole('button', { name: 'Add upload source' }),
      );
      await vi.waitFor(() => expect(calls(fetchMock, 'POST')).toHaveLength(2));

      expect(bodies(fetchMock, 'POST')).toEqual([
        { kind: 'code_repository', origin: 'upload', name: 'Uploads' },
        { kind: 'document_collection', origin: 'upload', name: 'Specs' },
      ]);
    });

    it('re-indexes the linked sources of a project and shows removed files', async () => {
      const codebase = codebaseResponseFactory.build({
        projectId: project.id,
        origin: 'folder',
      });
      const job = indexJobResponseFactory.build({ sourceId: codebase.id });
      let reindexed = false;
      const fetchMock = await openProjects(
        projectRoutes({
          'GET /codebases': () => json(200, [codebase]),
          [`GET /codebases/${codebase.id}/index-jobs/latest`]: () =>
            reindexed
              ? json(200, {
                  job,
                  issues: [
                    {
                      relativePath: 'src/old-name.ts',
                      status: 'removed',
                      reason: 'removed',
                    },
                  ],
                })
              : noJob(),
          [`POST /projects/${project.id}/index`]: () => {
            reindexed = true;
            return json(202, { started: [job], alreadyActive: [] });
          },
        }),
      );
      const repository = await card(codebase.name);
      await within(repository).findByText('Not indexed yet.');

      fireEvent.click(
        await screen.findByRole('button', {
          name: `Re-index project ${project.name}`,
        }),
      );

      const removed = await within(repository).findByRole('list', {
        name: 'Removed files',
      });
      expect(removed.textContent).toBe('src/old-name.ts');
      expect(within(repository).getByText('1 removed files')).toBeTruthy();
      expect(calls(fetchMock, 'POST').map(({ url }) => url)).toEqual([
        `/api/projects/${project.id}/index`,
      ]);
    });

    it('starts an index job, polls it, and reloads the sources when it ends', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const codebase = codebaseResponseFactory.build({ projectId: project.id });
      const running = indexJobResponseFactory.build({
        sourceId: codebase.id,
        status: 'running',
        finishedAt: null,
      });
      const done = {
        ...running,
        status: 'succeeded',
        finishedAt: running.createdAt,
      };
      let started = false;
      const fetchMock = await openProjects(
        projectRoutes({
          'GET /codebases': () => json(200, [codebase]),
          [`POST /sources/${codebase.id}/index`]: () => {
            started = true;
            return json(202, running);
          },
          [`GET /codebases/${codebase.id}/index-jobs/latest`]: () =>
            started ? json(200, { job: done, issues: [] }) : noJob(),
        }),
      );
      const repository = await card(codebase.name);
      await within(repository).findByText('Not indexed yet.');

      fireEvent.click(
        within(repository).getByRole('button', {
          name: `Re-index ${codebase.name}`,
        }),
      );
      expect(await within(repository).findByText(/Job running/)).toBeTruthy();
      expect(
        (
          within(repository).getByRole('button', {
            name: `Re-index ${codebase.name}`,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
      const listsBefore = calls(fetchMock, 'GET').filter(
        ({ url }) => url === '/api/codebases',
      ).length;

      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);

      expect(await within(repository).findByText(/Job succeeded/)).toBeTruthy();
      await vi.waitFor(() =>
        expect(
          calls(fetchMock, 'GET').filter(({ url }) => url === '/api/codebases'),
        ).toHaveLength(listsBefore + 1),
      );
    });

    it('shows a failed job with its issues and retries it', async () => {
      const codebase = codebaseResponseFactory.build({
        projectId: project.id,
        status: 'failed',
      });
      const failed = indexJobResponseFactory.build({
        sourceId: codebase.id,
        status: 'failed',
        errorSummary: faker.lorem.sentence(),
      });
      const issue = {
        relativePath: 'src/huge.ts',
        status: 'skipped' as const,
        reason: 'too-large',
      };
      const fetchMock = await openProjects(
        projectRoutes({
          'GET /codebases': () => json(200, [codebase]),
          [`GET /codebases/${codebase.id}/index-jobs/latest`]: latest({
            job: failed,
            issues: [issue],
          }),
          [`POST /sources/${codebase.id}/index`]: () =>
            json(409, { message: 'A job is already active.' }),
        }),
      );
      const repository = await card(codebase.name);

      expect(
        await within(repository).findByText(String(failed.errorSummary)),
      ).toBeTruthy();
      expect(
        within(repository).getByRole('list', {
          name: 'Skipped or failed files',
        }).textContent,
      ).toContain('src/huge.ts: skipped (too-large)');

      fireEvent.click(
        within(repository).getByRole('button', { name: 'Retry' }),
      );

      expect((await within(repository).findByRole('alert')).textContent).toBe(
        'A job is already active.',
      );
      expect(calls(fetchMock, 'POST')).toHaveLength(1);
    });

    it('re-indexes a collection', async () => {
      const collection = documentCollectionResponseFactory.build({
        projectId: project.id,
        origin: 'folder',
      });
      const fetchMock = await openProjects(
        projectRoutes({
          'GET /document-collections': () => json(200, [collection]),
          [`GET /document-collections/${collection.id}/index-jobs/latest`]:
            noJob,
          [`GET /document-collections/${collection.id}/changes`]: () =>
            json(200, { new: 0, changed: 0, removed: 0 }),
          [`POST /sources/${collection.id}/index`]: () =>
            json(
              202,
              indexJobResponseFactory.build({ sourceId: collection.id }),
            ),
        }),
      );
      const folder = await card(collection.name);
      expect(within(folder).queryByText(/changes? available/)).toBeNull();

      fireEvent.click(
        within(folder).getByRole('button', {
          name: `Re-index ${collection.name}`,
        }),
      );

      expect(await within(folder).findByText(/Job succeeded/)).toBeTruthy();
      expect(calls(fetchMock, 'POST').map(({ url }) => url)).toEqual([
        `/api/sources/${collection.id}/index`,
      ]);
    });

    it('deletes a source after a confirmation', async () => {
      const codebase = codebaseResponseFactory.build({ projectId: project.id });
      let deleted = false;
      const fetchMock = await openProjects(
        projectRoutes({
          'GET /codebases': () => json(200, deleted ? [] : [codebase]),
          [`GET /codebases/${codebase.id}/index-jobs/latest`]: noJob,
          [`DELETE /codebases/${codebase.id}`]: () => {
            deleted = true;
            return new Response(null, { status: 204 });
          },
        }),
      );
      const repository = await card(codebase.name);
      const label = `Delete ${codebase.name}`;

      fireEvent.click(within(repository).getByRole('button', { name: label }));
      fireEvent.click(
        within(repository).getByRole('button', { name: 'Cancel' }),
      );
      fireEvent.click(within(repository).getByRole('button', { name: label }));
      fireEvent.click(
        within(repository).getByRole('button', { name: `Confirm: ${label}` }),
      );

      expect(await screen.findByText('No repositories yet.')).toBeTruthy();
      expect(calls(fetchMock, 'DELETE')).toHaveLength(1);
    });
  });

  describe('upload collections', () => {
    const collection: DocumentCollectionResponse =
      documentCollectionResponseFactory.build({
        projectId: project.id,
        origin: 'upload',
      });
    const base = `/document-collections/${collection.id}`;
    const files = `/sources/${collection.id}/files`;
    const routes = (extra: Routes): Routes =>
      projectRoutes({
        'GET /document-collections': () => json(200, [collection]),
        [`GET ${base}/index-jobs/latest`]: noJob,
        [`GET ${base}/changes`]: () =>
          json(200, { new: 0, changed: 0, removed: 0 }),
        ...extra,
      });
    const choose = (files: File[]) =>
      fireEvent.change(
        screen.getByLabelText(`Upload files to ${collection.name}`),
        { target: { files } },
      );

    it('uploads files in path and file pairs and lists the outcome', async () => {
      const kept = documentSummaryFactory.build();
      const stored = documentSummaryFactory.build({ logicalPath: 'roles.md' });
      let uploaded = false;
      const response: UploadDocumentsResponse = {
        stored: [stored],
        unchanged: [],
        skipped: [{ logicalPath: '.env', reason: 'secret-filename' }],
        job: indexJobResponseFactory.build({ sourceId: collection.id }),
      };
      const fetchMock = await openProjects(
        routes({
          [`GET ${files}`]: () =>
            json(200, {
              items: uploaded ? [kept, stored] : [kept],
              nextCursor: null,
            }),
          [`POST ${files}`]: () => {
            uploaded = true;
            return json(201, response);
          },
        }),
      );
      const uploads = await card(collection.name);
      await within(uploads).findByText(kept.logicalPath);

      choose([new File(['# Roles'], 'roles.md'), new File(['x'], '.env')]);

      const status = await within(uploads).findByRole('status');
      expect(status.textContent).toContain('Stored 1, unchanged 0, skipped 1.');
      expect(status.textContent).toContain('.env: looks like a secret file');
      expect(await within(uploads).findByText('roles.md')).toBeTruthy();
      const [{ init }] = calls(fetchMock, 'POST');
      const form = init?.body as FormData;
      expect(form.getAll('path')).toEqual(['roles.md', '.env']);
      expect([...form.keys()]).toEqual(['path', 'file', 'path', 'file']);
    });

    it('shows an upload rejection from the API', async () => {
      const message = faker.lorem.sentence();
      await openProjects(
        routes({
          [`GET ${files}`]: () => json(200, { items: [], nextCursor: null }),
          [`POST ${files}`]: () => json(413, { statusCode: 413, message }),
        }),
      );
      const uploads = await card(collection.name);
      await within(uploads).findByText('No files yet.');

      choose([new File(['x'], 'a.md')]);

      expect((await within(uploads).findByRole('alert')).textContent).toBe(
        message,
      );
    });

    it('pages and deletes documents after a confirmation', async () => {
      const [first, second] = documentSummaryFactory.buildList(2);
      const fetchMock = await openProjects(
        routes({
          [`GET ${files}`]: (_init, url) =>
            url.includes('cursor=')
              ? json(200, { items: [second], nextCursor: null })
              : json(200, { items: [first], nextCursor: 'next' }),
          [`DELETE ${files}/*`]: () => new Response(null, { status: 204 }),
        }),
      );
      const uploads = await card(collection.name);
      fireEvent.click(
        await within(uploads).findByRole('button', { name: 'More files' }),
      );
      await within(uploads).findByText(second.logicalPath);

      fireEvent.click(
        within(uploads).getByRole('button', {
          name: `Delete ${first.logicalPath}`,
        }),
      );
      expect(calls(fetchMock, 'DELETE')).toEqual([]);
      fireEvent.click(
        within(uploads).getByRole('button', {
          name: `Confirm: Delete ${first.logicalPath}`,
        }),
      );

      await vi.waitFor(() =>
        expect(within(uploads).queryByText(first.logicalPath)).toBeNull(),
      );
      expect(calls(fetchMock, 'DELETE').map(({ url }) => url)).toEqual([
        `/api${files}/${first.id}`,
      ]);
    });
  });

  describe('uploading code and folders', () => {
    const code = codebaseResponseFactory.build({
      projectId: project.id,
      origin: 'upload',
      relativePath: null,
    });
    const files = `/sources/${code.id}/files`;
    const outcome = (
      stored = 1,
      job: UploadDocumentsResponse['job'] = null,
    ): UploadDocumentsResponse => ({
      stored: documentSummaryFactory.buildList(stored),
      unchanged: [],
      skipped: [],
      job,
    });
    const routes = (extra: Routes, maxFilesPerBatch = 100): Routes =>
      projectRoutes({
        'GET /settings': () =>
          json(
            200,
            settingsResponseFactory.build({
              uploadLimits: {
                maxFilesPerBatch,
                maxDocumentBytes: 1024,
                maxCodeFileBytes: 10,
              },
            }),
          ),
        'GET /codebases': () => json(200, [code]),
        [`GET /codebases/${code.id}/index-jobs/latest`]: noJob,
        [`GET ${files}`]: () => json(200, { items: [], nextCursor: null }),
        ...extra,
      });
    const folderInput = () =>
      screen.getByLabelText(`Upload folder to ${code.name}`);
    const queries = (fetchMock: ReturnType<typeof mockApi>) =>
      calls(fetchMock, 'POST').map(({ url }) => url.split('?')[1]);
    const paths = (fetchMock: ReturnType<typeof mockApi>) =>
      calls(fetchMock, 'POST').map(({ init }) =>
        (init?.body as FormData).getAll('path'),
      );
    const file = (content: string, name: string, relativePath = '') => {
      const picked = new File([content], name);
      if (relativePath) {
        Object.defineProperty(picked, 'webkitRelativePath', {
          value: relativePath,
        });
      }
      return picked;
    };

    it('shows the upload controls of a code upload source', async () => {
      await openProjects(routes({}));
      const source = await card(code.name);

      expect(within(source).getByText('uploaded')).toBeTruthy();
      expect(within(source).getByText('Upload files')).toBeTruthy();
      expect(within(source).getByText('Upload folder')).toBeTruthy();
      expect(await within(source).findByText('No files yet.')).toBeTruthy();
    });

    it('sends a picked folder with its relative paths and skips what the server would skip, showing it', async () => {
      const fetchMock = await openProjects(
        routes({ [`POST ${files}`]: () => json(201, outcome(1)) }),
      );
      const source = await card(code.name);
      await within(source).findByText('No files yet.');

      fireEvent.change(folderInput(), {
        target: {
          files: [
            file('ok', 'a.ts', 'app/src/a.ts'),
            file('x', 'index.js', 'app/node_modules/pkg/index.js'),
            file('x', '.config', 'app/.git/config'),
            file('x'.repeat(11), 'big.ts', 'app/src/big.ts'),
          ],
        },
      });

      const status = await within(source).findByRole('status');
      expect(paths(fetchMock)).toEqual([['app/src/a.ts']]);
      const skipped = within(status).getByRole('list', {
        name: 'Skipped in the browser',
      });
      expect(skipped.textContent).toContain('app/node_modules/pkg/index.js');
      expect(skipped.textContent).toContain('app/.git/config');
      expect(skipped.textContent).toContain(
        'app/src/big.ts: larger than the size limit',
      );
      expect(status.textContent).toContain('Stored 1, unchanged 0, skipped 3.');
    });

    it('sends the files in batches and asks for the index job only on the last one', async () => {
      const job = indexJobResponseFactory.build({ sourceId: code.id });
      let call = 0;
      const fetchMock = await openProjects(
        routes(
          {
            [`POST ${files}`]: () =>
              json(201, outcome(2, ++call === 3 ? job : null)),
          },
          2,
        ),
      );
      const source = await card(code.name);
      await within(source).findByText('No files yet.');

      fireEvent.change(folderInput(), {
        target: {
          files: ['a', 'b', 'c', 'd', 'e'].map((name) =>
            file('x', `${name}.ts`, `src/${name}.ts`),
          ),
        },
      });

      await vi.waitFor(() => expect(calls(fetchMock, 'POST')).toHaveLength(3));
      expect(queries(fetchMock)).toEqual([
        'complete=false',
        'complete=false',
        'complete=true',
      ]);
      expect(paths(fetchMock).map((batch) => batch.length)).toEqual([2, 2, 1]);
      const status = await within(source).findByRole('status');
      expect(status.textContent).toContain('Stored 6, unchanged 0, skipped 0.');
    });

    it('reads a dropped folder, leaving out excluded folders without reading them', async () => {
      const fetchMock = await openProjects(
        routes({ [`POST ${files}`]: () => json(201, outcome(2)) }),
      );
      const source = await card(code.name);
      await within(source).findByText('No files yet.');
      const fileEntry = (name: string) => ({
        isFile: true,
        isDirectory: false,
        name,
        file: (success: (picked: File) => void) =>
          success(new File(['x'], name)),
      });
      const directory = (name: string, children: object[]) => {
        let read = false;
        return {
          isFile: false,
          isDirectory: true,
          name,
          createReader: () => ({
            readEntries: (success: (entries: object[]) => void) => {
              success(read ? [] : children);
              read = true;
            },
          }),
        };
      };
      const dropped = directory('app', [
        directory('src', [fileEntry('a.ts'), fileEntry('b.ts')]),
        directory('node_modules', [fileEntry('never-read.js')]),
      ]);

      fireEvent.drop(within(source).getByText('Drop files or folders here'), {
        dataTransfer: {
          files: [],
          items: [{ kind: 'file', webkitGetAsEntry: () => dropped }],
        },
      });

      const status = await within(source).findByRole('status');
      expect(paths(fetchMock)).toEqual([['app/src/a.ts', 'app/src/b.ts']]);
      expect(status.textContent).toContain('app/node_modules');
      expect(status.textContent).not.toContain('never-read');
    });

    it('shows the batch that failed and the API message', async () => {
      const message = faker.lorem.sentence();
      let call = 0;
      await openProjects(
        routes(
          {
            [`POST ${files}`]: () =>
              ++call === 2 ? json(409, { message }) : json(201, outcome(1)),
          },
          1,
        ),
      );
      const source = await card(code.name);
      await within(source).findByText('No files yet.');

      fireEvent.change(folderInput(), {
        target: {
          files: [file('x', 'a.ts', 'a.ts'), file('x', 'b.ts', 'b.ts')],
        },
      });

      expect((await within(source).findByRole('alert')).textContent).toBe(
        message,
      );
    });
  });
});
