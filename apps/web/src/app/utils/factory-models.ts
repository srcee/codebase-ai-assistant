import type {
  FactoryAgentRole,
  FactoryConnectionModel,
  FactoryModelConnection,
} from '../api/factory';

export const ROLE_LABELS: Record<FactoryAgentRole, string> = {
  intake: 'Intake',
  spec_writer: 'Spec writer',
  builder: 'Builder',
  reviewer_code: 'Code reviewer',
  reviewer_security: 'Security reviewer',
  reviewer_ux: 'UX reviewer',
  reviewer_ui: 'UI reviewer',
  approver: 'Approver',
};

const price = (value: number): string => `$${value}`;

/** The model with its prices per million tokens, marked when the prices are only estimates. */
export function modelLabel(model: FactoryConnectionModel): string {
  const { input, output } = model.pricesPerMillion;
  return `${model.id} · ${price(input)} in / ${price(output)} out per 1M tokens${model.estimated ? ' (estimated)' : ''}`;
}

export interface SelectOption {
  value: string;
  label: string;
}

/** A saved choice this machine can no longer serve stays visible instead of silently disappearing. */
export function connectionOptions(
  connections: readonly FactoryModelConnection[],
  noneLabel: string,
  current: string | null,
): SelectOption[] {
  const options = [
    { value: '', label: noneLabel },
    ...connections.map((connection) => ({
      value: connection.id,
      label: connection.label,
    })),
  ];
  if (current && !connections.some((connection) => connection.id === current)) {
    options.push({ value: current, label: `${current} (unavailable here)` });
  }
  return options;
}

export function modelOptions(
  connections: readonly FactoryModelConnection[],
  connectionId: string | null,
  current: string | null,
): SelectOption[] {
  const connection = connections.find(
    (candidate) => candidate.id === connectionId,
  );
  const options = (connection?.models ?? []).map((model) => ({
    value: model.id,
    label: modelLabel(model),
  }));
  if (current && !options.some((option) => option.value === current)) {
    options.push({ value: current, label: `${current} (unavailable here)` });
  }
  return options;
}

export const firstModelOf = (
  connections: readonly FactoryModelConnection[],
  connectionId: string,
): string | null =>
  connections.find((connection) => connection.id === connectionId)?.models[0]
    ?.id ?? null;
