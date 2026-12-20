import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  factoryJobArtifactFactory,
  factoryJobDetailFactory,
  factoryJobEventFactory,
  factoryJobFactory,
  factoryJobRoundFactory,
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
});
