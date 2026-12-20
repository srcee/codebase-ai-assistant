import { fireEvent, screen, waitFor } from '@testing-library/react';
import { factorySettingsFactory } from '../../testing/factory-fixtures';
import { json, mockApi } from '../../testing/mock-api';
import { render } from '../../testing/render';
import { FactorySettingsForm } from './factory-settings-form';

const projectId = 'project-1';
const settingsPath = `/factory-api/factory/projects/${projectId}/settings`;

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('FactorySettingsForm', () => {
  it('loads the saved settings into the form', async () => {
    mockApi({
      [`GET ${settingsPath}`]: () =>
        json(
          200,
          factorySettingsFactory.build({
            checksCommand: 'npm run check',
            checkEnvironment: { NX_DAEMON: 'false' },
            protectedPaths: ['.github/**'],
            concurrency: 2,
          }),
        ),
    });
    render(<FactorySettingsForm projectId={projectId} />);

    expect(await screen.findByDisplayValue('npm run check')).toBeTruthy();
    expect(screen.getByDisplayValue('NX_DAEMON=false')).toBeTruthy();
    expect(screen.getByDisplayValue('.github/**')).toBeTruthy();
    expect(screen.getByLabelText('Concurrent jobs')).toHaveProperty(
      'value',
      '2',
    );
  });

  it('saves the checks command, limits, environment, and protected paths', async () => {
    let saved: unknown;
    mockApi({
      [`GET ${settingsPath}`]: () => json(200, factorySettingsFactory.build()),
      [`PUT ${settingsPath}`]: (init) => {
        saved = JSON.parse(String(init?.body));
        return json(200, factorySettingsFactory.build());
      },
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByLabelText('Checks command');

    type('Checks command', 'npm ci && npm run check');
    // eslint-disable-next-line no-template-curly-in-string -- the factory fills this placeholder
    type('Check environment', 'PORT=4300+${FACTORY_JOB_SLOT}\nNX_DAEMON=false');
    type('Protected paths', '.github/**\n\npackage-lock.json');
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(saved).toEqual({
      concurrency: 1,
      checksCommand: 'npm ci && npm run check',
      checkTimeoutSeconds: 900,
      checkEnvironment: {
        // eslint-disable-next-line no-template-curly-in-string -- the factory fills this placeholder
        PORT: '4300+${FACTORY_JOB_SLOT}',
        NX_DAEMON: 'false',
      },
      protectedPaths: ['.github/**', 'package-lock.json'],
      worktreeRetentionHours: 24,
    });
  });

  it('refuses a malformed environment line without calling the server', async () => {
    const fetchMock = mockApi({
      [`GET ${settingsPath}`]: () => json(200, factorySettingsFactory.build()),
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByLabelText('Checks command');

    type('Check environment', 'OK=1\nbroken');
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(
      await screen.findByText(
        'Check environment line 2 must look like NAME=value.',
      ),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT'),
    ).toEqual([]);
  });

  it('shows the server validation message', async () => {
    mockApi({
      [`GET ${settingsPath}`]: () => json(200, factorySettingsFactory.build()),
      [`PUT ${settingsPath}`]: () =>
        json(400, {
          message: ['variable name "FACTORY_X" is reserved'],
        }),
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByLabelText('Checks command');

    type('Check environment', 'FACTORY_X=1');
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(
      await screen.findByText('variable name "FACTORY_X" is reserved'),
    ).toBeTruthy();
  });

  it('keeps Verify off until a checks command is saved', async () => {
    mockApi({
      [`GET ${settingsPath}`]: () => json(200, factorySettingsFactory.build()),
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByLabelText('Checks command');
    const verify = screen.getByRole('button', { name: 'Verify' });

    expect(verify).toHaveProperty('disabled', true);
    type('Checks command', 'npm test');
    expect(verify).toHaveProperty('disabled', true);
  });

  it('verifies the base branch and shows the gate result and output', async () => {
    mockApi({
      [`GET ${settingsPath}`]: () =>
        json(200, factorySettingsFactory.build({ checksCommand: 'npm test' })),
      [`POST /factory-api/factory/projects/${projectId}/verify`]: () =>
        json(200, {
          result: 'fail',
          reason: 'checks_failed',
          exitCode: 1,
          durationMs: 4200,
          timedOut: false,
          truncated: true,
          output: 'lint failed on main',
          baseBranch: 'main',
        }),
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByDisplayValue('npm test');

    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByText('Verify failed on main')).toBeTruthy();
    expect(screen.getByText(/Exit code 1 in 4 s/)).toBeTruthy();
    expect(screen.getByText(/output truncated/)).toBeTruthy();
    expect(screen.getByText('lint failed on main')).toBeTruthy();
  });

  it('shows a passing verification and a refusal', async () => {
    let calls = 0;
    mockApi({
      [`GET ${settingsPath}`]: () =>
        json(200, factorySettingsFactory.build({ checksCommand: 'npm test' })),
      [`POST /factory-api/factory/projects/${projectId}/verify`]: () => {
        calls += 1;
        return calls === 1
          ? json(200, {
              result: 'pass',
              reason: 'passed',
              exitCode: 0,
              durationMs: 900,
              timedOut: false,
              truncated: false,
              output: '',
              baseBranch: 'main',
            })
          : json(409, {
              message:
                'All gate slots are busy; try again when a gate finishes',
            });
      },
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByDisplayValue('npm test');

    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Verify passed on main')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() =>
      expect(
        screen.getByText(
          'All gate slots are busy; try again when a gate finishes',
        ),
      ).toBeTruthy(),
    );
    expect(screen.queryByText('Verify passed on main')).toBeNull();
  });

  it('explains when the settings cannot be loaded', async () => {
    mockApi({
      [`GET ${settingsPath}`]: () =>
        json(404, { message: 'Factory project is not linked' }),
    });
    render(<FactorySettingsForm projectId={projectId} />);

    expect(
      await screen.findByText('Factory project is not linked'),
    ).toBeTruthy();
  });
});
