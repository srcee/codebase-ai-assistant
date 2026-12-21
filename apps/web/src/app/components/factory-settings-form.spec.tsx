import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  factoryConnectionModelFactory,
  factoryModelConnectionFactory,
  factoryRoleModelFactory,
  factorySettingsFactory,
} from '../../testing/factory-fixtures';
import { json, mockApi as baseMockApi } from '../../testing/mock-api';
import { render } from '../../testing/render';
import { FactorySettingsForm } from './factory-settings-form';

const projectId = 'project-1';
const settingsPath = `/factory-api/factory/projects/${projectId}/settings`;

/** Most tests do not care about models, so those routes answer with nothing available. */
const mockApi = (routes: Parameters<typeof baseMockApi>[0]) =>
  baseMockApi({
    [`GET ${settingsPath}/connections`]: () => json(200, []),
    [`GET ${settingsPath}/role-models`]: () => json(200, []),
    ...routes,
  });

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
      defaultConnectionId: null,
      defaultModel: null,
      budgetUsd: null,
      autoStart: false,
      maxRounds: 3,
      reviewSecurity: true,
      reviewUx: true,
      reviewUi: true,
      builderRuntime: null,
      runtimeTimeoutSeconds: 1800,
      runtimeMaxTurns: 60,
    });
  });

  it('loads and saves the build loop settings, and keeps the code review on', async () => {
    let saved: Record<string, unknown> = {};
    mockApi({
      [`GET ${settingsPath}`]: () =>
        json(
          200,
          factorySettingsFactory.build({
            maxRounds: 5,
            reviewUx: false,
            builderRuntime: 'codex',
            runtimeTimeoutSeconds: 900,
            runtimeMaxTurns: 30,
          }),
        ),
      [`PUT ${settingsPath}`]: (init) => {
        saved = JSON.parse(String(init?.body));
        return json(200, factorySettingsFactory.build());
      },
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByLabelText('Maximum rounds');

    expect(screen.getByLabelText('Maximum rounds')).toHaveProperty(
      'value',
      '5',
    );
    expect(screen.getByLabelText('Coding agent')).toHaveProperty(
      'value',
      'codex',
    );
    expect(screen.getByLabelText('UX review')).toHaveProperty('checked', false);
    expect(screen.getByLabelText('Code review (always on)')).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByLabelText('Coding agent maximum turns')).toHaveProperty(
      'disabled',
      true,
    );

    type('Maximum rounds', '4');
    type('Coding agent', 'claude-code');
    fireEvent.click(screen.getByLabelText('Security review'));
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    await screen.findByText('Saved');
    expect(saved).toMatchObject({
      maxRounds: 4,
      builderRuntime: 'claude-code',
      reviewSecurity: false,
      reviewUx: false,
      reviewUi: true,
      runtimeTimeoutSeconds: 900,
      runtimeMaxTurns: 30,
    });
  });

  it('sends no builder runtime when Automatic is chosen', async () => {
    let saved: Record<string, unknown> = {};
    mockApi({
      [`GET ${settingsPath}`]: () =>
        json(200, factorySettingsFactory.build({ builderRuntime: 'codex' })),
      [`PUT ${settingsPath}`]: (init) => {
        saved = JSON.parse(String(init?.body));
        return json(200, factorySettingsFactory.build());
      },
    });
    render(<FactorySettingsForm projectId={projectId} />);
    await screen.findByLabelText('Coding agent');

    type('Coding agent', '');
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    await screen.findByText('Saved');
    expect(saved['builderRuntime']).toBeNull();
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

  describe('models', () => {
    const cheap = factoryConnectionModelFactory.build({
      id: 'cheap-model',
      pricesPerMillion: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 },
      estimated: true,
    });
    const strong = factoryConnectionModelFactory.build({
      id: 'strong-model',
      pricesPerMillion: { input: 3, output: 15, cacheRead: 0, cacheWrite: 0 },
      estimated: false,
    });
    const alpha = factoryModelConnectionFactory.build({
      id: 'alpha',
      label: 'Alpha gateway',
      models: [cheap, strong],
    });
    const beta = factoryModelConnectionFactory.build({
      id: 'beta',
      label: 'Beta cloud',
      models: [factoryConnectionModelFactory.build({ id: 'beta-model' })],
    });

    const modelsApi = (
      extra: Parameters<typeof baseMockApi>[0] = {},
      settings = factorySettingsFactory.build({ checksCommand: 'npm test' }),
    ) =>
      baseMockApi({
        [`GET ${settingsPath}`]: () => json(200, settings),
        [`GET ${settingsPath}/connections`]: () => json(200, [alpha, beta]),
        [`GET ${settingsPath}/role-models`]: () => json(200, []),
        ...extra,
      });

    const select = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });

    it('offers only the connections the server lists, with prices and an estimated mark', async () => {
      modelsApi();
      render(<FactorySettingsForm projectId={projectId} />);
      await screen.findByLabelText('Default connection');

      const connection = screen.getByLabelText('Default connection');
      expect(
        [...(connection as HTMLSelectElement).options].map(
          (option) => option.text,
        ),
      ).toEqual(['No default', 'Alpha gateway', 'Beta cloud']);

      select('Default connection', 'alpha');
      const model = screen.getByLabelText('Default model') as HTMLSelectElement;
      expect([...model.options].map((option) => option.text)).toEqual([
        'cheap-model · $1 in / $2 out per 1M tokens (estimated)',
        'strong-model · $3 in / $15 out per 1M tokens',
      ]);
      expect(model.value).toBe('cheap-model');
    });

    it('saves the chosen default connection and model with the settings', async () => {
      let saved: Record<string, unknown> = {};
      modelsApi({
        [`PUT ${settingsPath}`]: (init) => {
          saved = JSON.parse(String(init?.body));
          return json(200, factorySettingsFactory.build());
        },
      });
      render(<FactorySettingsForm projectId={projectId} />);
      await screen.findByLabelText('Default connection');

      select('Default connection', 'alpha');
      select('Default model', 'strong-model');
      fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

      expect(await screen.findByText('Saved')).toBeTruthy();
      expect(saved).toMatchObject({
        defaultConnectionId: 'alpha',
        defaultModel: 'strong-model',
      });
    });

    it('keeps a saved choice this machine cannot serve visible', async () => {
      modelsApi(
        {},
        factorySettingsFactory.build({
          defaultConnectionId: 'gone',
          defaultModel: 'gone-model',
        }),
      );
      render(<FactorySettingsForm projectId={projectId} />);

      const connection = (await screen.findByLabelText(
        'Default connection',
      )) as HTMLSelectElement;

      expect(connection.value).toBe('gone');
      expect(
        [...connection.options].some(
          (option) => option.text === 'gone (unavailable here)',
        ),
      ).toBe(true);
    });

    it('saves a role override as soon as it changes, and clears it back to the default', async () => {
      const calls: string[] = [];
      let overrides = [
        factoryRoleModelFactory.build({
          role: 'reviewer_code',
          connectionId: 'beta',
          model: 'beta-model',
        }),
      ];
      modelsApi({
        [`PUT ${settingsPath}/role-models/spec_writer`]: (init) => {
          const body = JSON.parse(String(init?.body));
          calls.push(`PUT ${JSON.stringify(body)}`);
          overrides = [
            ...overrides,
            factoryRoleModelFactory.build({
              role: 'spec_writer',
              ...body,
            }),
          ];
          return json(200, overrides);
        },
        [`DELETE ${settingsPath}/role-models/spec_writer`]: () => {
          calls.push('DELETE');
          overrides = overrides.filter((item) => item.role !== 'spec_writer');
          return json(200, overrides);
        },
        [`GET ${settingsPath}/role-models`]: () => json(200, overrides),
      });
      render(<FactorySettingsForm projectId={projectId} />);
      await screen.findByLabelText('Spec writer connection');

      expect(
        (screen.getByLabelText('Code reviewer connection') as HTMLSelectElement)
          .value,
      ).toBe('beta');
      expect(
        (screen.getByLabelText('Spec writer model') as HTMLSelectElement)
          .disabled,
      ).toBe(true);

      select('Spec writer connection', 'alpha');
      await waitFor(() =>
        expect(
          (screen.getByLabelText('Spec writer model') as HTMLSelectElement)
            .value,
        ).toBe('cheap-model'),
      );
      select('Spec writer connection', '');
      await waitFor(() =>
        expect(
          (screen.getByLabelText('Spec writer connection') as HTMLSelectElement)
            .value,
        ).toBe(''),
      );

      expect(calls).toEqual([
        'PUT {"connectionId":"alpha","model":"cheap-model"}',
        'DELETE',
      ]);
    });

    it('shows why a role override was refused', async () => {
      modelsApi({
        [`PUT ${settingsPath}/role-models/builder`]: () =>
          json(400, {
            message: [
              'connectionId: connection not allowed for this GitHub host',
            ],
          }),
      });
      render(<FactorySettingsForm projectId={projectId} />);
      await screen.findByLabelText('Builder connection');

      select('Builder connection', 'beta');

      expect(
        await screen.findByText(
          'connectionId: connection not allowed for this GitHub host',
        ),
      ).toBeTruthy();
    });

    it('explains when no connection is usable', async () => {
      modelsApi({ [`GET ${settingsPath}/connections`]: () => json(200, []) });
      render(<FactorySettingsForm projectId={projectId} />);

      expect(
        await screen.findByText(/No model connection is usable/),
      ).toBeTruthy();
    });
  });
});
