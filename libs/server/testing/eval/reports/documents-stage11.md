# Retrieval evaluation: documents-stage11

Generated 2026-12-13T13:06:57.047Z from question set v2 (42 questions).

## Results

| Mode    | Recall@5 | Recall@10 | MRR@10 | p50   | p95   |
| ------- | -------- | --------- | ------ | ----- | ----- |
| vector  | 97.6%    | 100.0%    | 0.821  | 45 ms | 50 ms |
| lexical | 85.7%    | 97.6%     | 0.702  | 4 ms  | 5 ms  |
| hybrid  | 92.9%    | 100.0%    | 0.757  | 48 ms | 52 ms |

## Recall@10 by category

| Category          | Questions | vector | lexical | hybrid |
| ----------------- | --------- | ------ | ------- | ------ |
| role-permission   | 6         | 100.0% | 100.0%  | 100.0% |
| table-row         | 5         | 100.0% | 100.0%  | 100.0% |
| workflow          | 8         | 100.0% | 100.0%  | 100.0% |
| glossary          | 4         | 100.0% | 100.0%  | 100.0% |
| exact-term        | 5         | 100.0% | 100.0%  | 100.0% |
| paraphrase        | 6         | 100.0% | 83.3%   | 100.0% |
| permission-matrix | 8         | 100.0% | 100.0%  | 100.0% |

## Questions with a missed location in the top 10

- vector: none
- lexical: paraphrase-04
- hybrid: none

## Indexing

- Files: 14 indexed of 14 discovered (coverage 100.0%), 0 skipped, 0 failed
- Chunks: 54
- Duration: 8564 ms

## Configuration

- Embedding identity: ollama/bge-m3
- Query prefix: "", document prefix: ""
- Chunks: up to 2000 characters, 200 overlap, chunking version markdown-1, text-1, html-1, csv-1, tsv-1, xlsx-1, pdf-1, docx-1, pptx-1, odt-1, ods-1, odp-1, legacy-office-1
- Candidates per search: 40, RRF k: 60, HNSW ef_search: 100
