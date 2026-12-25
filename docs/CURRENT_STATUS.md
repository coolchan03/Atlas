# Atlantis current audit status (2026-12-25)

Date: 2026-12-25
Current code commit: `054b834d4ce35b87c6a31588eb09d33da8ed0bc8` (audit source is `6daf9f73ab0128b37383c7aa2cc127dda03ca8d3`; later commits update the ledger, fix test lint and update one stale model profile test; branch `fix/audit-nbug-updates`, PR #114)
Previous PR #114 head: `4afccaac3e0233e1f93935a7c4a1b7ec5b6a1e02` (NBUG-01 to NBUG-19 pass)
Audit source: `Atlantis_COMPLETE_POST_UPDATE_CODE_AUDIT_AND_REMAINING_FIXES_2026-12-24.md` (Part 1, F01 to F28). The appendix is historical NBUG material already covered in the previous pass.
Earlier release baseline: `a184945103045f0d0b46fc434e5eab39fe58a336` (`0.0.605`). Existing `0.0.605` artifacts predate both audit passes.

## How to read this ledger

- `fixed-in-source` means code and focused tests are in the named commit. It does not mean CI passed, a signed release exists, or a physical device has the change.
- `partial-source` means only part of the finding is implemented in source. `blocked` means the finding needs hardware, external providers, licensed assets, signed builds or a person's visual review that was not available here.
- The previous pass (NBUG-01 to NBUG-19) remains in `4afccaac`. Its device blockers still hold. The Core Audit run `51709490798` failed at `4afccaac` on the `TypeScript and Jest` check because `Statistics` was missing from the Tools library (`everyToolReachable`). That source cause is fixed in `6daf9f73a`.
- Core Audit run `51726242926` (manual dispatch on `df8e2c435`) passed version check, type check, full ESLint, dependency boundaries and settings index, but failed the full Jest step on one stale test: `__tests__/unit/services/modelProfile.test.ts` still expected remote models never to be capped. That test is updated to the F13 rule in `054b834d4`. A local full Jest run on `6daf9f73a` found the same single failure: 2105 suites passed, 1 failed. After the test update, the focused model profile and tool budget suites pass (18 tests). CI results for `054b834d4` are reported after this push.
- No physical Android phone or tablet, physical Windows PC, mixed-DPI hardware, signed OCR package, real Aera/Taxora server, licensed song catalog, real external provider or signed release was available. No row below is device-verified.

## Post-update audit findings (F01 to F28)

| ID | Finding | Status | Source evidence and focused tests | Still needed |
| --- | --- | --- | --- | --- |
| F01 | CI failure: Statistics missing from Tools library | fixed-in-source | `Statistics` added to `APP_UTILITIES` in `src/toolsLibrary/appUtilities.tsx`; search/settings index regenerated (`src/search/settingsIndex.generated.ts`); `everyToolReachable.test.ts` passes. CI type check, ESLint, depcruise and settings index pass on `df8e2c435`. | Full Jest CI result on `054b834d4`. |
| F02 | OCR cached package trusted from marker alone | fixed-in-source (cache side) | `desktop/lib/ocrProvisioning.cjs` verifies marker schema, package id, version, pinned SHA-256, byte count, binary presence, size and binary hash; corrupt caches are cleared; `readiness` fails closed unless a verified `probeCached` loader passes a smoke test. `desktop/test/ocr-test.cjs` covers valid, missing binary, bad marker, bad version/hash, loader failure and no-loader cases. | No signed local OCR package or loader is bundled; native Windows OCR remains first choice. Real Windows cache/offline run blocked. |
| F03 | Windows computer-use hardware gate | blocked | Not changed beyond existing observation/coordinate guards. | Real Windows 2-monitor mixed-DPI UIA/OCR/click/keyboard/drag run. |
| F04 | Protected Aera/Taxora MCP policy | partial-source | `desktop/lib/connectedProjects.cjs` keeps read/propose-only MCP allow list, hides fuzzy grants, expands file/shell path checks (nested keys, python/ssh/archive tools) and fails closed without an explicit binding. `connected-projects-test.cjs` passes. | Real Aera/Taxora MCP servers and client fixtures were not available. |
| F05 | MCP bound by fuzzy name instead of explicit workspace | fixed-in-source | Immutable `mcp.bindingId` created at registration; `workspaceForMcp` requires valid `workspaceId`/`bindingId` and matches binding id, server id, command, args and endpoint; protected-looking descriptors without binding fail with `WORKSPACE_BINDING_REQUIRED`/`WORKSPACE_BINDING_INVALID`. Tests added for ambiguous names and descriptor mismatches. | Real connector handshake and user approval flow on Windows. |
| F06 | Statistics output stale after input/option change | fixed-in-source | `statisticsInputSignature.ts` hashes data, target, predictors, options, folds, holdout and split mode; `StatisticsScreen.tsx` hides old results, disables exports, shows a rerun card and passes the signature at run time. Rendered test covers holdout order, holdout percent and data changes. | Device/keyboard layout check. |
| F07 | Train/test leakage in mean imputation and holdout | fixed-in-source | `fit.ts` excludes missing targets before splits, computes training-only means for holdout and CV, and adds fixed-seed random holdout/CV mode (`holdoutMode`, `seed`, default tail/42). Unit tests prove held-out extreme values cannot change training means and random order is deterministic. | Numeric cross-check against an external R/Python fixture is not automated. |
| F08 | Export/save platform behaviour and file naming | partial-source | `safeFileName` keeps non-English letters and strips Windows-forbidden characters; existing Android picker, Windows native save and browser download paths remain. Unit export tests pass. | Native picker save/cancel/reopen on real Android, Windows and web devices. |
| F09 | Screen frame capture could use the wrong monitor | fixed-in-source (source/UI) | `desktop/lib/extras.cjs` adds `screen:displays` metadata (label, DIP bounds, physical rect, origin, DPI); `screenFrame` requires an explicit `displayId` when more than one display exists, rejects disconnected IDs, refuses wrong-monitor source fallback and returns display metadata. `desktopFrames.ts` keeps the chosen display id, `DesktopLivePanel.tsx` adds a display picker, preview uses the chosen id. Desktop and Jest tests pass. | Real two-monitor mixed-DPI capture in the Windows app. |
| F10 | Real Windows screen/OCR hardware behaviour | blocked | Existing guards covered by synthetic tests only. | Physical Windows hardware receipts. |
| F11 | CSV parser too permissive | fixed-in-source | `parse.ts` uses a strict numeric grammar (rejects hex, binary, currency, extra text), RFC-style quote errors with line and data row numbers, BOM handling, embedded newlines, and bounds on characters, rows and columns. Parse tests cover each case. | None for source; large-table device memory not measured. |
| F12 | Models hub consolidation | open | Not consolidated in this pass. Existing model manager and settings model hub remain. | Product/UI consolidation with navigation tests. |
| F13 | Small remote models kept the full tool catalog | fixed-in-source | `modelProfile.ts` uses override, metadata, measured profile, name and size for remote models; unknown remote models still return source `remote` with a warning. `modelToolBudget` caps tiny/small models on local and remote backends; `useChatGenerationActions` passes available metadata for remote models. Unit tests updated and passing. | Real remote model + large MCP catalog run. |
| F14 | Skills runtime claimed programs merely because a shell exists | partial-source | `defaultSkillRuntime` now returns only host-verified programs (`atlasHost.availablePrograms`) and never assumes node, git, curl, python or similar from the presence of a shell; unit test covers a shell-without-programs host and a verified list. Missing-dependency labels remain. | Real installed-executable/MCP probing and a visible last-successful-test receipt are still open. |
| F15 | Real two-device sync conflict flow | blocked | No new sync code. | Two physical devices with conflicting edits/deletes and receipts. |
| F16 | Resume Roast lacked direct attachment and draft restore | fixed-in-source | `ResumeRoastIntake.tsx` adds a direct PDF/DOCX/text picker that stores the file in Resume tools and selects it without leaving setup; `resumeRoastDraft.ts` saves and restores the intake draft in AsyncStorage. Unit and rendered tests cover attach, remount restore and malformed stored data. | Real device picker, OCR of scanned files and visual check. |
| F17 | Labor-market claims without dated sources | partial-source | `resumeRoast.ts` now labels an unsourced market as unknown and forbids citing figures, recruiter response rates, hiring freezes or holiday claims; judge rules keep the same limit. Unit and rendered tests updated. | Opt-in live official/employer vacancy lookup with timestamped citations and location/seniority/industry fields was not added. |
| F18 | Now Playing song recognition not implemented | blocked (honest flag) | `songRecognition.ts` still reports not implemented with blockers; no fake microphone action. | Licensed offline fingerprint catalog, matcher, permission lifecycle and device measurements. |
| F19 | Current status ledger outdated | complete (this file) | This ledger records the new code commit SHA, date, prior CI failure, new fixes, checks, blockers and device limits. | Final CI run result on `054b834d4`, release provenance and device receipts must be added after they exist. |
| F20 | No signed release built from audit head | blocked | No new Windows, Android or web artifact was built in this environment. Existing artifacts are older. | Build signed Windows/Android/web artifacts from the same HEAD with manifests and checksums. |
| F21 | 155+ screen visual validation | blocked | `scripts/audit-screen-navigation.cjs --json` exits 0 with 151 routes; static only, no device-verified route. | Per-screen physical/desktop visual, scroll, keyboard, Back and accessibility receipts. |
| F22 | Feature capability fallback permissive for undeclared screens | open | Existing `featureSupport.ts` fallback was not replaced with a full per-operation registry in this pass. | Explicit capability registry and filters across navigation, Tools, Search, Settings and tool schema, with platform tests. |
| F23 | Music Studio, Formula and Statistics cross-links | partial-source | `StatisticsScreen` passes the pasted table to Formula via typed route params and `FormulaScreen` receives it; `FormulaScreen` can open Statistics with its sample; Music Studio links to Statistics and Formula helper. Rendered test checks the Statistics-to-Formula handoff. | Chart-to-artifact/agent handoff and a common Mini App taxonomy remain open. |
| F24 | High-risk action outcome verification and crash recovery | partial-source | Existing long-run tool receipts and approval/re-authorization guards remain. No new crash/restart transaction work in this pass. | Kill/restart mid-transaction test on real Windows and post-state verification receipts. |
| F25 | Dependency/security audit refresh and SBOM | open | No fresh `npm audit`, SBOM or license inventory was run in this pass. | Dependency audit report, remediation/proof, release gate and skill-pack license review. |
| F26 | Jest teardown/open-handle warnings in CI logs | open | Not investigated in this pass; no global suppression added. | Reproduce with `--detectOpenHandles` on failing suites and remove dangling async work. |
| F27 | Statistics interpretation could imply causation or overfit | partial-source | `interpret.ts` reports per-unit effects, units caveat, observational association wording, p-value versus effect size, collinearity, small-n warning, holdout/CV mode and avoids "raise R²" advice; `StatisticsResults.tsx` shows CV mode/seed. Tests cover the caveats and existing closed-form OLS/HC3 checks. | Automated comparison against external R/Python reference fixtures remains open. |
| F28 | Platform flow and touch target visual polish | blocked | Some source guards exist (48dp targets in new UI, theme tokens). No screenshot diff or physical visual inspection was done. | Screenshot regression suite and physical QA checklist receipts. |

## Roundtable debate customization (user request)

- Rounds: the debate setup keeps the stepper and adds a typed number field (`roundtable-rounds-input`). Debates accept 1 to 10 rounds (default 3); each extra round adds one Pro and one Con rebuttal, then closing statements and the judge's verdict. The engine test checks the 5-round plan has 13 steps and clamps 99 to 10 rounds (23 steps).
- Required points: a new setup editor (`RequiredPointsEditor.tsx`) lets the person choose Pro or Con, write a point (up to 400 characters, up to 10 points) and remove it. `newSession` validates and stores `requiredPoints` on the session, so it persists with saved sessions.
- How "word for word or very similar" is checked (`requiredPoints.ts`): case, punctuation, curly quotes and common contractions are normalized. Exact token sequences always pass. Points of four words or fewer need the exact sequence. Longer points pass with token similarity of at least 0.75, or when the reply keeps at least 85% of the required content words, shares a run of at least three words in order, and keeps negation the same. A reply that adds or removes a negation is rejected.
- Engine behaviour (`engine.ts`): unused points for a side are added to that side's prompt as quoted required text. After a reply, missing points trigger a correction prompt and up to two retries. Still-missing points are recorded on the turn (`requiredMissed`) and shown honestly; they are not hidden. The judge receives an authoritative engine check (`SAID` / `NOT SAID`) and is told not to claim a missing point was said.
- Debate rules (`formats.ts`): formal yes/no motion, Pro has the burden of proof, direct clash, honest evidence, no invented facts, no new arguments in closing, no personal attacks, and required points must be said. Closing instructions repeat "do not add new arguments".
- Run view (`RoundtableScreen.tsx`): shows a required-point checklist with Said / Not said / Not yet and a per-turn note when a required point was still missing after retries.
- Tests: unit tests cover matching, normalization, negation, short points, cleaning, status/prompts, engine retry, honest failure, judge check, round limits and debate rules. Rendered tests cover typing 5 rounds, adding Pro/Con points, running a 1-round burrito debate, status labels, retry prompt and saved session points. Existing roundtable debate, writer/editor, game, follow-scroll and resume-roast tests still pass.

## Checks observed on the audit work (code `6daf9f73a`; later commits are ledger, lint and test-only)

- `npx tsc --noEmit -p .` — exit 0.
- ESLint on changed TypeScript files (including `StatisticsResults.tsx`) — exit 0 (0 errors, `--quiet`).
- `node scripts/build-settings-index.cjs --check` — exit 0 after regenerating the index.
- `node scripts/audit-screen-navigation.cjs --json` — exit 0, 151 routes reported; static only.
- Focused Jest suites: 26 suites, 151 tests passed (roundtable, statistics, model tool budget, skill capabilities, study export, desktop frames, `everyToolReachable`, Formula, Music Studio, skills status, live camera).
- Full local Jest run (`--ci --maxWorkers=3 --coverage=false --silent`): 2105 suites passed, 1 failed (`modelProfile.test.ts` stale remote-cap expectation), 15290 tests passed, 1 failed. After updating that test, `modelProfile.test.ts` and `modelToolBudget.test.ts` pass (18 tests); ESLint and `tsc --noEmit` pass.
- CI Core Audit run `51726242926` on `df8e2c435`: version check, `tsc --noEmit`, full `eslint . --quiet`, `npm run depcruise` and settings index check passed; full Jest failed only on the stale `modelProfile.test.ts` test, fixed in `054b834d4`.
- Desktop Node tests: `node desktop/test/ocr-test.cjs`, `node desktop/test/extras-test.cjs`, `node desktop/test/connected-projects-test.cjs` — exit 0.
- `npm run depcruise` — exit 0, no dependency violations.
- `git diff --check` — exit 0.

These are local and CI synthetic checks. They do not prove an installed build, a real OCR package, real multi-monitor capture, real MCP providers, real device exports or a visual layout review. Release builds were not run in this environment.

## Device and release evidence

| Platform | Audit changes verified | Note |
| --- | --- | --- |
| Android | No | Existing `0.0.605` APK predates these changes. No physical device run. |
| Windows | No | Existing `0.0.605` preview predates these changes. No real Windows PC, mixed-DPI, OCR or managed Agent Mode receipt. |
| Web / PWA | No | Existing web artifact predates these changes. No browser confirmation of the new screens or cross-links. |
| External providers | No | No live Aera, Taxora, MCP provider or OAuth login was tested. |

## Open blockers

1. CI for `6daf9f73a` is not confirmed yet; PR #114 was still open when this ledger was written.
2. No signed Windows, Android or web candidate was built from `6daf9f73a`; no installed device evidence exists.
3. Real hardware checks remain blocked: multi-monitor mixed-DPI capture/click, OCR package provisioning, managed Windows Agent Mode, device file pickers, touch targets/visual QA and two-device sync conflicts.
4. Real service checks remain blocked: Aera/Taxora MCP handshakes, installed skill program/MCP probing and integration logins.
5. Optional live labor-market lookup, licensed offline song recognition, Models hub consolidation, the full per-operation capability registry and external R/Python statistics fixtures remain open.
6. Fresh dependency/security auditing (`npm audit`, SBOM, licenses) and Jest open-handle cleanup were not done in this pass.
