# Learning architecture audit

Audit of the existing learning system against `docs/design/AUTONOMOUS_LEARNING_ARCHITECTURE.md`. Updated during the December 2026 modernization work. Previous full learning validation: 58 suites / 383 tests; the current subject-scope batch adds six focused suites and a schema migration regression.

## What exists

| Spec component | Where it lives | State |
| --- | --- | --- |
| Learner, Judge, Manager | `src/learning/engine.ts` (question bank, study, judge rulings, appeals, manager review every M judge turns) | Implemented. Judge can reject and the Learner may appeal once. Manager trims lessons. |
| Lessons as the frame | `src/stores/agentStore.ts` (`agentPromptWithLessons`), `src/learning/lessonsFile.ts` (mirrored to a Markdown file) | Implemented. Single text blob per agent, appended to the system prompt. |
| Lesson caps | `src/learning/experts.ts` (`GENERAL_CHARS`, `EXPERT_CHARS`) and `src/stores/agentStore.ts` (`agentPromptWithLessons`) | General/expert lessons are capped at 600/1,400 chars; agent lessons are capped at 1,400 chars using their newest tail. |
| Evidence gate | `src/learning/evidenceGate.ts`, `claimText.ts`, `judgeDimensions.ts` | Implemented. A Judge PASS alone is not enough to admit a claim. |
| Claim and evidence store | `src/learning/knowledgeDb.ts` (claims, evidence, history, reports, sources, contradictions, procedures, experience, mastery, exams, playbook) | Implemented. Schema version 4. Claims have statuses `candidate, verified, disputed, superseded, rejected`. Contradictions and history are tracked. |
| Retrieval | `src/services/rag`, `src/learning/workingContext.ts`, `knowledgeCards.ts`, `playbook.ts` | Bounded, relevance-ranked working context exists. Playbook lessons are scored from outcomes; hot cards are provenance-preserving views. No verified-fact fast summary with claim-version dependency or fast-then-slow expansion exists. |
| Held-out evaluation | `src/learning/exams.ts` (exam items kept apart from study questions and claims) | Implemented. Separation is stated in the code. |
| Retrieval benefit and harm | `src/learning/exams.ts` (lines ~35-80, ~415-432): per-answer credit, `unsupportedCorrect`, "memory helped" delta | Implemented. Measures whether right answers cite what they were given. |
| Baseline comparison | `src/learning/exams.ts` (`BENCHMARK_VERSION`), `src/learning/agentLab.ts`, `useAgentLabRunner.ts` | Partly implemented. Lab runs a single question against a prompt and records prompt, model, and settings. No automatic variant comparison (A to G). |
| Checkpoints | `src/learning/historyCheckpointStorage.ts`; `src/learning/engine.ts` | Partly implemented. History review has resumable checkpoints; learning loop records an interruption checkpoint and resumes, but no per-task lifecycle/attempt ledger exists. |

## What is missing or differs from the spec

1. **Verified-fact consolidation.** No concise fact summary is generated from a verified claim with a fidelity check; the existing playbook is procedural and the knowledge cards are views, not distilled summaries.
2. **Claim dependencies.** Existing lessons/playbook entries do not link to claim versions, so superseding a fact cannot flag derived strategies or summaries.
3. **Promotion gate.** A new lesson set is not compared against a saved multi-case baseline before replacing the old one. Session mode asks the user what to keep, and playbook outcomes are measured, but neither is the spec's variant gate.
4. **Agent lesson budget.** Implemented: `agentPromptWithLessons` keeps the newest tail within `AGENT_LESSONS_CHARS` (1,400 characters). Retain regression coverage for this bound.
5. **Manager priority score.** Manager review uses measured state and prioritizes conflicts/repeated failures by prompt and cycle rules, but does not calculate the spec's weighted priority score.
6. **Task lifecycle ledger.** The running loop has stop/resume checkpoints and bank item try counts, but not the full durable task-state/attempt history described by the spec.
7. **Atomic cross-store writes.** Claim/evidence writes and schema upgrades use SQL transactions. Atomicity across agent lessons, SQLite, and the Markdown mirror is not guaranteed or tested.
8. **Variant evaluation.** The three-mode held-out exam and memory-help measurement are implemented. Automated A–G architecture comparisons are not.
9. **Untrusted content.** Manager and Judge report-derived prompt fields are now filtered, escaped, and bounded with explicit untrusted-data framing. Learner question-bank inputs and every research/retrieval path still need an end-to-end audit; prompt framing is defense in depth, not a substitute for validated output and task-scope checks.
10. **Project isolation.** Learning answers, claim comparisons, spaced recall, progress metrics, experiences, procedures and scored playbook lessons now scope by subject. Legacy unarchived claims are intentionally excluded from project reads because their owner is unknowable. Legacy procedural rows migrate to the General subject, preserving their prior global behavior without assigning them to projects. Project bundle exports include only procedural memories belonging to its subjects.

The scope is applied through spaced-recall answer keys, conflict scheduling and cleanup, progress/manager metrics, exam claim counts, lesson selection/scoring/curation and project-bundle import/export. Regression tests cover same-topic subjects and a v3 migration that keeps existing experience, procedure and playbook rows intact.

## What already matches the spec and should be kept

- The evidence gate, claim statuses, and claim history. These are the substrate for dual memory.
- The held-out exam separation and the memory-benefit metric. These are the spec's most important measurements, already built.
- The Judge's rule that a PASS is an opinion, not proof.
- The lessons file, which is a readable, backed-up copy of the frame.
- The passing test baseline, including current 56-suite / 370-test learning run.
- The implementation is local-first and explicitly does not fine-tune model weights.
- Existing memory benefit is stronger than the initial audit stated: `ExamStore` keeps exam questions separate from study data, compares baseline/source/memory for the same question set, checks support attribution, records regressions and rejects incomparable runs. It measures the three available modes, not arbitrary architecture variants.

## Efficient implementation order

1. **Agent lesson cap is implemented.** Keep newest lessons within the existing 1,400-character budget and retain boundary tests.
2. **Continue auditing untrusted-content boundaries and task state.** Manager/Judge report prompts have a bounded escaped-data boundary; cover learner question-bank fields and all other model-generated or retrieved data using existing source safety and checkpoint/store mechanisms rather than adding an overlapping task engine.
3. **Add consolidation only with a reviewable use case.** Start as a proposed summary linked to a verified claim/version; deterministic checks and an independent Judge check; never auto-promote on the same model's opinion. Keep it out of ordinary retrieval until accepted.
4. **Measure before promotion.** Reuse held-out exams; compare the same saved questions, model, and scoring version; require enough cases and provenance-backed gain. If no case set exists, report “not enough evidence” and preserve current lessons.
5. **Avoid unnecessary memory tables.** Schema version 4 adds ownership columns to existing procedural stores because same-topic cross-project retrieval was a confirmed leak. No separate fast-summary table is justified until a concrete fidelity-checked retrieval path is designed and evaluated.
6. **Only then implement priority scoring and variant harness**, where benchmarks show they add value over current rule-based ordering and three-mode exam.

The current branch's project-scope correction has automated regression coverage. No verified-fact summary layer or automatic lesson-promotion feature has been added; those remain design/implementation gaps, not silently marked complete.
