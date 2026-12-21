import {
  factoryConnectionModelFactory,
  factoryModelConnectionFactory,
} from '../../testing/factory-fixtures';
import {
  connectionOptions,
  firstModelOf,
  modelLabel,
  modelOptions,
} from './factory-models';
import { parseIntakeArtifact } from './factory-intake';
import { formatUsd } from './format-usd';

describe('factory model helpers', () => {
  const model = factoryConnectionModelFactory.build({
    id: 'm1',
    pricesPerMillion: { input: 2.5, output: 10, cacheRead: 0, cacheWrite: 0 },
    estimated: true,
  });
  const connection = factoryModelConnectionFactory.build({
    id: 'c1',
    models: [model, factoryConnectionModelFactory.build({ id: 'm2' })],
  });

  it('labels a model with its prices and marks estimated ones', () => {
    expect(modelLabel(model)).toBe(
      'm1 · $2.5 in / $10 out per 1M tokens (estimated)',
    );
    expect(modelLabel({ ...model, estimated: false })).not.toContain(
      'estimated',
    );
  });

  it('keeps an unavailable saved choice selectable so it stays visible', () => {
    expect(connectionOptions([connection], 'None', 'gone').at(-1)).toEqual({
      value: 'gone',
      label: 'gone (unavailable here)',
    });
    expect(connectionOptions([connection], 'None', 'c1')).toHaveLength(2);
    expect(modelOptions([connection], 'c1', 'old').at(-1)?.value).toBe('old');
    expect(modelOptions([connection], null, null)).toEqual([]);
  });

  it('picks the first model of a connection', () => {
    expect(firstModelOf([connection], 'c1')).toBe('m1');
    expect(firstModelOf([connection], 'other')).toBeNull();
  });
});

describe('parseIntakeArtifact', () => {
  it('reads the stored intake answer', () => {
    expect(
      parseIntakeArtifact(
        JSON.stringify({
          verdict: 'NEEDS_INFO',
          summary: 's',
          risk: 'low',
          surfaces: ['api'],
          question: 'which page?',
        }),
      ),
    ).toEqual({
      summary: 's',
      risk: 'low',
      surfaces: ['api'],
      question: 'which page?',
      reason: undefined,
    });
  });

  it.each(['not json', '{}', '{"summary":"s","risk":"low","surfaces":[1]}'])(
    'returns null for %p',
    (body) => {
      expect(parseIntakeArtifact(body)).toBeNull();
    },
  );
});

describe('formatUsd', () => {
  it('shows four decimals', () => {
    expect(formatUsd(0.5)).toBe('$0.5000');
  });
});
