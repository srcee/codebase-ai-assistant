import type { PdfLine } from '../types/pdf-line';
import { stripRepeatedLines } from './strip-repeated-lines';

const HEIGHT = 792;
const line = (page: number, text: string, baseline: number): PdfLine => ({
  page,
  text,
  size: 11,
  baseline,
  pageHeight: HEIGHT,
});
const body = (page: number, text: string) => line(page, text, 400);
const header = (page: number, text: string) => line(page, text, 760);
const footer = (page: number, text: string) => line(page, text, 30);

describe('stripRepeatedLines', () => {
  it('drops margin lines that repeat on most pages, ignoring page numbers', () => {
    const lines = [1, 2, 3, 4].flatMap((page) => [
      header(page, 'Acme Specification'),
      body(page, `Paragraph ${page}`),
      footer(page, `Page ${page} of 4`),
    ]);

    expect(stripRepeatedLines(lines).map((kept) => kept.text)).toEqual([
      'Paragraph 1',
      'Paragraph 2',
      'Paragraph 3',
      'Paragraph 4',
    ]);
  });

  it('keeps a margin line that repeats on half the pages or fewer', () => {
    const lines = [1, 2, 3, 4].flatMap((page) => [
      ...(page <= 2 ? [header(page, 'Chapter One')] : []),
      body(page, `Paragraph ${page}`),
    ]);

    expect(stripRepeatedLines(lines)).toHaveLength(6);
  });

  it('keeps repeated text in the body of the page', () => {
    const lines = [1, 2, 3].map((page) => body(page, 'See the appendix.'));

    expect(stripRepeatedLines(lines)).toEqual(lines);
  });

  it('cannot tell a running header from content in a document of fewer than three pages', () => {
    const lines = [1, 2].flatMap((page) => [
      header(page, 'Acme Specification'),
      body(page, `Paragraph ${page}`),
    ]);

    expect(stripRepeatedLines(lines)).toEqual(lines);
  });

  it('counts only the pages that have text', () => {
    const lines = [1, 4, 7].flatMap((page) => [
      header(page, 'Acme Specification'),
      body(page, `Paragraph ${page}`),
    ]);

    expect(stripRepeatedLines(lines).map((kept) => kept.text)).toEqual([
      'Paragraph 1',
      'Paragraph 4',
      'Paragraph 7',
    ]);
  });
});
