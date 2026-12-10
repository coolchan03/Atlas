# Implementation plan

## Agent teams (feat/agent-teams)

Built: pure round loop (`src/teams/orchestrator.ts`), deterministic checks (`src/teams/checks.ts`), presets and cloning (`src/teams/presets.ts`), store and project runner (`src/teams/store.ts`, `src/teams/runner.ts`), Teams and Team detail screens, and a Home entry.

## Parked

- Member tools are recorded but not run. The team model call is a single turn (`askModel`), so a member cannot read files, search the knowledge base or write. Needs a tool-capable call path plus the normal write approval.
- Required-documents check matches names against all knowledge-base documents. Documents are not yet linked to a project, so the check cannot scope to one project.
- Outline coverage is a substring match on each outline point. It does not detect paraphrased coverage; a model review is needed for that.
- A full run has not been exercised on a device or against a live model. The loop is covered by unit tests with a fake model caller only.
- Team members beyond the first two are reviewers in turn (round-robin). No test covers three or more members.
