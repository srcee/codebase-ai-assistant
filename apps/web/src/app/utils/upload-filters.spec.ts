import { filterUpload, inBatches } from './upload-filters';

const candidate = (path: string, size = 1) => ({
  path,
  file: new File(['x'.repeat(size)], path.split('/').pop() ?? path),
});

const limits = { maxDocumentBytes: 100, maxCodeFileBytes: 10 };

describe('filterUpload', () => {
  it('leaves out files in version control, dependency, and build folders', () => {
    const { send, skipped } = filterUpload(
      [
        candidate('app/src/a.ts'),
        candidate('app/node_modules/x/index.js'),
        candidate('app/.git/config'),
        candidate('app/dist/main.js'),
        candidate('top.ts'),
      ],
      'code_repository',
      limits,
    );

    expect(send.map((item) => item.path)).toEqual(['app/src/a.ts', 'top.ts']);
    expect(skipped).toEqual([
      { path: 'app/node_modules/x/index.js', reason: 'excluded-folder' },
      { path: 'app/.git/config', reason: 'excluded-folder' },
      { path: 'app/dist/main.js', reason: 'excluded-folder' },
    ]);
  });

  it('uses the size limit of the kind', () => {
    const files = [candidate('a.md', 50)];

    expect(
      filterUpload(files, 'document_collection', limits).send,
    ).toHaveLength(1);
    expect(filterUpload(files, 'code_repository', limits).skipped).toEqual([
      { path: 'a.md', reason: 'too-large' },
    ]);
  });
});

describe('inBatches', () => {
  it('splits in order and keeps a short last batch', () => {
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('returns no batch for no items', () => {
    expect(inBatches([], 3)).toEqual([]);
  });
});
