# SF Stage 8 — Dashboards

**Goal:** Show Eddie's numbers as charts, per project and across all projects: throughput, cost, flow, quality, and load.

**Status:** Planned.

**Prerequisites:** SF Stage 7.

## Steps

1. Metrics:
   - `MetricsService` extends the query service behind the Stage 7 tools, so the dashboards and Eddie's answers give the same numbers.
   - Everything comes from SQL over `factory_usage`, `factory_jobs`, `factory_job_events`, `factory_rounds`, and `factory_artifacts`. Time in each step comes from event timestamps; time spent paused is counted separately.
   - `GET /factory/metrics/<panel>?projectId&from&to&groupBy` for the panels below; without `projectId` the result covers all linked public projects.
2. Panels:
   - **Summary:** merged, in progress, waiting on the user, cost in the period, cost per merged issue, median lead time.
   - **Throughput:** issues merged, rejected, and escalated per day or week.
   - **Cost:** cost per day by model, role, or connection; the distribution of cost per issue; the most expensive issues; budget burn against the monthly budgets; the share of estimated cost.
   - **Flow:** median and 90th percentile time per step; a cumulative flow diagram of the board columns over time; time spent per wait reason.
   - **Quality:** first-pass gate rate, rounds per job, findings per reviewer kind, needs-human rate, and human changes requested after approval.
   - **Load:** concurrent jobs over time against the machine, project, and gate limits; rate-limit hits per connection.
3. Global dashboard: the same panels across projects, with a breakdown per project and a project filter.
4. Charts: `@mantine/charts` (built on Recharts), pinned to the exact version that matches `@mantine/core`. Record the choice in decision 0015.
5. Web:
   - A Dashboard view on the Eddie tab and a global dashboard reachable from the header indicator.
   - A period picker (today, 7 days, 30 days, custom). Clicking a bar or point opens the matching job list or board filter.
   - Empty states for projects without jobs.

## Tests

- **Aggregations:** each panel against fixture jobs, events, and usage built with factories; cost totals equal the ledger sum; time in step handles pauses, retries, and restarts.
- **Consistency:** the dashboard and the Stage 7 tools return the same figures for the same filter.
- **Privacy:** a project that turned private disappears from the global dashboard and its project dashboard reports `project-not-public`.
- **Web:** each panel renders data and empty states; click-through applies the right filter.

## Definition of Done

- Per project and globally, the user sees how many issues Eddie resolved, what they cost, where jobs spend their time, and how often they need a human, for any period.
- Lint, test, and build pass for every touched project.

## Out of scope

- Comparing configurations (models and prompt versions per role) and retrieval recall (Stage 10).
- Exporting metrics outside the machine.
