import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  factoryIssueFactory,
  factoryJobFactory,
} from '../../testing/factory-fixtures';
import { json, mockApi } from '../../testing/mock-api';
import { render } from '../../testing/render';
import { FactoryBoard } from './factory-board';

const projectId = 'project-1';

const handlers = () => ({
  projectId,
  onOpenJob: vi.fn(),
  onChanged: vi.fn(async () => undefined),
  onError: vi.fn(),
});

const column = (title: string) =>
  screen.getByRole('region', { name: `${title} column` });

const cardOf = (name: string) =>
  screen
    .getByRole(name.startsWith('Open') ? 'button' : 'link', { name })
    .closest('li') as HTMLElement;

describe('FactoryBoard', () => {
  it('shows the pipeline columns, the side lane, and cards with step, round, and wait reason', () => {
    const queued = factoryJobFactory.build({
      status: 'queued',
      issueNumber: 9001,
      waitReason: 'waiting_for_slot',
    });
    const gate = factoryJobFactory.build({
      status: 'gate',
      issueNumber: 9002,
      waitReason: 'waiting_for_gate_slot',
      roundCount: 2,
    });
    const paused = factoryJobFactory.build({
      status: 'paused',
      issueNumber: 9003,
      waitReason: 'project_not_public',
    });
    const issue = factoryIssueFactory.build();
    mockApi({});
    render(
      <FactoryBoard
        {...handlers()}
        issues={[issue]}
        jobs={[queued, gate, paused]}
      />,
    );

    for (const title of [
      'Backlog',
      'Queued',
      'Intake',
      'Spec',
      'Build',
      'Gate and review',
      'Approve',
      'Awaiting merge',
      'Done',
      'Needs info',
      'Needs human',
      'Paused',
      'Failed',
      'Rejected',
    ]) {
      expect(column(title)).toBeTruthy();
    }
    expect(
      within(column('Backlog')).getByRole('link', {
        name: `#${issue.number} ${issue.title}`,
      }),
    ).toBeTruthy();
    expect(
      within(column('Queued')).getByText('Waiting for a job slot'),
    ).toBeTruthy();
    const gateColumn = column('Gate and review');
    expect(within(gateColumn).getByText('Round 2')).toBeTruthy();
    expect(
      within(gateColumn).getByText('Waiting for a gate slot'),
    ).toBeTruthy();
    expect(
      within(column('Paused')).getByText('Project is not public'),
    ).toBeTruthy();
  });

  it('offers Run on a queued card that waits for it, and runs the job', async () => {
    const waiting = factoryJobFactory.build({
      status: 'queued',
      issueNumber: 9201,
      waitReason: 'awaiting_run',
    });
    const slotted = factoryJobFactory.build({
      status: 'queued',
      issueNumber: 9202,
      waitReason: 'waiting_for_slot',
    });
    let ran = '';
    mockApi({
      [`POST /factory-api/factory/jobs/${waiting.id}/run`]: () => {
        ran = waiting.id;
        return json(200, waiting);
      },
    });
    const props = handlers();
    render(<FactoryBoard {...props} issues={[]} jobs={[waiting, slotted]} />);

    expect(within(column('Queued')).getByText('Waiting for Run')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Run issue #9202' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run issue #9201' }));

    await waitFor(() => expect(ran).toBe(waiting.id));
    await waitFor(() => expect(props.onChanged).toHaveBeenCalled());
  });

  it('shows the cost so far on a card, and nothing for a job that has not spent anything', () => {
    const spent = factoryJobFactory.build({
      status: 'spec',
      issueNumber: 9101,
      costUsd: 0.0456,
    });
    const free = factoryJobFactory.build({
      status: 'queued',
      issueNumber: 9102,
      costUsd: 0,
    });
    mockApi({});
    render(<FactoryBoard {...handlers()} issues={[]} jobs={[spent, free]} />);

    expect(
      within(column('Spec')).getByLabelText('Cost so far').textContent,
    ).toBe('$0.0456');
    expect(within(column('Queued')).queryByLabelText('Cost so far')).toBeNull();
  });

  it('creates a job when a backlog card is dropped on Queued', async () => {
    const issue = factoryIssueFactory.build();
    let body: unknown;
    mockApi({
      [`POST /factory-api/factory/projects/${projectId}/jobs`]: (init) => {
        body = JSON.parse(String(init?.body));
        return json(201, factoryJobFactory.build({ status: 'queued' }));
      },
    });
    const props = handlers();
    render(<FactoryBoard {...props} issues={[issue]} jobs={[]} />);

    fireEvent.dragStart(cardOf(`#${issue.number} ${issue.title}`));
    fireEvent.dragOver(column('Queued'));
    fireEvent.drop(column('Queued'));

    await waitFor(() => expect(props.onChanged).toHaveBeenCalled());
    expect(body).toEqual({ issueNumber: issue.number });
  });

  it('does nothing when a backlog card is dropped anywhere else', () => {
    const issue = factoryIssueFactory.build();
    const fetchMock = mockApi({});
    const props = handlers();
    render(<FactoryBoard {...props} issues={[issue]} jobs={[]} />);

    const card = cardOf(`#${issue.number} ${issue.title}`);
    for (const title of ['Build', 'Done', 'Rejected', 'Gate and review']) {
      fireEvent.dragStart(card);
      fireEvent.drop(column(title));
    }

    expect(fetchMock).not.toHaveBeenCalled();
    expect(props.onChanged).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for a reason before rejecting an active card dropped on Rejected', async () => {
    const job = factoryJobFactory.build({ status: 'build', issueNumber: 41 });
    let body: unknown;
    mockApi({
      [`POST /factory-api/factory/jobs/${job.id}/reject`]: (init) => {
        body = JSON.parse(String(init?.body));
        return json(200, { ...job, status: 'rejected' });
      },
    });
    const props = handlers();
    render(<FactoryBoard {...props} issues={[]} jobs={[job]} />);

    fireEvent.dragStart(cardOf('Open job for issue #41'));
    fireEvent.drop(column('Rejected'));

    const dialog = await screen.findByRole('dialog', {
      name: 'Reject issue #41',
    });
    const submit = within(dialog).getByRole('button', { name: 'Reject job' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'out of scope' },
    });
    fireEvent.click(submit);

    await waitFor(() => expect(props.onChanged).toHaveBeenCalled());
    expect(body).toEqual({ reason: 'out of scope' });
  });

  it('does not let finished cards be dragged or rejected', () => {
    const merged = factoryJobFactory.build({
      status: 'merged',
      issueNumber: 7,
    });
    mockApi({});
    render(<FactoryBoard {...handlers()} issues={[]} jobs={[merged]} />);

    expect(cardOf('Open job for issue #7').getAttribute('draggable')).toBe(
      'false',
    );
    expect(
      screen.queryByRole('button', { name: 'Reject issue #7' }),
    ).toBeNull();
    expect(within(column('Done')).getByText('Merged')).toBeTruthy();
  });

  it('offers buttons for the same actions as dragging', async () => {
    const issue = factoryIssueFactory.build();
    const job = factoryJobFactory.build({ status: 'build', issueNumber: 55 });
    mockApi({
      [`POST /factory-api/factory/projects/${projectId}/jobs`]: () =>
        json(201, factoryJobFactory.build({ status: 'queued' })),
    });
    const props = handlers();
    render(<FactoryBoard {...props} issues={[issue]} jobs={[job]} />);

    fireEvent.click(
      screen.getByRole('button', { name: `Queue issue #${issue.number}` }),
    );
    await waitFor(() => expect(props.onChanged).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Reject issue #55' }));

    expect(
      await screen.findByRole('dialog', { name: 'Reject issue #55' }),
    ).toBeTruthy();
  });

  it('reports a failed queue request', async () => {
    const issue = factoryIssueFactory.build();
    mockApi({
      [`POST /factory-api/factory/projects/${projectId}/jobs`]: () =>
        json(409, { message: 'This issue already has an active job' }),
    });
    const props = handlers();
    render(<FactoryBoard {...props} issues={[issue]} jobs={[]} />);

    fireEvent.click(
      screen.getByRole('button', { name: `Queue issue #${issue.number}` }),
    );

    await waitFor(() =>
      expect(props.onError).toHaveBeenCalledWith(
        'This issue already has an active job',
      ),
    );
  });

  it('only accepts a dragged job where the drop maps to an action', () => {
    const job = factoryJobFactory.build({ status: 'build', issueNumber: 9 });
    mockApi({});
    render(<FactoryBoard {...handlers()} issues={[]} jobs={[job]} />);

    fireEvent.dragStart(cardOf('Open job for issue #9'));
    const queued = fireEvent.dragOver(column('Queued'));
    const rejected = fireEvent.dragOver(column('Rejected'));

    // A cancelled dragover (returns false) is what marks a column as a drop target.
    expect(queued).toBe(true);
    expect(rejected).toBe(false);
  });
});
