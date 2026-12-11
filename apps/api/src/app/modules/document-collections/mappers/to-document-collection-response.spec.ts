import { folderCollectionFactory } from '@codebase-ai/server-database/testing';
import { assertNotLeaked, faker } from '@codebase-ai/shared-testing';
import { toDocumentCollectionResponse } from './to-document-collection-response';

describe('toDocumentCollectionResponse', () => {
  it('maps a row to display data with ISO timestamps', () => {
    const row = folderCollectionFactory.build({ status: 'ready' });
    const relativePath = faker.word.noun();

    expect(toDocumentCollectionResponse(row, relativePath)).toEqual({
      id: row.id,
      name: row.name,
      origin: 'folder',
      relativePath,
      status: 'ready',
      privacyMode: 'local',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  });

  it('reports the privacy mode of the source', () => {
    const row = folderCollectionFactory.build({ privacyMode: 'shareable' });
    expect(toDocumentCollectionResponse(row, null).privacyMode).toBe(
      'shareable',
    );
  });

  it('never exposes the canonical path', () => {
    const row = folderCollectionFactory.build();
    const response = toDocumentCollectionResponse(row, null);
    assertNotLeaked(response, String(row.canonicalPath));
    expect(response.relativePath).toBeNull();
  });
});
