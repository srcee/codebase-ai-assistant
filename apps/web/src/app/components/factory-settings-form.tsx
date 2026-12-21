import {
  Alert,
  Badge,
  Button,
  Code,
  Group,
  NativeSelect,
  NumberInput,
  Stack,
  Text,
  Textarea,
  Checkbox,
  Title,
} from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  type FactoryVerifyResult,
  getFactorySettings,
  saveFactorySettings,
  verifyFactoryProject,
} from '../api/factory';
import { errorMessage } from '../api/http';
import { formatDuration } from '../utils/format-duration';
import {
  environmentToText,
  parseEnvironmentText,
  parsePathsText,
  pathsToText,
} from '../utils/factory-settings-text';
import { FactoryModelsSection } from './factory-models-section';

interface FactorySettingsFormProps {
  projectId: string;
}

const toNumber = (value: string | number, fallback: number): number =>
  typeof value === 'number' ? value : Number(value) || fallback;

export function FactorySettingsForm({ projectId }: FactorySettingsFormProps) {
  const [loaded, setLoaded] = useState(false);
  const [concurrency, setConcurrency] = useState(1);
  const [checksCommand, setChecksCommand] = useState('');
  const [timeoutSeconds, setTimeoutSeconds] = useState(900);
  const [retentionHours, setRetentionHours] = useState(24);
  const [environment, setEnvironment] = useState('');
  const [protectedPaths, setProtectedPaths] = useState('');
  const [defaultConnectionId, setDefaultConnectionId] = useState<string | null>(
    null,
  );
  const [defaultModel, setDefaultModel] = useState<string | null>(null);
  const [budgetUsd, setBudgetUsd] = useState<number | null>(null);
  const [autoStart, setAutoStart] = useState(false);
  const [maxRounds, setMaxRounds] = useState(3);
  const [reviewSecurity, setReviewSecurity] = useState(true);
  const [reviewUx, setReviewUx] = useState(true);
  const [reviewUi, setReviewUi] = useState(true);
  const [builderRuntime, setBuilderRuntime] = useState<string | null>(null);
  const [runtimeTimeout, setRuntimeTimeout] = useState(1800);
  const [runtimeMaxTurns, setRuntimeMaxTurns] = useState(60);
  const [saved, setSaved] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<FactoryVerifyResult | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getFactorySettings(projectId)
      .then((settings) => {
        if (cancelled) return;
        setConcurrency(settings.concurrency);
        setChecksCommand(settings.checksCommand);
        setTimeoutSeconds(settings.checkTimeoutSeconds);
        setRetentionHours(settings.worktreeRetentionHours);
        setEnvironment(environmentToText(settings.checkEnvironment));
        setProtectedPaths(pathsToText(settings.protectedPaths));
        setDefaultConnectionId(settings.defaultConnectionId);
        setDefaultModel(settings.defaultModel);
        setBudgetUsd(settings.budgetUsd);
        setAutoStart(settings.autoStart);
        setMaxRounds(settings.maxRounds);
        setReviewSecurity(settings.reviewSecurity);
        setReviewUx(settings.reviewUx);
        setReviewUi(settings.reviewUi);
        setBuilderRuntime(settings.builderRuntime);
        setRuntimeTimeout(settings.runtimeTimeoutSeconds);
        setRuntimeMaxTurns(settings.runtimeMaxTurns);
        setSaved(true);
        setLoaded(true);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseEnvironmentText(environment);
    if (!parsed.ok) {
      setError(
        `Check environment line ${parsed.line} must look like NAME=value.`,
      );
      return;
    }
    setSaving(true);
    try {
      await saveFactorySettings(projectId, {
        concurrency,
        checksCommand,
        checkTimeoutSeconds: timeoutSeconds,
        checkEnvironment: parsed.value,
        protectedPaths: parsePathsText(protectedPaths),
        worktreeRetentionHours: retentionHours,
        defaultConnectionId,
        defaultModel,
        budgetUsd,
        autoStart,
        maxRounds,
        reviewSecurity,
        reviewUx,
        reviewUi,
        builderRuntime: builderRuntime as 'claude-code' | 'codex' | null,
        runtimeTimeoutSeconds: runtimeTimeout,
        runtimeMaxTurns,
      });
      setSaved(true);
      setJustSaved(true);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const verify = async () => {
    setVerifying(true);
    setVerification(null);
    try {
      setVerification(await verifyFactoryProject(projectId));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setVerifying(false);
    }
  };

  if (!loaded && !error) return <Text size="sm">Loading settings…</Text>;

  return (
    <section aria-label="Factory project settings">
      <Title order={3} size="h5" mb="xs">
        Checks and limits
      </Title>
      {error && (
        <Alert color="yellow" icon={<IconAlertCircle />} mb="sm">
          {error}
        </Alert>
      )}
      <form
        aria-label="Factory project settings form"
        onSubmit={(event) => void save(event)}
      >
        <Stack gap="sm">
          <Textarea
            label="Checks command"
            description="Runs in each job's worktree. Include installing dependencies, for example npm ci && npm run check."
            autosize
            minRows={2}
            maxLength={2000}
            value={checksCommand}
            onChange={(event) => {
              setChecksCommand(event.currentTarget.value);
              setSaved(false);
            }}
          />
          <Group grow align="flex-start">
            <NumberInput
              label="Check timeout (seconds)"
              min={10}
              max={7200}
              allowDecimal={false}
              value={timeoutSeconds}
              onChange={(value) => {
                setTimeoutSeconds(toNumber(value, 900));
                setSaved(false);
              }}
            />
            <NumberInput
              label="Concurrent jobs"
              description="Jobs of this project that run at once."
              min={1}
              max={16}
              allowDecimal={false}
              value={concurrency}
              onChange={(value) => {
                setConcurrency(toNumber(value, 1));
                setSaved(false);
              }}
            />
            <NumberInput
              label="Worktree retention (hours)"
              description="0 removes a worktree as soon as its job ends."
              min={0}
              max={720}
              allowDecimal={false}
              value={retentionHours}
              onChange={(value) => {
                setRetentionHours(toNumber(value, 24));
                setSaved(false);
              }}
            />
          </Group>
          <Textarea
            label="Check environment"
            // eslint-disable-next-line no-template-curly-in-string -- the factory fills this placeholder
            description="One NAME=value per line. Use ${FACTORY_JOB_SLOT} to keep parallel jobs apart, for example PORT=4300+${FACTORY_JOB_SLOT}."
            autosize
            minRows={2}
            value={environment}
            onChange={(event) => {
              setEnvironment(event.currentTarget.value);
              setSaved(false);
            }}
          />
          <Textarea
            label="Protected paths"
            description="One glob per line. A job that changes a matching file fails the gate."
            autosize
            minRows={2}
            value={protectedPaths}
            onChange={(event) => {
              setProtectedPaths(event.currentTarget.value);
              setSaved(false);
            }}
          />
          <FactoryModelsSection
            projectId={projectId}
            connectionId={defaultConnectionId}
            model={defaultModel}
            onDefaultChange={(connectionId, model) => {
              setDefaultConnectionId(connectionId);
              setDefaultModel(model);
              setSaved(false);
            }}
            onError={setError}
          />
          <NumberInput
            label="Job budget (USD)"
            description="A job stops before a model call once it has spent this much."
            min={0}
            value={budgetUsd ?? ''}
            onChange={(value) => {
              setBudgetUsd(typeof value === 'number' ? value : null);
              setSaved(false);
            }}
          />
          <Checkbox
            label="Automatically start labeled jobs"
            description="When off, a queued job waits until you click Run on its page."
            checked={autoStart}
            onChange={(event) => {
              setAutoStart(event.currentTarget.checked);
              setSaved(false);
            }}
          />
          <Title order={3} size="h5" mt="sm">
            Build and review
          </Title>
          <Group grow align="flex-start">
            <NumberInput
              label="Maximum rounds"
              description="Rounds of build, gate, and review before a person is needed."
              min={1}
              max={10}
              allowDecimal={false}
              value={maxRounds}
              onChange={(value) => {
                setMaxRounds(toNumber(value, 3));
                setSaved(false);
              }}
            />
            <NumberInput
              label="Coding agent timeout (seconds)"
              min={300}
              max={7200}
              allowDecimal={false}
              value={runtimeTimeout}
              onChange={(value) => {
                setRuntimeTimeout(toNumber(value, 1800));
                setSaved(false);
              }}
            />
            <NumberInput
              label="Coding agent maximum turns"
              description="Claude Code only; Codex has no turn limit and stops at the timeout."
              min={5}
              max={200}
              allowDecimal={false}
              disabled={builderRuntime === 'codex'}
              value={runtimeMaxTurns}
              onChange={(value) => {
                setRuntimeMaxTurns(toNumber(value, 60));
                setSaved(false);
              }}
            />
          </Group>
          <NativeSelect
            label="Coding agent"
            description="Automatic picks the agent that speaks the builder connection's protocol: Claude Code for anthropic-messages, Codex for openai-chat."
            data={[
              { value: '', label: 'Automatic' },
              { value: 'claude-code', label: 'Claude Code' },
              { value: 'codex', label: 'Codex' },
            ]}
            value={builderRuntime ?? ''}
            onChange={(event) => {
              setBuilderRuntime(event.currentTarget.value || null);
              setSaved(false);
            }}
          />
          <Stack gap={4}>
            <Checkbox
              label="Code review (always on)"
              checked
              disabled
              readOnly
            />
            <Checkbox
              label="Security review"
              description="Runs on security changes and high-risk jobs."
              checked={reviewSecurity}
              onChange={(event) => {
                setReviewSecurity(event.currentTarget.checked);
                setSaved(false);
              }}
            />
            <Checkbox
              label="UX review"
              description="Runs on changes that touch the UI."
              checked={reviewUx}
              onChange={(event) => {
                setReviewUx(event.currentTarget.checked);
                setSaved(false);
              }}
            />
            <Checkbox
              label="UI review"
              description="Runs on changes that touch the UI."
              checked={reviewUi}
              onChange={(event) => {
                setReviewUi(event.currentTarget.checked);
                setSaved(false);
              }}
            />
          </Stack>
          <Group>
            <Button type="submit" loading={saving}>
              Save settings
            </Button>
            <Button
              variant="default"
              loading={verifying}
              disabled={!saved || checksCommand.trim() === ''}
              onClick={() => void verify()}
            >
              Verify
            </Button>
            {saved && justSaved && (
              <Badge color="green" variant="light">
                Saved
              </Badge>
            )}
          </Group>
        </Stack>
      </form>
      {verification && (
        <Alert
          mt="sm"
          role="status"
          color={verification.result === 'pass' ? 'green' : 'red'}
          title={`Verify ${verification.result === 'pass' ? 'passed' : verification.result === 'fail' ? 'failed' : 'could not run'} on ${verification.baseBranch}`}
        >
          <Text size="sm">
            Exit code {verification.exitCode ?? 'none'} in{' '}
            {formatDuration(verification.durationMs)}
            {verification.timedOut ? ' (timed out)' : ''}
            {verification.truncated ? ' (output truncated)' : ''}
          </Text>
          {verification.output && (
            <Code block mt="xs" style={{ maxHeight: 320, overflow: 'auto' }}>
              {verification.output}
            </Code>
          )}
        </Alert>
      )}
    </section>
  );
}
