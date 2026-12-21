import { availableParallelism, homedir } from 'node:os';
import { delimiter, resolve } from 'node:path';
import { z } from 'zod';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/** Local runtimes with an adapter in the inference module. */
export const INFERENCE_RUNTIMES = ['ollama'] as const;
export type InferenceRuntime = (typeof INFERENCE_RUNTIMES)[number];

/** Nest logger levels, from most to least severe. */
export const LOG_LEVELS = ['error', 'warn', 'log', 'debug', 'verbose'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export const LOG_FORMATS = ['text', 'json'] as const;
export type LogFormat = (typeof LOG_FORMATS)[number];

const enabledByDefaultFlag = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const disabledByDefaultFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const commaList = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

// Unset means the user's home directory; a missing path disables registration.
const pathList = z
  .string()
  .default('')
  .transform((value) => {
    const paths = value.split(delimiter).filter(Boolean);
    return paths.length > 0 ? paths : [homedir()];
  });

// One core stays free for the API thread.
const defaultParseWorkers = (): number =>
  Math.max(1, Math.min(availableParallelism() - 1, 4));

// Prepended as written, so a trailing space must be quoted in the env file.
const embeddingPrefix = z
  .string()
  .max(100)
  .regex(/^[^\p{Cc}]*$/u, 'must not contain control characters')
  .default('');

// Only the shape is checked here; the ingestion module rejects ids it does not know.
const languageList = z
  .string()
  .transform((value) => commaList(value.toLowerCase()))
  .pipe(
    z
      .array(z.string().regex(/^[a-z0-9+#-]{1,32}$/, 'must be language ids'))
      .min(1)
      .max(100),
  )
  .optional();

const envSchema = z
  .object({
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_TOKEN_FILE: z.string().min(1).default('.local/api-token.secret'),
    FACTORY_API_TOKEN_FILE: z
      .string()
      .min(1)
      .default('.local/factory-api-token.secret'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('log'),
    LOG_FORMAT: z.enum(LOG_FORMATS).default('text'),
    DATABASE_URL: z.url().optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_IDLE_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(3600000)
      .default(10000),
    DATABASE_STATEMENT_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1)
      .max(600000)
      .default(30000),
    ALLOWED_REPO_ROOTS: pathList,
    REPO_REQUIRE_GIT_DIR: enabledByDefaultFlag,
    ALLOWED_DOCUMENT_ROOTS: pathList,
    HOST_PATH_PREFIX: z
      .string()
      .max(4096)
      .regex(/^([a-z]:[\\/]|\/)/i, 'must be an absolute path')
      .optional(),
    CONTAINER_PATH_PREFIX: z
      .string()
      .max(4096)
      .regex(/^\//, 'must be an absolute POSIX path')
      .optional(),
    INFERENCE_BASE_URL: z.url().default('http://127.0.0.1:11434'),
    INFERENCE_PROVIDER: z.enum(['local']).default('local'),
    INFERENCE_RUNTIME: z.enum(INFERENCE_RUNTIMES).default('ollama'),
    EMBEDDING_MODEL: z.string().min(1).default('bge-m3'),
    CHAT_MODEL: z.string().min(1).default('qwen2.5-coder:7b'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1024),
    INFERENCE_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(600000)
      .default(30000),
    INFERENCE_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(256).default(32),
    EMBEDDING_QUERY_PREFIX: embeddingPrefix,
    EMBEDDING_DOCUMENT_PREFIX: embeddingPrefix,
    INGEST_MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .default(512 * 1024),
    INGEST_MAX_TOTAL_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .default(100 * 1024 * 1024),
    INGEST_LANGUAGES: languageList,
    INGEST_EXCLUDE_PATTERNS: z
      .string()
      .default('')
      .transform(commaList)
      .pipe(z.array(z.string().max(256)).max(256)),
    CHUNK_MAX_CHARS: z.coerce.number().int().min(200).max(20000).default(2000),
    CHUNK_OVERLAP_CHARS: z.coerce.number().int().min(0).default(200),
    DOCUMENT_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(1024 * 1024 * 1024)
      .default(50 * 1024 * 1024),
    DATA_DIR: z.string().min(1).default('.local/data'),
    UPLOAD_MAX_FILES: z.coerce.number().int().min(1).max(1000).default(100),
    PARSE_WORKERS: z.coerce.number().int().min(1).max(16).optional(),
    PARSE_INLINE_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(0)
      .default(1024 * 1024),
    PARSE_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(600000)
      .default(60000),
    PARSE_WORKER_MAX_MEMORY_MB: z.coerce
      .number()
      .int()
      .min(64)
      .max(8192)
      .default(512),
    XLSX_MAX_CELLS: z.coerce
      .number()
      .int()
      .min(1)
      .max(50_000_000)
      .default(200_000),
    PDF_MAX_PAGES: z.coerce.number().int().min(1).max(100_000).default(500),
    ARCHIVE_MAX_UNCOMPRESSED_BYTES: z.coerce
      .number()
      .int()
      .min(1024 * 1024)
      .max(4 * 1024 * 1024 * 1024)
      .default(256 * 1024 * 1024),
    INDEXING_EMBED_CONCURRENCY: z.coerce
      .number()
      .int()
      .min(1)
      .max(8)
      .default(2),
    RETRIEVAL_CANDIDATE_LIMIT: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(40),
    RETRIEVAL_MAX_CHUNKS: z.coerce.number().int().min(1).max(50).default(8),
    RETRIEVAL_MAX_CONTEXT_CHARS: z.coerce
      .number()
      .int()
      .min(200)
      .max(200000)
      .default(12000),
    RETRIEVAL_RRF_K: z.coerce.number().int().min(1).max(1000).default(60),
    RETRIEVAL_HNSW_EF_SEARCH: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(100),
    RETRIEVAL_DEBUG_ENDPOINT: disabledByDefaultFlag,
    EXTERNAL_DISCLOSURE_ENABLED: disabledByDefaultFlag,
    CHAT_MAX_QUESTION_CHARS: z.coerce
      .number()
      .int()
      .min(100)
      .max(20000)
      .default(4000),
    CHAT_HISTORY_TURNS: z.coerce.number().int().min(0).max(20).default(4),
    CHAT_HISTORY_MAX_CHARS: z.coerce
      .number()
      .int()
      .min(0)
      .max(50000)
      .default(4000),
    CHAT_MAX_CONCURRENT: z.coerce.number().int().min(1).max(4).default(1),
    CHAT_GENERATION_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(1800000)
      .default(120000),
    CHAT_MIN_VECTOR_SIMILARITY: z.coerce.number().min(0).max(1).default(0.5),
    CHAT_MIN_TERM_COVERAGE: z.coerce.number().min(0).max(1).default(0.5),
    CHAT_RETENTION_DAYS: z.coerce.number().int().min(1).max(36500).optional(),
    CHAT_CONTEXT_TOKENS: z.coerce
      .number()
      .int()
      .min(2048)
      .max(131072)
      .default(8192),
    CHAT_MAX_ANSWER_TOKENS: z.coerce
      .number()
      .int()
      .min(64)
      .max(16384)
      .default(1024),
    CHAT_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.1),
    CHAT_REWRITE_FOLLOW_UPS: enabledByDefaultFlag,
  })
  .superRefine((env, ctx) => {
    if (
      (env.HOST_PATH_PREFIX === undefined) !==
      (env.CONTAINER_PATH_PREFIX === undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['HOST_PATH_PREFIX'],
        message: 'must be set together with CONTAINER_PATH_PREFIX',
      });
    }
    if (!LOOPBACK_HOSTS.has(env.API_HOST)) {
      ctx.addIssue({
        code: 'custom',
        path: ['API_HOST'],
        message: 'must be a loopback address',
      });
    }
    if (env.CHUNK_OVERLAP_CHARS >= env.CHUNK_MAX_CHARS) {
      ctx.addIssue({
        code: 'custom',
        path: ['CHUNK_OVERLAP_CHARS'],
        message: 'must be smaller than CHUNK_MAX_CHARS',
      });
    }
    if (env.INDEXING_EMBED_CONCURRENCY >= env.DATABASE_POOL_MAX) {
      ctx.addIssue({
        code: 'custom',
        path: ['INDEXING_EMBED_CONCURRENCY'],
        message: 'must be smaller than DATABASE_POOL_MAX',
      });
    }
    if (env.RETRIEVAL_CANDIDATE_LIMIT < env.RETRIEVAL_MAX_CHUNKS) {
      ctx.addIssue({
        code: 'custom',
        path: ['RETRIEVAL_MAX_CHUNKS'],
        message: 'must not exceed RETRIEVAL_CANDIDATE_LIMIT',
      });
    }
    if (env.RETRIEVAL_MAX_CONTEXT_CHARS < env.CHUNK_MAX_CHARS) {
      ctx.addIssue({
        code: 'custom',
        path: ['RETRIEVAL_MAX_CONTEXT_CHARS'],
        message: 'must be at least CHUNK_MAX_CHARS',
      });
    }
    if (env.INGEST_MAX_FILE_BYTES > env.INGEST_MAX_TOTAL_BYTES) {
      ctx.addIssue({
        code: 'custom',
        path: ['INGEST_MAX_FILE_BYTES'],
        message: 'must not exceed INGEST_MAX_TOTAL_BYTES',
      });
    }
    if (env.CHAT_MAX_ANSWER_TOKENS * 2 > env.CHAT_CONTEXT_TOKENS) {
      ctx.addIssue({
        code: 'custom',
        path: ['CHAT_MAX_ANSWER_TOKENS'],
        message: 'must be at most half of CHAT_CONTEXT_TOKENS',
      });
    }
  });

export interface AppConfig {
  api: {
    host: string;
    port: number;
    tokenFile: string;
    /** The factory's own credential: retrieval routes and retrieval token minting only. */
    factoryTokenFile: string;
  };
  logging: { level: LogLevel; format: LogFormat };
  databaseUrl?: string;
  database: DatabaseConfig;
  allowedRepoRoots: string[];
  requireGitDirectory: boolean;
  allowedDocumentRoots: string[];
  /** Set when the API runs in a container: host paths users type are rewritten to the mount. */
  hostPathMapping?: HostPathMapping;
  inference: InferenceConfig;
  ingestion: IngestionConfig;
  documents: DocumentsConfig;
  parsing: ParsingConfig;
  indexing: IndexingConfig;
  retrieval: RetrievalConfig;
  privacy: PrivacyConfig;
  chat: ChatConfig;
}

export interface HostPathMapping {
  hostPrefix: string;
  containerPrefix: string;
}

export interface DatabaseConfig {
  poolMax: number;
  idleTimeoutMs: number;
  /** Server-side limit per statement; a slower query is cancelled. */
  statementTimeoutMs: number;
}

export interface InferenceConfig {
  /** Where requests may go; only loopback exists. */
  provider: 'local';
  /** Which runtime answers there; selects the adapter. */
  runtime: InferenceRuntime;
  baseUrl: string;
  embeddingModel: string;
  chatModel: string;
  embeddingDimensions: number;
  timeoutMs: number;
  /** Applies to embeddings only; streaming chat is never retried. */
  maxRetries: number;
  embeddingBatchSize: number;
  /** Prepended to search queries before embedding; empty for models that need none. */
  embeddingQueryPrefix: string;
  /** Prepended to indexed text before embedding; part of the embedding identity. */
  embeddingDocumentPrefix: string;
}

export interface IngestionConfig {
  maxFileBytes: number;
  maxTotalBytes: number;
  /** Language ids to index; undefined means every language the ingestion module knows. */
  languages?: string[];
  excludePatterns: string[];
  chunkMaxChars: number;
  chunkOverlapChars: number;
}

export interface IndexingConfig {
  /** Files embedded in parallel within one index job. */
  embedConcurrency: number;
}

export interface DocumentsConfig {
  /** Larger documents are skipped with the reason too-large. */
  maxBytes: number;
  /** Absolute directory for uploaded originals and upload temp files. */
  dataDir: string;
  /** Files accepted in one upload request. */
  uploadMaxFiles: number;
}

export interface ParsingConfig {
  workers: number;
  /** Text documents up to this size are parsed in the API thread; binary formats always go to a worker. */
  inlineMaxBytes: number;
  timeoutMs: number;
  workerMaxMemoryMb: number;
  /** A workbook with more non-empty cells is skipped as too-many-cells. */
  xlsxMaxCells: number;
  /** A PDF with more pages is skipped as too-many-pages. */
  pdfMaxPages: number;
  /** Cap on the uncompressed size of the parts read from a zip-based document (XLSX, later DOCX and ODF). */
  archiveMaxUncompressedBytes: number;
}

export interface RetrievalConfig {
  /** Chunks each search (vector, lexical) contributes before fusion. */
  candidateLimit: number;
  maxChunks: number;
  maxContextChars: number;
  rrfK: number;
  /** pgvector hnsw.ef_search for each vector query. */
  hnswEfSearch: number;
  /** Exposes POST /search for inspecting retrieval. */
  debugEndpoint: boolean;
}

export interface PrivacyConfig {
  /** Master switch: while false, no source content may be disclosed, whatever the source modes are. */
  externalDisclosureEnabled: boolean;
}

export interface ChatConfig {
  maxQuestionChars: number;
  /** Previous question and answer pairs included in the prompt. */
  historyTurns: number;
  historyMaxChars: number;
  /** Concurrent generations; more requests get 429. */
  maxConcurrent: number;
  /** Wall-time limit for one chat request, including retrieval. */
  generationTimeoutMs: number;
  /** Below this best cosine similarity, with no lexical hit, chat abstains. */
  minVectorSimilarity: number;
  /** Share of query terms one lexically matched chunk must contain to count as a lexical hit. */
  minTermCoverage: number;
  /** Undefined keeps conversations until deleted. */
  retentionDays?: number;
  /** Model context window for prompt and answer together; the prompt is fitted to it. */
  contextTokens: number;
  maxAnswerTokens: number;
  temperature: number;
  /** Rewrites a follow-up into a standalone retrieval query with one extra model call. */
  rewriteFollowUps: boolean;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

export class ConfigError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid configuration: ${issues.join('; ')}`);
    this.name = 'ConfigError';
  }
}

/** Throws ConfigError listing keys and reasons only, never the offending values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const defined = Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map(
        (i) => `${i.path.join('.') || 'config'}: ${i.message}`,
      ),
    );
  }
  const e = result.data;
  return {
    api: {
      host: e.API_HOST,
      port: e.API_PORT,
      tokenFile: resolve(e.API_TOKEN_FILE),
      factoryTokenFile: resolve(e.FACTORY_API_TOKEN_FILE),
    },
    logging: { level: e.LOG_LEVEL, format: e.LOG_FORMAT },
    databaseUrl: e.DATABASE_URL,
    database: {
      poolMax: e.DATABASE_POOL_MAX,
      idleTimeoutMs: e.DATABASE_IDLE_TIMEOUT_MS,
      statementTimeoutMs: e.DATABASE_STATEMENT_TIMEOUT_MS,
    },
    allowedRepoRoots: e.ALLOWED_REPO_ROOTS,
    requireGitDirectory: e.REPO_REQUIRE_GIT_DIR,
    allowedDocumentRoots: e.ALLOWED_DOCUMENT_ROOTS,
    hostPathMapping:
      e.HOST_PATH_PREFIX !== undefined && e.CONTAINER_PATH_PREFIX !== undefined
        ? {
            hostPrefix: e.HOST_PATH_PREFIX,
            containerPrefix: e.CONTAINER_PATH_PREFIX,
          }
        : undefined,
    inference: {
      provider: e.INFERENCE_PROVIDER,
      runtime: e.INFERENCE_RUNTIME,
      baseUrl: e.INFERENCE_BASE_URL,
      embeddingModel: e.EMBEDDING_MODEL,
      chatModel: e.CHAT_MODEL,
      embeddingDimensions: e.EMBEDDING_DIMENSIONS,
      timeoutMs: e.INFERENCE_TIMEOUT_MS,
      maxRetries: e.INFERENCE_MAX_RETRIES,
      embeddingBatchSize: e.EMBEDDING_BATCH_SIZE,
      embeddingQueryPrefix: e.EMBEDDING_QUERY_PREFIX,
      embeddingDocumentPrefix: e.EMBEDDING_DOCUMENT_PREFIX,
    },
    ingestion: {
      maxFileBytes: e.INGEST_MAX_FILE_BYTES,
      maxTotalBytes: e.INGEST_MAX_TOTAL_BYTES,
      languages: e.INGEST_LANGUAGES,
      excludePatterns: e.INGEST_EXCLUDE_PATTERNS,
      chunkMaxChars: e.CHUNK_MAX_CHARS,
      chunkOverlapChars: e.CHUNK_OVERLAP_CHARS,
    },
    documents: {
      maxBytes: e.DOCUMENT_MAX_BYTES,
      dataDir: resolve(e.DATA_DIR),
      uploadMaxFiles: e.UPLOAD_MAX_FILES,
    },
    parsing: {
      workers: e.PARSE_WORKERS ?? defaultParseWorkers(),
      inlineMaxBytes: e.PARSE_INLINE_MAX_BYTES,
      timeoutMs: e.PARSE_TIMEOUT_MS,
      workerMaxMemoryMb: e.PARSE_WORKER_MAX_MEMORY_MB,
      xlsxMaxCells: e.XLSX_MAX_CELLS,
      pdfMaxPages: e.PDF_MAX_PAGES,
      archiveMaxUncompressedBytes: e.ARCHIVE_MAX_UNCOMPRESSED_BYTES,
    },
    indexing: {
      embedConcurrency: e.INDEXING_EMBED_CONCURRENCY,
    },
    retrieval: {
      candidateLimit: e.RETRIEVAL_CANDIDATE_LIMIT,
      maxChunks: e.RETRIEVAL_MAX_CHUNKS,
      maxContextChars: e.RETRIEVAL_MAX_CONTEXT_CHARS,
      rrfK: e.RETRIEVAL_RRF_K,
      hnswEfSearch: e.RETRIEVAL_HNSW_EF_SEARCH,
      debugEndpoint: e.RETRIEVAL_DEBUG_ENDPOINT,
    },
    privacy: { externalDisclosureEnabled: e.EXTERNAL_DISCLOSURE_ENABLED },
    chat: {
      maxQuestionChars: e.CHAT_MAX_QUESTION_CHARS,
      historyTurns: e.CHAT_HISTORY_TURNS,
      historyMaxChars: e.CHAT_HISTORY_MAX_CHARS,
      maxConcurrent: e.CHAT_MAX_CONCURRENT,
      generationTimeoutMs: e.CHAT_GENERATION_TIMEOUT_MS,
      minVectorSimilarity: e.CHAT_MIN_VECTOR_SIMILARITY,
      minTermCoverage: e.CHAT_MIN_TERM_COVERAGE,
      retentionDays: e.CHAT_RETENTION_DAYS,
      contextTokens: e.CHAT_CONTEXT_TOKENS,
      maxAnswerTokens: e.CHAT_MAX_ANSWER_TOKENS,
      temperature: e.CHAT_TEMPERATURE,
      rewriteFollowUps: e.CHAT_REWRITE_FOLLOW_UPS,
    },
  };
}
