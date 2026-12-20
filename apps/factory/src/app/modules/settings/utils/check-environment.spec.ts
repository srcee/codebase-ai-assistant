import {
  isReservedEnvironmentName,
  reservedEnvironmentNames,
  resolveCheckEnvironment,
  validateCheckEnvironment,
} from './check-environment';
import { loadFactoryConfig } from '../../../config/factory-config';

const reserved = reservedEnvironmentNames(loadFactoryConfig({}));

describe('validateCheckEnvironment', () => {
  it('accepts ordinary variables', () => {
    expect(
      validateCheckEnvironment(
        { NX_DAEMON: 'false', PORT: '4300+${FACTORY_JOB_SLOT}' },
        reserved,
      ),
    ).toEqual([]);
  });

  it.each([
    'FACTORY_DATABASE_URL',
    'factory_anything',
    'GITHUB_COM_TOKEN',
    'GITHUB_TOOLS_SAP_TOKEN',
    'DATABASE_URL',
    'ASSISTANT_API_TOKEN_FILE',
  ])('refuses the reserved name %s', (name) => {
    expect(isReservedEnvironmentName(name, reserved)).toBe(true);
    expect(validateCheckEnvironment({ [name]: 'x' }, reserved)).toHaveLength(1);
  });

  it('refuses bad names, non-string values, and too many entries', () => {
    expect(
      validateCheckEnvironment({ 'bad name': 'x' }, reserved),
    ).toHaveLength(1);
    expect(validateCheckEnvironment({ OK: 1 }, reserved)).toHaveLength(1);
    const many = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`V${index}`, 'x']),
    );
    expect(validateCheckEnvironment(many, reserved).length).toBeGreaterThan(0);
  });
});

describe('resolveCheckEnvironment', () => {
  it('fills the slot and evaluates plain sums', () => {
    expect(
      resolveCheckEnvironment(
        {
          PORT: '4300+${FACTORY_JOB_SLOT}',
          DB: 'test_${FACTORY_JOB_SLOT}',
          LITERAL: '${OTHER}',
          NUMBER: '42',
        },
        3,
        reserved,
      ),
    ).toEqual({
      PORT: '4303',
      DB: 'test_3',
      LITERAL: '${OTHER}',
      NUMBER: '42',
    });
  });

  it('drops reserved and malformed names', () => {
    expect(
      resolveCheckEnvironment(
        { FACTORY_TOKEN: 'x', GITHUB_COM_TOKEN: 'x', 'a b': 'x', OK: 'y' },
        0,
        reserved,
      ),
    ).toEqual({ OK: 'y' });
  });
});
