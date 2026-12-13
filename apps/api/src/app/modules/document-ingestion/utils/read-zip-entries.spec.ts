import { zipSync } from 'fflate';
import { readZipEntries } from './read-zip-entries';

const bytes = (size: number) => new Uint8Array(size).fill(65);

describe('readZipEntries', () => {
  const zip = zipSync({ 'a.xml': bytes(100), 'b.bin': bytes(5000) });

  it('inflates only the wanted entries', () => {
    const result = readZipEntries(zip, (name) => name.endsWith('.xml'), 1000);
    expect(result.kind).toBe('entries');
    if (result.kind !== 'entries') return;
    expect([...result.entries.keys()]).toEqual(['a.xml']);
    expect(result.entries.get('a.xml')).toEqual(bytes(100));
  });

  it('reports archives whose wanted entries exceed the cap', () => {
    expect(readZipEntries(zip, () => true, 1000)).toEqual({
      kind: 'too-large',
    });
  });

  it('throws for bytes that are not a zip archive', () => {
    expect(() => readZipEntries(bytes(10), () => true, 1000)).toThrow();
  });
});
