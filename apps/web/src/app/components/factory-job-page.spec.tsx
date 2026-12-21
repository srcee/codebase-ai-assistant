import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  factoryJobArtifactFactory,
  factoryJobDetailFactory,
  factoryJobEventFactory,
  factoryJobFactory,
  factoryJobRoundFactory,
  factoryJobStepCostFactory,
} from '../../testing/factory-fixtures';
import { json, mockApi } from '../../testing/mock-api';
import { render } from '../../testing/render';
import { FactoryJobPage } from './factory-job-page';

const detailFor = (status: Parameters<typeof factoryJobFactory.build>[0]) =>
  factoryJobDetailFactory.build({ job: factoryJobFactory.build(status) });

describe('FactoryJobPage', () => {
  it('shows the timeline, the rounds, and each artifact rendered as markdown', async () => {
    const round = factoryJobRoundFactory.build({ gateResult: 'fail' });
    const detail = factoryJobDetailFactory.build({
      job: factoryJobFactory.build({
        status: 'build',
        issueNumber: 12,
        issueTitle: 'Add search',
        branch: 'factory/12-add-search',
        diskUsageBytes: 2048,
        roundCount: 1,
      }),
      events: [
        factoryJobEventFactory.build({
          fromStatus: 'queued',
          toStatus: 'build',
          reasonCode: 'started',
        }),
        factoryJobEventFactory.build({
          fromStatus: 'build',
          toStatus: 'gate',
          waitReason: 'waiting_for_gate_slot',
          reasonCode: 'gate_requested',
          actor: 'human',
        }),
      ],
      rounds: [round],
      artifacts: [
        factoryJobArtifactFactory.build({
          roundId: round.id,
          verdict: 'fail',
          body: '## Checks: Failed\n\n- Exit code: 1\n\n### Output\n\n```text\nlint failed\n```\n',
        }),
      ],
    });
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
    });
    render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

    expect(await screen.findByText('#12 Add search')).toBeTruthy();
    expect(screen.getByText('Branch factory/12-add-search')).toBeTruthy();
    expect(screen.getByText('Disk use 2.0 KB')).toBeTruthy();
    const timeline = screen.getByRole('list', { name: 'Job timeline' });
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(2);
    expect(within(timeline).getByText(/gate_requested/)).toBeTruthy();
    const rounds = screen.getByRole('list', { name: 'Job rounds' });
    expect(within(rounds).getByText('Gate fail')).toBeTruthy();
    const artifact = screen.getByLabelText('checks artifact');
    expect(
      within(artifact).getByRole('heading', { name: 'Checks: Failed' }),
    ).toBeTruthy();
    expect(within(artifact).getByText('Exit code: 1')).toBeTruthy();
    expect(within(artifact).getByText('lint failed')).toBeTruthy();
  });

  it('shows each round as a row of chips with its builder, gate, reviewers, diff, and findings', async () => {
    const first = factoryJobRoundFactory.build({
      trigger: 'initial',
      builderExit: 'completed',
      gateResult: 'pass',
      diffStats: { files: 3, additions: 40, deletions: 2 },
    });
    const second = factoryJobRoundFactory.build({
      trigger: 'changes',
      builderExit: 'policy_violation',
      gateResult: null,
    });
    const detail = factoryJobDetailFactory.build({
      job: factoryJobFactory.build({
        status: 'awaiting_merge',
        prNumber: 7,
        issueNumber: 3,
      }),
      prUrl: 'https://github.com/acme/app/pull/7',
      rounds: [first, second],
      artifacts: [
        factoryJobArtifactFactory.build({
          roundId: first.id,
          kind: 'review_code',
          verdict: 'CHANGES',
          body: '## CHANGES\n\n- **major** Missing validation',
        }),
        factoryJobArtifactFactory.build({
          roundId: first.id,
          kind: 'review_security',
          verdict: 'PASS',
          body: '## PASS',
        }),
      ],
    });
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
    });
    render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

    const rounds = await screen.findByRole('list', { name: 'Job rounds' });
    const rows = Array.from(rounds.children) as HTMLElement[];
    expect(within(rows[0]).getByText('First round')).toBeTruthy();
    expect(within(rows[0]).getByText('Builder finished')).toBeTruthy();
    expect(within(rows[0]).getByText('Gate pass')).toBeTruthy();
    expect(within(rows[0]).getByText('Code review CHANGES')).toBeTruthy();
    expect(within(rows[0]).getByText('Security review PASS')).toBeTruthy();
    expect(within(rows[0]).getByText(/3 files, \+40/)).toBeTruthy();
    expect(within(rows[0]).getByText('Findings (1)')).toBeTruthy();
    expect(within(rows[0]).getByText(/Missing validation/)).toBeTruthy();
    expect(within(rows[1]).getByText('After requested changes')).toBeTruthy();
    expect(
      within(rows[1]).getByText('Builder changed things outside its branch'),
    ).toBeTruthy();
    expect(within(rows[1]).getByText('Running')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Pull request #7' });
    expect(link.getAttribute('href')).toBe(
      'https://github.com/acme/app/pull/7',
    );
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('shows no pull request link until one is opened', async () => {
    const detail = factoryJobDetailFactory.build({ prUrl: null });
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
    });
    render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

    await screen.findByText(
      `#${detail.job.issueNumber} ${detail.job.issueTitle}`,
    );

    expect(screen.queryByRole('link', { name: /Pull request/ })).toBeNull();
    expect(screen.getByText('No round has started yet.')).toBeTruthy();
  });

  it('never turns artifact text into markup', async () => {
    const detail = factoryJobDetailFactory.build({
      artifacts: [
        factoryJobArtifactFactory.build({
          body: '```text\n<img src=x onerror=alert(1)>\n```\n\n<script>alert(1)</script>',
        }),
      ],
    });
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
    });
    const { container } = render(
      <FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />,
    );

    await screen.findByText('<img src=x onerror=alert(1)>');

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });

  it('runs the gate from a job in build and reloads it', async () => {
    const detail = detailFor({ status: 'build' });
    let gated = 0;
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
      [`POST /factory-api/factory/jobs/${detail.job.id}/gate`]: () => {
        gated += 1;
        return json(202, detail.job);
      },
    });
    render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Run gate' }));

    await waitFor(() => expect(gated).toBe(1));
  });

  it.each([
    ['queued', ['Pause', 'Reject'], ['Run gate', 'Resume']],
    ['build', ['Run gate', 'Pause', 'Reject'], ['Resume']],
    ['gate', ['Pause', 'Reject'], ['Run gate', 'Resume']],
    ['paused', ['Resume', 'Reject'], ['Run gate', 'Pause']],
    ['needs_human', ['Reject'], ['Run gate', 'Pause', 'Resume']],
    ['merged', [], ['Run gate', 'Pause', 'Resume', 'Reject']],
  ] as const)(
    'offers the right actions for a %s job',
    async (status, shown, hidden) => {
      const detail = detailFor({ status });
      mockApi({
        [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
          json(200, detail),
      });
      render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

      await screen.findByText(
        `#${detail.job.issueNumber} ${detail.job.issueTitle}`,
      );

      for (const name of shown) {
        expect(screen.getByRole('button', { name })).toBeTruthy();
      }
      for (const name of hidden) {
        expect(screen.queryByRole('button', { name })).toBeNull();
      }
    },
  );

  it('pauses, resumes, and rejects with a reason', async () => {
    const detail = detailFor({ status: 'build' });
    const calls: string[] = [];
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
      [`POST /factory-api/factory/jobs/${detail.job.id}/pause`]: () => {
        calls.push('pause');
        return json(200, detail.job);
      },
      [`POST /factory-api/factory/jobs/${detail.job.id}/reject`]: (init) => {
        calls.push(
          `reject:${(JSON.parse(String(init?.body)) as { reason: string }).reason}`,
        );
        return json(200, detail.job);
      },
    });
    render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(calls).toEqual(['pause']));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'duplicate' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject job' }));

    await waitFor(() => expect(calls).toEqual(['pause', 'reject:duplicate']));
  });

  it('goes back to the board', async () => {
    const detail = detailFor({ status: 'build' });
    mockApi({
      [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
        json(200, detail),
    });
    const onBack = vi.fn();
    render(<FactoryJobPage jobId={detail.job.id} onBack={onBack} />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to board' }),
    );

    expect(onBack).toHaveBeenCalled();
  });

  it('shows why a job cannot be loaded', async () => {
    mockApi({
      'GET /factory-api/factory/jobs/missing': () =>
        json(404, { message: 'Job not found' }),
    });
    render(<FactoryJobPage jobId="missing" onBack={vi.fn()} />);

    expect(await screen.findByText('Job not found')).toBeTruthy();
  });

  describe('Run', () => {
    it('starts a queued job that is waiting for a human, then reloads it', async () => {
      const detail = detailFor({ status: 'queued', runRequested: false });
      let runs = 0;
      mockApi({
        [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
          json(200, detail),
        [`POST /factory-api/factory/jobs/${detail.job.id}/run`]: () => {
          runs += 1;
          return json(200, detail.job);
        },
      });
      render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Run' }));

      await waitFor(() => expect(runs).toBe(1));
    });

    it.each([
      ['a queued job that was already asked to run', 'queued', true],
      ['a job that is already working', 'intake', false],
    ] as const)(
      'is not offered for %s',
      async (_name, status, runRequested) => {
        const detail = detailFor({ status, runRequested });
        mockApi({
          [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
            json(200, detail),
        });
        render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);
        await screen.findByText(
          `#${detail.job.issueNumber} ${detail.job.issueTitle}`,
        );

        expect(screen.queryByRole('button', { name: 'Run' })).toBeNull();
      },
    );
  });

  describe('agent results', () => {
    const intakeBody = JSON.stringify({
      verdict: 'ACCEPT',
      summary: 'Add a search page to the web app',
      risk: 'medium',
      surfaces: ['ui', 'api'],
    });

    it('shows the intake verdict, risk, and surfaces instead of raw JSON', async () => {
      const detail = factoryJobDetailFactory.build({
        job: factoryJobFactory.build({
          status: 'spec',
          risk: 'medium',
          surfaces: ['ui', 'api'],
        }),
        artifacts: [
          factoryJobArtifactFactory.build({
            kind: 'intake',
            verdict: 'ACCEPT',
            body: intakeBody,
          }),
        ],
      });
      mockApi({
        [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
          json(200, detail),
      });
      render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

      const intake = await screen.findByLabelText('intake artifact');

      expect(within(intake).getByText('ACCEPT')).toBeTruthy();
      expect(within(intake).getByText('medium risk')).toBeTruthy();
      expect(within(intake).getByText('ui')).toBeTruthy();
      expect(
        within(intake).getByText('Add a search page to the web app'),
      ).toBeTruthy();
      expect(within(intake).queryByText(/"verdict"/)).toBeNull();
    });

    it('shows the spec with the paths of the evidence it used', async () => {
      const detail = factoryJobDetailFactory.build({
        artifacts: [
          factoryJobArtifactFactory.build({
            kind: 'spec',
            verdict: null,
            body: '# Spec\n\n## Goal\nAdd search\n',
            evidencePaths: ['src/search.ts', 'docs/search.md'],
          }),
        ],
      });
      mockApi({
        [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
          json(200, detail),
      });
      render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

      const spec = await screen.findByLabelText('spec artifact');

      expect(within(spec).getByRole('heading', { name: 'Goal' })).toBeTruthy();
      const evidence = within(spec).getByLabelText('Evidence read');
      expect(within(evidence).getByText('src/search.ts')).toBeTruthy();
      expect(within(evidence).getByText('docs/search.md')).toBeTruthy();
    });

    it('shows the cost of each step with the connection, model, and prompt version', async () => {
      const detail = factoryJobDetailFactory.build({
        costUsd: 0.1234,
        stepCosts: [
          factoryJobStepCostFactory.build({
            role: 'intake',
            connectionId: 'hyperspace-anthropic',
            model: 'claude-sonnet',
            promptVersion: 'intake-v1',
            costUsd: 0.0123,
            costEstimated: true,
          }),
          factoryJobStepCostFactory.build({
            role: 'spec_writer',
            connectionId: 'hyperspace-openai',
            model: 'gpt-4o',
            promptVersion: 'spec-v1',
            calls: 2,
            costUsd: 0.1111,
          }),
        ],
      });
      mockApi({
        [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
          json(200, detail),
      });
      render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

      const costs = await screen.findByRole('table', { name: 'Cost by step' });

      expect(screen.getByText('Cost $0.1234')).toBeTruthy();
      expect(within(costs).getByText('Intake')).toBeTruthy();
      expect(
        within(costs).getByText('hyperspace-anthropic · claude-sonnet'),
      ).toBeTruthy();
      expect(within(costs).getByText('$0.0123 (estimated)')).toBeTruthy();
      expect(within(costs).getByText('Spec writer')).toBeTruthy();
      expect(within(costs).getByText('spec-v1')).toBeTruthy();
      expect(within(costs).getByText('$0.1111')).toBeTruthy();
    });

    it('says so when no model has been called', async () => {
      const detail = detailFor({ status: 'queued' });
      mockApi({
        [`GET /factory-api/factory/jobs/${detail.job.id}`]: () =>
          json(200, detail),
      });
      render(<FactoryJobPage jobId={detail.job.id} onBack={vi.fn()} />);

      expect(
        await screen.findByText('No model has been called yet.'),
      ).toBeTruthy();
    });
  });
});
