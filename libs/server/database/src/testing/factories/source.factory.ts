import { Factory } from 'fishery';
import { eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { projects, sources } from '../../lib/schema';
import {
  type DatabaseTransientParams,
  requireDatabase,
} from './database-transient-params';
import { projectFactory } from './project.factory';

export type SourceRow = typeof sources.$inferSelect;

/** Builds a complete code repository row; `create()` also inserts the parent project unless `projectId` names an existing one. */
export const sourceFactory = Factory.define<SourceRow, DatabaseTransientParams>(
  ({ sequence, onCreate, transientParams }) => {
    onCreate(async (values) => {
      const db = requireDatabase(transientParams);
      const [parent] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, values.projectId));
      if (!parent) {
        await projectFactory.create(
          { id: values.projectId },
          { transient: { db } },
        );
      }
      const [row] = await db.insert(sources).values(values).returning();
      return row;
    });

    const name = `${faker.word.noun()}-${sequence}`;
    const createdAt = faker.date.past();
    return {
      id: faker.string.uuid(),
      name,
      kind: 'code_repository',
      projectId: faker.string.uuid(),
      origin: 'folder',
      canonicalPath: `/synthetic/${name}`,
      status: 'registered',
      lastIndexedCommit: null,
      createdAt,
      updatedAt: faker.date.between({ from: createdAt, to: new Date() }),
    };
  },
);

export const folderCollectionFactory = sourceFactory.params({
  kind: 'document_collection',
  origin: 'folder',
});

export const uploadCollectionFactory = sourceFactory.params({
  kind: 'document_collection',
  origin: 'upload',
  canonicalPath: null,
});
