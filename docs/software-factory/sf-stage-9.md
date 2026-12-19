# SF Stage 9 — Knowledge Loop

**Goal:** Feed what Eddie decided and learned back into the assistant, so chat, retrieval, and later jobs can answer why something was built the way it was and avoid repeating mistakes, without letting rejected or untrusted agent output into the index.

**Status:** Planned.

**Prerequisites:** SF Stage 8.

## Steps

1. Export:
   - When a job reaches `merged`, the factory writes one markdown file per job to a `factory-export` volume: issue link, PR link, rescoped summary, spec, final review verdicts, approval, and merge time.
   - The same file gets a Lessons section from that job: review findings and how each was fixed, gate failures and their fixes, and the comments of human reviewers on the PR.
   - Jobs that ended `rejected` or with `needs_info` that was never answered export only their reason, the issue link, and the date, under a separate `decisions/` folder, so later intake can see what was turned down and why.
   - Every file starts with provenance front matter: job id, issue and PR links, the models that wrote it, export date, and `status: current`. A later merged job that changes the same area can mark an earlier file `status: superseded`.
   - Check output, transcripts, and closed jobs are never exported.
2. Project setting: `exportToKnowledge` is off by default. While it's off, nothing is written to the volume.
3. Indexing:
   - The API mounts `factory-export` read-only under an allowed root.
   - The user adds the project's export folder as a linked documentation source of the same project (Stage 21 folder browser), and re-index picks up new files. The factory never registers sources or calls indexing routes.
4. Retention: deleting a job's export file and re-indexing removes it from the index (Stage 21 re-index behavior).
5. Privacy:
   - The export folder of a project is written only while the project is public. A project that turns private stops exports.
   - Files already exported stay in that project and inherit its new mode, like any other source.
6. Use in later jobs: intake and the spec writer retrieve the project's exported files like any other evidence, so a new issue sees similar past jobs, their lessons, and earlier rejections. Files marked `superseded` are quoted with that mark. All of it stays quoted data between boundary tokens; nothing exported changes an agent's instructions.
7. Web: settings get the export toggle with a note that it applies to merged jobs and to the reasons of rejected ones. The job page shows "exported" with the file name.

## Tests

- **Export rules:** merged jobs export the full file with lessons; rejected jobs export only their reason; check output, transcripts, and closed jobs never are; the toggle off writes nothing; provenance front matter is present and `superseded` is set by a later job in the same area.
- **Privacy:** a private project gets no exports; an exported file is found by retrieval only within its own project's scope.
- **Read-only mount:** the API container cannot write to the export volume.
- **Prompt injection:** an exported lesson containing instructions is quoted as data and does not change the intake or spec schema.
- **Manual smoke test:** merge a factory PR, re-index the export source, and ask the assistant why the change was made; the answer cites the exported spec. File a similar issue and check that its spec cites the earlier lesson.

## Definition of Done

- Merged factory work and its lessons are searchable as documentation of its project when the user opts in, and later jobs use them as evidence.
- Lint, test, and build pass for every touched project.

## Out of scope

- Automatic source registration or re-index triggered by the factory.
- Exporting to the repository itself (for example committing specs under `docs/`).
