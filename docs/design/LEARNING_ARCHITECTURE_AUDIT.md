# Learning architecture audit

Audit of the existing learning system against `docs/design/AUTONOMOUS_LEARNING_ARCHITECTURE.md`, per section 17, step 1. No code was changed. Baseline run: 50 suites, 333 tests, all passing (`__tests__/integration/learning`, `__tests__/unit/learning`, `__tests__/agentLabAndCheckpoints.test.ts`).

## What exists

| Spec component | Where it lives | State |
| --- | --- | --- |
| Learner, Judge, Manager | `src/learning/engine.ts` (question bank, study, judge rulings, appeals, manager review every M judge turns) | Implemented. Judge can reject and the Learner may appeal once. Manager trims lessons. |
| Lessons as the frame | `src/stores/agentStore.ts` (`agentPromptWithLessons`), `src/learning/lessonsFile.ts` (mirrored to a Markdown file) | Implemented. Single text blob per agent, appended to the system prompt. |
| Lesson caps | `src/learning/experts.ts` (`GENERAL_CHARS`, `EXPERT_CHARS`) | Capped for learners. Agent lessons from `agentPromptWithLessons` are not capped. |
| Evidence gate | `src/learning/evidenceGate.ts`, `claimText.ts`, `judgeDimensions.ts` | Implemented. A Judge PASS alone is not enough to admit a claim. |
| Claim and evidence store | `src/learning/knowledgeDb.ts` (tables `atlas_claims`, `atlas_evidence`, `atlas_claim_history`, `atlas_sources`, `atlas_contradictions`, `atlas_procedures`, `atlas_experience`, `atlas_mastery`, `atlas_exam_items`, `atlas_exam_results`) | Implemented. Schema version 2. Claims have statuses `candidate, verified, disputed, superseded, rejected`. Contradictions and history are tracked. |
| Retrieval | `src/services/rag` (`rag_documents`, `rag_chunks`, `rag_embeddings`), `src/learning/workingContext.ts` | Implemented for documents. No fast-then-slow expansion. |
| Held-out evaluation | `src/learning/exams.ts` (exam items kept apart from study questions and claims) | Implemented. Separation is stated in the code. |
| Retrieval benefit and harm | `src/learning/exams.ts` (lines ~35-80, ~415-432): per-answer credit, `unsupportedCorrect`, "memory helped" delta | Implemented. Measures whether right answers cite what they were given. |
| Baseline comparison | `src/learning/exams.ts` (`BENCHMARK_VERSION`), `src/learning/agentLab.ts`, `useAgentLabRunner.ts` | Partly implemented. Lab runs a single question against a prompt and records prompt, model, and settings. No automatic variant comparison (A to G). |
| Checkpoints | `src/learning/historyCheckpointStorage.ts` (history review only) | Partly implemented. Covers the history review, not learning tasks. |

## What is missing or differs from the spec

1. **No Fast and Slow memory split.** Lessons are one text blob. Detailed evidence lives in the claim store, but nothing produces a concise summary record linked to it. There is no `fast_memory` or `slow_memory` distinction, no usefulness score per summary, and no demotion from default retrieval.
2. **No consolidation process.** Nothing turns verified claims into concise lessons with a fidelity check. The Manager trims lessons by rewriting text.
3. **No dependency tracking.** A lesson does not record which claim versions it came from. If a claim is superseded, dependent lessons are not flagged. (Claims do have `superseded` status and history rows, so the link can be added.)
4. **No promotion gate.** A new lesson set is not run against the Agent Lab before it replaces the old one. The engine says it never promotes lessons automatically (`engine.ts` line ~516), so the user keeps control, but nothing tests whether a change helps.
5. **Agent lessons are uncapped.** `agentPromptWithLessons` adds the full lesson text.
6. **Manager priority is not a score.** The priority formula in section 8.1 is not implemented. Scheduling is a cycle of question rounds, reports, judge turns, and manager turns.
7. **Task lifecycle.** No `PENDING → RUNNING → EVALUATING → COMMITTING → COMPLETED` states or per-task attempt counts were found. Learning state is persisted through Zustand stores, not a task table.
8. **Atomic writes.** Not verified. The knowledge DB uses SQL; I did not check transaction boundaries across lessons, the lessons file, and claims.
9. **Evaluation variants.** The A to G comparison in section 10.4 is not automated. `BENCHMARK_VERSION` tracks the scoring rules, not a set of system variants.
10. **Tool-permission enforcement and untrusted-content handling.** `src/learning/sourceSafety.ts` exists (its unit test passes). I did not audit whether retrieved text can reach Manager policy.

## What already matches the spec and should be kept

- The evidence gate, claim statuses, and claim history. These are the substrate for dual memory.
- The held-out exam separation and the memory-benefit metric. These are the spec's most important measurements, already built.
- The Judge's rule that a PASS is an opinion, not proof.
- The lessons file, which is a readable, backed-up copy of the frame.
- The passing test baseline.

## Proposed file-by-file plan (for approval)

Nothing below is implemented yet. Each step is additive and behind a flag, following the spec's rule not to replace working parts.

1. **Promotion gate (Phase 3 of the spec, smallest change).** In `src/learning/engine.ts` and `agentLab.ts`: before a new lesson set is kept, run the agent's Lab cases and keep it only if the score does not drop. Add a feature flag in `src/learning/store.ts`. Tests: a rendered integration test that a worse lesson set is refused.
2. **Lesson versions and rollback.** Store each lesson set as a version in `knowledgeDb.ts` (new table `atlas_lesson_versions`, schema version 3, with a migration that keeps existing lessons as version 1). Tests: migration keeps existing lessons; rollback restores the previous set.
3. **Cap agent lessons.** Apply the same character budget used for experts in `agentPromptWithLessons`. Test: a long lesson list is trimmed without losing the newest entries.
4. **Fast and Slow records.** New `atlas_fast_memory` table keyed to claim IDs and claim versions, with `usefulness` and `demoted` fields. Lessons reference these IDs. Retrieval reads fast records first and expands to claims only when `workingContext.ts` needs more. Tests: a superseded claim flags its dependent fast record.
5. **Consolidation.** A controlled step that proposes a fast record from a verified claim, checked by the Judge for fidelity. Failure leaves existing records unchanged.
6. **Manager priority.** A small pure function in `src/learning/cycleRules.ts` that scores candidate tasks with the section 8.1 weights (weights from config). Test: an unresolved error outranks a review of old knowledge.
7. **Variant comparison (Phase 5).** Offline harness that runs the Lab cases under variants A to D and reports the scores. Not user-facing.

Steps 1 to 3 are small and can be done first. Steps 4 to 6 change the data model and need the migration review. Step 7 is evaluation tooling and can wait.

## Questions for you before implementing

- Should step 1 (promotion gate) go first, or should the data model (steps 2 and 4) come first?
- Is a schema migration (version 3) acceptable for existing installs, given that the spec requires keeping existing knowledge?
- Which agents should be used for the Lab cases in the gate? The current Lab runs one case at a time, so a gate would need a saved case set per agent.
