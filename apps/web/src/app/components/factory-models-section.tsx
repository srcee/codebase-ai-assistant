import {
  Alert,
  Group,
  NativeSelect,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useEffect, useState } from 'react';
import {
  FACTORY_AGENT_ROLES,
  type FactoryAgentRole,
  type FactoryModelConnection,
  type FactoryRoleModel,
  clearFactoryRoleModel,
  getFactoryConnections,
  getFactoryRoleModels,
  saveFactoryRoleModel,
} from '../api/factory';
import { errorMessage } from '../api/http';
import {
  ROLE_LABELS,
  connectionOptions,
  firstModelOf,
  modelOptions,
} from '../utils/factory-models';

interface FactoryModelsSectionProps {
  projectId: string;
  connectionId: string | null;
  model: string | null;
  onDefaultChange: (connectionId: string | null, model: string | null) => void;
  onError: (message: string) => void;
}

export function FactoryModelsSection({
  projectId,
  connectionId,
  model,
  onDefaultChange,
  onError,
}: FactoryModelsSectionProps) {
  const [connections, setConnections] = useState<
    FactoryModelConnection[] | null
  >(null);
  const [roleModels, setRoleModels] = useState<FactoryRoleModel[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getFactoryConnections(projectId),
      getFactoryRoleModels(projectId),
    ])
      .then(([available, overrides]) => {
        if (cancelled) return;
        setConnections(available);
        setRoleModels(overrides);
      })
      .catch((caught: unknown) => {
        if (!cancelled) onError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, onError]);

  if (!connections) return <Text size="sm">Loading models…</Text>;

  const changeRole = async (
    role: FactoryAgentRole,
    change: () => Promise<FactoryRoleModel[]>,
  ) => {
    try {
      setRoleModels(await change());
    } catch (caught) {
      onError(errorMessage(caught));
    }
  };

  const chooseRoleConnection = (role: FactoryAgentRole, id: string) => {
    const first = firstModelOf(connections, id);
    return changeRole(role, () =>
      id && first
        ? saveFactoryRoleModel(projectId, role, {
            connectionId: id,
            model: first,
          })
        : clearFactoryRoleModel(projectId, role),
    );
  };

  return (
    <section aria-label="Models">
      <Title order={4} size="h6" mt="xs" mb="xs">
        Models
      </Title>
      {connections.length === 0 && (
        <Alert color="yellow" mb="sm">
          No model connection is usable for this project on this machine. Add
          one to FACTORY_MODEL_CONNECTIONS and set its key.
        </Alert>
      )}
      <Stack gap="sm">
        <Group grow align="flex-start">
          <NativeSelect
            label="Default connection"
            data={connectionOptions(connections, 'No default', connectionId)}
            value={connectionId ?? ''}
            onChange={(event) => {
              const id = event.currentTarget.value || null;
              onDefaultChange(id, id ? firstModelOf(connections, id) : null);
            }}
          />
          <NativeSelect
            label="Default model"
            data={modelOptions(connections, connectionId, model)}
            disabled={!connectionId}
            value={model ?? ''}
            onChange={(event) =>
              onDefaultChange(connectionId, event.currentTarget.value || null)
            }
          />
        </Group>
        <Text size="sm" fw={500}>
          Role overrides
        </Text>
        <Text size="xs" c="dimmed">
          A role without an override uses the default. Overrides save as soon as
          you change them.
        </Text>
        <Table aria-label="Role models" withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Role</Table.Th>
              <Table.Th>Connection</Table.Th>
              <Table.Th>Model</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {FACTORY_AGENT_ROLES.map((role) => {
              const override = roleModels.find((item) => item.role === role);
              const label = ROLE_LABELS[role];
              return (
                <Table.Tr key={role}>
                  <Table.Td>{label}</Table.Td>
                  <Table.Td>
                    <NativeSelect
                      aria-label={`${label} connection`}
                      data={connectionOptions(
                        connections,
                        'Project default',
                        override?.connectionId ?? null,
                      )}
                      value={override?.connectionId ?? ''}
                      onChange={(event) =>
                        void chooseRoleConnection(
                          role,
                          event.currentTarget.value,
                        )
                      }
                    />
                  </Table.Td>
                  <Table.Td>
                    <NativeSelect
                      aria-label={`${label} model`}
                      data={modelOptions(
                        connections,
                        override?.connectionId ?? null,
                        override?.model ?? null,
                      )}
                      disabled={!override}
                      value={override?.model ?? ''}
                      onChange={(event) =>
                        override &&
                        void changeRole(role, () =>
                          saveFactoryRoleModel(projectId, role, {
                            connectionId: override.connectionId,
                            model: event.currentTarget.value,
                          }),
                        )
                      }
                    />
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Stack>
    </section>
  );
}
