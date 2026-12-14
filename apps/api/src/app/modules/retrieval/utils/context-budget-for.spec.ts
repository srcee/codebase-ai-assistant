import { testConfig } from '@codebase-ai/server-testing';
import { contextBudgetFor } from './context-budget-for';

describe('contextBudgetFor', () => {
  const { retrieval } = testConfig({
    RETRIEVAL_MAX_CHUNKS: '8',
    RETRIEVAL_MAX_CONTEXT_CHARS: '12000',
  });

  it('uses the configured budget without a limit', () => {
    expect(contextBudgetFor(retrieval, undefined)).toEqual({
      maxChunks: 8,
      maxContextChars: 12000,
    });
  });

  it('grows the character budget in proportion to a larger limit', () => {
    expect(contextBudgetFor(retrieval, 16)).toEqual({
      maxChunks: 16,
      maxContextChars: 24000,
    });
  });

  it('keeps the configured characters for a smaller limit', () => {
    expect(contextBudgetFor(retrieval, 2)).toEqual({
      maxChunks: 2,
      maxContextChars: 12000,
    });
  });

  it('never exceeds the environment ceiling', () => {
    const large = testConfig({
      RETRIEVAL_MAX_CHUNKS: '1',
      RETRIEVAL_CANDIDATE_LIMIT: '2',
      RETRIEVAL_MAX_CONTEXT_CHARS: '200000',
    }).retrieval;
    expect(contextBudgetFor(large, 30).maxContextChars).toBe(200_000);
  });
});
