# Local items

Progress overview. Each item file has the details; update the checkbox when its status changes.

## Bugs

- [x] [001 Shutdown hooks are not enabled](bugs/001-shutdown-hooks-not-enabled.md): fixed in PR #7

## Security

- [x] [001 Host/Origin validation](security/001-host-origin-validation.md): fixed in PR #8
- [x] [002 Non-loopback without TLS or auth](security/002-non-loopback-without-tls-auth.md): fixed in PR #8 (flag removed)
- [x] [003 Local API token authentication](security/003-local-api-token-auth.md): fixed in PR #8
- [ ] [004 Security headers and CSP](security/004-security-headers-csp.md): Stage 19
- [ ] [005 Safe rendering of model output](security/005-safe-rendering-of-model-output.md): Stage 17
- [x] [006 Chat stream abort and limits](security/006-chat-stream-abort-and-limits.md): fixed in PR #15
- [ ] [007 Ollama exposure](security/007-ollama-exposure.md): Stage 19
- [ ] [008 Data at rest and deletion](security/008-data-at-rest-and-deletion.md): Stage 19

## Improvements

- [x] [001 Logging](improvements/001-logging.md): fixed in PR #9
- [~] [002 Health liveness and readiness](improvements/002-health-liveness-readiness.md): partly done, `/health/live` exists
- [x] [003 Database pool and statement timeout](improvements/003-database-pool-and-statement-timeout.md): Stage 7
- [ ] [004 Index job time limit](improvements/004-index-job-time-limit.md): Stage 18
- [~] [005 Chat retention and backups](improvements/005-chat-retention-and-backups.md): retention fixed in PR #15; backups not done
- [ ] [006 Dependency scanning](improvements/006-dependency-scanning.md): Stage 19
- [ ] [007 OpenAPI](improvements/007-openapi.md): Stage 18
- [~] [008 Pagination](improvements/008-pagination.md): conversations and messages in PR #15; other lists not yet
- [ ] [009 Required e2e suite](improvements/009-required-e2e.md): Stage 17
- [ ] [010 Commitlint](improvements/010-commitlint.md)
- [~] [011 Chat evaluation report](improvements/011-chat-evaluation-report.md): 3b reports committed; 7b rerun and threshold tuning open
- [x] [012 MCP search: mark results as partial](improvements/012-mcp-partial-results.md): decision 0018
- [ ] [013 MCP read and outline](improvements/013-mcp-read-and-outline.md)
- [x] [014 MCP grep (exhaustive exact and regex search)](improvements/014-mcp-grep.md): decision 0018
- [ ] [015 MCP find definition and references](improvements/015-mcp-definitions-and-references.md)
- [ ] [016 JSON key paths and heading-aware Markdown](improvements/016-mcp-non-code-files.md)
- [ ] [017 File path terms in lexical search](improvements/017-mcp-path-terms.md)
- [ ] [018 Search filters and per-source excludes](improvements/018-mcp-filters-and-source-excludes.md)
- [ ] [019 Index freshness in MCP results](improvements/019-mcp-index-freshness.md)
- [ ] [020 Describe scopes in list_scopes](improvements/020-mcp-describe-scopes.md)
- [ ] [021 Similar past changes and co-changed files](improvements/021-mcp-similar-changes.md): needs its own stage and decision
- [x] [022 Index everything that is not git-ignored](improvements/022-index-everything-not-git-ignored.md): fixed in PR #43
- [ ] [023 Retrieval recall evaluation](improvements/023-retrieval-recall-evaluation.md)
- [ ] [024 URL routing in the web UI](improvements/024-ui-routing.md)
