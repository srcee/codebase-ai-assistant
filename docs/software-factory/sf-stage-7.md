# SF Stage 7 — Knowledge Loop

**Goal:** Feed what the factory decided back into the assistant, so chat and retrieval can answer why something was built the way it was, without letting rejected or untrusted agent output into the index.

**Status:** Planned.

**Prerequisites:** SF Stage 6.

## Steps

1. Export:
   - When a job reaches `merged`, the factory writes one markdown file per job to a `factory-export` volume: issue link, PR link, rescoped summary, spec, final review verdicts, approval, and merge time.
   - Check output, transcripts, and rejected or closed jobs are never exported.
2. Project setting: `exportToKnowledge` is off by default. While it's off, nothing is written to the volume.
3. Indexing:
   - The API mounts `factory-export` read-only under an allowed root.
   - The user adds the project's export folder as a linked documentation source of the same project (Stage 21 folder browser), and re-index picks up new files. The factory never registers sources or calls indexing routes.
4. Retention: deleting a job's export file and re-indexing removes it from the index (Stage 21 re-index behavior).
5. Privacy:
   - The export folder of a project is written only while the project is public. A project that turns private stops exports.
   - Files already exported stay in that project and inherit its new mode, like any other source.
6. Web: settings get the export toggle with a note that it applies to merged jobs only. The job page shows "exported" with the file name.

## Tests

- **Export rules:** only merged jobs are exported; check output and transcripts never are; the toggle off writes nothing.
- **Privacy:** a private project gets no exports; an exported file is found by retrieval only within its own project's scope.
- **Read-only mount:** the API container cannot write to the export volume.
- **Manual smoke test:** merge a factory PR, re-index the export source, and ask the assistant why the change was made; the answer cites the exported spec.

## Definition of Done

- Merged factory work is searchable as documentation of its project when the user opts in.
- Lint, test, and build pass for every touched project.

## Out of scope

- Automatic source registration or re-index triggered by the factory.
- Exporting to the repository itself (for example committing specs under `docs/`).
