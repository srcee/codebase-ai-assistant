import { projectFactory } from '@codebase-ai/server-database/testing';
import { faker } from '@codebase-ai/shared-testing';
import { toProjectResponse } from './to-project-response';

describe('toProjectResponse', () => {
  it('maps a row with ISO timestamps', () => {
    const row = projectFactory.build();

    expect(toProjectResponse(row)).toEqual({
      id: row.id,
      name: row.name,
      description: row.description,
      privacyMode: 'local',
      privacyModeChangedAt: null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  });

  it('reports a public project and when its mode changed', () => {
    const changedAt = faker.date.recent();
    const response = toProjectResponse(
      projectFactory.build({
        privacyMode: 'shareable',
        privacyModeChangedAt: changedAt,
      }),
    );

    expect(response.privacyMode).toBe('shareable');
    expect(response.privacyModeChangedAt).toBe(changedAt.toISOString());
  });
});
