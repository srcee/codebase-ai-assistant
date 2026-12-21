import type { FactoryModelConnection } from '../../../config/factory-config';

export function authHeaders(
  connection: FactoryModelConnection,
): Record<string, string> {
  if (connection.auth.type === 'none') return {};
  const key = connection.key ?? '';
  return connection.auth.type === 'x-api-key'
    ? { 'x-api-key': key }
    : { authorization: `Bearer ${key}` };
}
