import type { PrivacyMode } from '@codebase-ai/contracts';
import { projectFactory } from '@codebase-ai/server-database/testing';
import { faker } from '@codebase-ai/shared-testing';
import { toProjectResponse } from './to-project-response';

const source = (privacyMode: PrivacyMode) => ({
  id: faker.string.uuid(),
  privacyMode,
});

describe('toProjectResponse', () => {
  it('maps a row and its source ids with ISO timestamps', () => {
    const row = projectFactory.build();
    const linked = [source('local'), source('local')];

    expect(toProjectResponse(row, linked)).toEqual({
      id: row.id,
      name: row.name,
      description: row.description,
      sourceIds: linked.map((item) => item.id),
      effectiveMode: 'local',
      shareableSourceCount: 0,
      localSourceCount: 2,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  });

  it('copies the source ids', () => {
    const linked = [source('local')];
    const response = toProjectResponse(projectFactory.build(), linked);
    linked.push(source('local'));
    expect(response.sourceIds).toHaveLength(1);
  });

  it('is shareable only when every source is shareable', () => {
    const response = toProjectResponse(projectFactory.build(), [
      source('shareable'),
      source('shareable'),
    ]);
    expect(response).toMatchObject({
      effectiveMode: 'shareable',
      shareableSourceCount: 2,
      localSourceCount: 0,
    });
  });

  it('stays local when one source is local', () => {
    const response = toProjectResponse(projectFactory.build(), [
      source('shareable'),
      source('local'),
    ]);
    expect(response).toMatchObject({
      effectiveMode: 'local',
      shareableSourceCount: 1,
      localSourceCount: 1,
    });
  });

  it('keeps a project without sources local', () => {
    expect(toProjectResponse(projectFactory.build(), [])).toMatchObject({
      effectiveMode: 'local',
      shareableSourceCount: 0,
      localSourceCount: 0,
    });
  });
});
