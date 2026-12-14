import { Logger } from '@nestjs/common';
import { testConfig } from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_SECRET,
  faker,
} from '@codebase-ai/shared-testing';
import { InferenceUnavailableError } from '../../inference/errors/inference-unavailable.error';
import type { EmbeddingsService } from '../../embeddings/services/embeddings.service';
import { searchCandidateFactory } from '../../../../testing/factories/search-candidate.factory';
import { LexicalSearchService } from './lexical-search.service';
import { RetrievalService } from './retrieval.service';
import { VectorSearchService } from './vector-search.service';

describe('RetrievalService', () => {
  const config = testConfig({
    RETRIEVAL_MAX_CHUNKS: '2',
    RETRIEVAL_CANDIDATE_LIMIT: '5',
  });
  const identity = faker.lorem.slug();
  const vector = [0.1, 0.2];

  const embeddings = {
    identity,
    embedQuery: jest.fn(),
  };
  const vectorSearch = { search: jest.fn() };
  const lexicalSearch = { search: jest.fn() };

  const service = () =>
    new RetrievalService(
      embeddings as unknown as EmbeddingsService,
      vectorSearch as unknown as VectorSearchService,
      lexicalSearch as unknown as LexicalSearchService,
      config,
    );

  beforeEach(() => {
    embeddings.embedQuery.mockReset().mockResolvedValue(vector);
    vectorSearch.search.mockReset().mockResolvedValue([]);
    lexicalSearch.search.mockReset().mockResolvedValue([]);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['no sources', 'a query', []],
    ['a blank query', '   ', [faker.string.uuid()]],
  ])('does no work for %s', async (_label, query, sourceIds) => {
    await expect(service().search({ query, sourceIds })).resolves.toEqual([]);
    expect(embeddings.embedQuery).not.toHaveBeenCalled();
    expect(vectorSearch.search).not.toHaveBeenCalled();
    expect(lexicalSearch.search).not.toHaveBeenCalled();
  });

  it('searches the unique ids with the embedded query and the embedding identity', async () => {
    const id = faker.string.uuid();

    await service().search({ query: '  find it  ', sourceIds: [id, id] });

    expect(embeddings.embedQuery).toHaveBeenCalledWith('find it', {});
    expect(vectorSearch.search).toHaveBeenCalledWith({
      vector,
      sourceIds: [id],
      embeddingModel: identity,
    });
    expect(lexicalSearch.search).toHaveBeenCalledWith('find it', [id]);
  });

  it('fuses both searches and applies the chunk limit', async () => {
    const [both, vectorOnly, lexicalOnly] = searchCandidateFactory.buildList(3);
    vectorSearch.search.mockResolvedValue([both, vectorOnly]);
    lexicalSearch.search.mockResolvedValue([both, lexicalOnly]);

    const results = await service().search({
      query: 'q',
      sourceIds: [faker.string.uuid()],
    });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      chunkId: both.chunkId,
      sources: ['vector', 'lexical'],
    });
  });

  describe('searchWithStats', () => {
    const sourceIds = () => [faker.string.uuid()];

    it('counts the candidates found before the chunk limit is applied', async () => {
      vectorSearch.search.mockResolvedValue(
        searchCandidateFactory.buildList(4),
      );

      const outcome = await service().searchWithStats({
        query: 'q',
        sourceIds: sourceIds(),
      });

      expect(outcome.chunks).toHaveLength(2);
      expect(outcome.candidateCount).toBe(4);
    });

    it('counts a chunk found by both searches once', async () => {
      const [both, other] = searchCandidateFactory.buildList(2);
      vectorSearch.search.mockResolvedValue([both, other]);
      lexicalSearch.search.mockResolvedValue([both]);

      const outcome = await service().searchWithStats({
        query: 'q',
        sourceIds: sourceIds(),
      });

      expect(outcome.candidateCount).toBe(2);
    });

    it('keeps more chunks when a limit is given', async () => {
      vectorSearch.search.mockResolvedValue(
        searchCandidateFactory.buildList(5),
      );

      const outcome = await service().searchWithStats({
        query: 'q',
        sourceIds: sourceIds(),
        limit: 4,
      });

      expect(outcome.chunks).toHaveLength(4);
      expect(outcome.candidateCount).toBe(5);
    });

    it('reports no candidates when nothing is searched', async () => {
      await expect(
        service().searchWithStats({ query: 'q', sourceIds: [] }),
      ).resolves.toEqual({ chunks: [], candidateCount: 0 });
    });
  });

  it('fails instead of falling back when inference is unavailable', async () => {
    embeddings.embedQuery.mockRejectedValue(
      new InferenceUnavailableError('network'),
    );

    await expect(
      service().search({ query: 'q', sourceIds: [faker.string.uuid()] }),
    ).rejects.toBeInstanceOf(InferenceUnavailableError);
    expect(vectorSearch.search).not.toHaveBeenCalled();
    expect(lexicalSearch.search).not.toHaveBeenCalled();
  });

  it('logs counts and timing but never the query', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const candidate = searchCandidateFactory.build();
    vectorSearch.search.mockResolvedValue([candidate]);

    await service().search({
      query: `password = "${CANARY_SECRET}"`,
      sourceIds: [faker.string.uuid()],
    });

    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toMatch(
      /sources=1 vector=1 lexical=0 candidates=1 results=1 \d+ms/,
    );
    assertNotLeaked(log.mock.calls, CANARY_SECRET);
    assertNotLeaked(log.mock.calls, candidate.content);
  });
});
