# Stage 3 implementation status (2026-12-26)

Branch: `fix/audit-nbug-updates` (PR #114)
Base before this pass: `bbb5e91c13fcd6dc3ec4bb016c0a78e0d91a0348`
Build date: 2026-12-26
Plan: `Atlantis_Staged_Implementation_Plan_2026-12-25.md` (Stage 3 items S3-01 to S3-03)

This record is not a release approval. It says what changed in source, what was checked on this cloud machine, and what still needs a real device, real hardware or CI. No signed build was made from these commits here.

## Stage 3 items

| Item | Status | Source summary |
| --- | --- | --- |
| S3-01 visual-novel learning mode | source-complete (UI not viewed) | Learn hub has a Story tab with the offline visual novel: 3 original lessons, adult guides (Jake, Maya, Professor Owl, Shelly), branching choices, explanations for wrong answers, review scheduling through the existing learning progress store, stop and resume after a crash, and romance off by default. New original adult Maya and Professor Owl art (256 thumbnail and 1024 hero, RGBA, transparent corners) generated for this pass and trimmed to transparency. Jake and Shelly reuse their existing art. Store `atlas-visual-novel-v1`. New 3 suites, 25 tests. Doc: `docs/VISUAL_NOVEL_LEARNING.md`. |
| S3-02 Market Research starter project | source-complete (UI not viewed) | Built-in `market-research-starter` project on the `research` kind, created at startup if missing. Project detail shows a start card with quick links to Hypothesis Lab, Statistics, Documents & Data, Code Sandbox, Presentations, Artifacts and Knowledge & Library. Hide, restore and archive work through `atlas-market-research-starter`. New 3 suites, 15 tests. Doc: `docs/MARKET_RESEARCH_PROJECT.md`. |
| S3-02 Hypothesis Lab | source-complete (Windows helper on Node stubs only) | Protocol templates (trading, macro, valuation), required fields, lock and versioned revisions. CSV import with SHA-256 file hash; XLSX is refused with a clear CSV-only message. Models: naive, moving average, OLS, ridge and logistic. Time-ordered split, walk-forward evaluation, leakage checks, metrics, paper-only backtest, reproducibility manifest and report. Append-only paper ledger. Windows Task Scheduler helper `desktop/lib/paperTest.cjs` with Node test. New 7 suites, 51 tests plus `desktop/test/paper-test.cjs` exit 0. Doc: `docs/HYPOTHESIS_LAB.md`. |
| S3-03 Agent-Reach bridge | source-complete (Windows host not verified) | Fixed-argv allow-list bridge in `desktop/lib/agentReach.cjs`, no shell, output redaction, status parsing, channel states, honest ready and login-needed labels, and a 48dp `AgentReachCard` in the tools area. New 5 suites, 46 tests plus `desktop/test/agent-reach-test.cjs` exit 0. Doc: `docs/AGENT_REACH_AND_TOKEN_OPTIMIZATION.md`. |
| S3-03 token optimization | source-complete | Protected-text guards (code, quoted text, paths, structured data and similar), plus a fixed fixture benchmark for compression fidelity. The benchmark measures fidelity of compressed context, not model answer quality. New guard and benchmark tests pass. Doc: `docs/AGENT_REACH_AND_TOKEN_OPTIMIZATION.md`. |
| S3-03 model comparison | source-complete (real model runs not verified) | `ModelCompareScreen` compares 5 fixed fixtures and up to 3 custom prompts. Sequential load and unload keeps the chosen model, shared memory check and error classifier produce metrics and a verdict, and reports stay in plain AsyncStorage `atlas-model-compare-reports-v1` (excluded from backup with a stated reason). New 4 suites, 34 tests. Doc: `docs/MODEL_COMPARE.md`. |
| S3-03 exam materials | source-complete (UI not viewed) | Learn hub has a Materials tab with 9 curated sources and honest license labels (Khan is free, not openly licensed), URL allow-list checks, saved sources in `atlas-exam-materials-saved-v1`, project and indexed document context, and an optional suggestion action using the study model caller. New 4 suites, 35 tests. Doc: `docs/EXAM_MATERIALS.md`. |

## Wiring and Stage 2 CI fixes

- Routes `VisualNovel`, `HypothesisLab`, `ModelCompare`, `ExamMaterials` and `MarketResearchStarter` are in navigation types, extra screens, screen manifest, tools library, search destinations and Settings search. Settings index regenerated with `node scripts/build-settings-index.cjs`.
- Backup: `atlas-visual-novel-v1`, `atlas-hypothesis-lab-v1` and `atlas-exam-materials-saved-v1` are backed up and registered in the store registry; `atlas-model-compare-reports-v1` and `atlas-market-research-starter` have explicit not-backed-up reasons.
- Stage 2 CI fixes made before this push: `Hooks` is a primary Settings row again (Tools & Permissions); the phone More test expects the new `Documents & data` hub label; the project export picker test freezes the clock instead of only mocking `Date.now`; widget conversion colours moved to `src/design/widgetDefaults.ts` so no fixed colours remain outside the design layer; role action steps call `requirePerCallApproval` so every changing tool still asks the person even when the task text says "save"; search destinations no longer list a duplicate `Sync conflicts` entry.

## Checks observed on this machine (2026-12-26)

- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` — exit 0.
- `npx eslint` on all changed and new TS/TSX/JS/CJS files — 0 errors, 18 warnings (4 are desktop CJS files ignored by config, the rest are existing-style style warnings).
- `npm run depcruise` — exit 0, no violations (3,012 modules).
- `node scripts/build-settings-index.cjs --check` — exit 0.
- Stage 3 and related tests (new suites, wiring, search, backup, settings, phone, roles, widgets and the 6 formerly failing CI suites) — 43 suites, 315 tests passed.
- Desktop Node tests — `paper-test`, `agent-reach-test`, `extras-test`, `host-grants-test` all exit 0.
- Art check: both generated thumbnails (`maya.png`, `prof-owl.png`) were viewed in this workspace; corner pixels have alpha 0. The hero images were cropped from the same sources.

## Not verified and still blocked

- No physical Android device and no Android SDK/JDK: Kotlin was not compiled; no APK was built here. All new UI was not viewed on a device, emulator or browser. Visual contrast, touch targets, TalkBack and keyboard checks remain open.
- No physical Windows machine: real Agent-Reach status and login flow, Task Scheduler paper-ledger registration and the desktop helper against the registry were not run. `paper-test.cjs` passed with Node stubs only.
- No real model runs for Model Compare, Hypothesis Lab forecasts or Exam Materials suggestions. The token benchmark checks compression fidelity only, not answer quality.
- XLSX import is refused by design; only CSV import is implemented.
- Full Jest suite (2,000+ suites) was not run locally. CI Core Audit and platform build workflows are authoritative. No signed release artifact or checksum was produced from these commits.
