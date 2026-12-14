# Improvement 022: Index everything that is not git-ignored

- **Status:** Done
- **Severity:** Medium
- **Area:** `apps/api/src/app/modules/ingestion`, `apps/api/src/app/modules/document-collections`, decision 0004
- **Target stage:** Any

## Problem

Config and plain-text files (CI workflows, compose files, deployment manifests, Bruno requests, formatter and editor configs, ignore files, hook scripts) were skipped as `unsupported-extension`, and files with token-like text such as auth guards, README files and test helpers were skipped as `secret-content`. Planning questions about them found nothing.

## Fix

A code repository is indexed as git would commit it:

- `.gitignore` files and `.git/info/exclude` decide what is local-only. The exclude file is read only when `.git` and `.git/info` are real directories; global git excludes are not read.
- The secret-filename list and the secret-content scan apply to document collections only. A committed secret is indexed like other content.
- YAML, TOML, INI, `.properties` and XML have language ids; any other text file is `text`. `INGEST_LANGUAGES` can still narrow the set.
- Built-in exclusions add `.svg`, `.DS_Store`, `Thumbs.db` and `desktop.ini`; lockfiles stay excluded.
- Code uploads accept every non-excluded file.

See [decision 0004](../../decisions/0004-ingestion-discovery-and-chunking.md).

## Remaining

Committed noise (for example benchmark folders) needs [018](018-mcp-filters-and-source-excludes.md); until then use `INGEST_EXCLUDE_PATTERNS` or `.gitignore`.

## Related

- [018-mcp-filters-and-source-excludes.md](018-mcp-filters-and-source-excludes.md)
- [Decision 0004](../../decisions/0004-ingestion-discovery-and-chunking.md)
