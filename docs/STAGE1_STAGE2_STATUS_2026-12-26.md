# Stage 1 and Stage 2 implementation status (2026-12-26)

Branch: `fix/audit-nbug-updates` (PR #114)
Base before this pass: `d17e52f733de5bbd7e29aee9509370a755f7849d`
Stage 1 commit: `ac46578bc35febd7538c91ba04e57a48ec616ae5`
Stage 2 commit: `b6951ee86` (see `git log -1 -- docs/STAGE1_STAGE2_STATUS_2026-12-26.md` for the exact status-record commit)
Build date: 2026-12-26
Plan: `Atlantis_Staged_Implementation_Plan_2026-12-25.md` (Stage 1 and Stage 2 only)

This record is not a release approval. It says what changed in source, what was checked on this cloud machine, and what still needs a real device, real hardware or CI. No signed build was made from these commits here.

## Stage 1 (commit ac46578bc)

| Item | Status | Source summary |
| --- | --- | --- |
| S1-01 failing CI tests | source-complete | Fixed shared state in approval tests and ledger handling: a plain unverified execute result returns its real result and records `unverified`; claimed, unknown and failed outcomes still hold. All 9 formerly failing suites pass together. |
| S1-02 tool gates | source-complete | Action-aware outside-text classification; structured per-run authorization with task id, origin, classes, roots, exclusions, expiry and revocation; approved commands and run records work after a benign read; hostile page cannot trigger a send. New 16-test integration suite covers every sequence in the plan. |
| S1-03 backup correctness | source-complete (Kotlin uncompiled) | `atlas-writable-roots` excluded from backup; automatic backup checks `validate() === true`; last backup and last verified restore test are tracked apart; persistent actionable error; round-trip backup/restore tests; backup store split to remove an import cycle. `AtlasBackupDestinationModule.kt` changed but not compiled here. |
| S1-04 security inventory | source-complete | SBOM, license inventory and audit files regenerated; triage doc updated; security gate exits 0. |
| S1-05 model bugs | partial-source (device blocked) | Model health records, per-device compatibility outcomes, checkpoints before inference, unfinished-turn notice, Gemma channel parser with chunk-split tests, 7-day configurable draft retention. Qwen crash root cause is **not** resolved and Qwen is not marked unsupported. Gemma parsing is checked on fixtures only. |
| S1-06 native diagnostics | source-complete (native uncompiled) | Native task guard for model and microphone work, typed error codes, model/platform/memory/thermal fields when available, redacted private diagnostics export, per-device compatibility outcomes. |

## Stage 2 (commit b6951ee86)

| Item | Status | Source summary |
| --- | --- | --- |
| S2-01 Windows Agent Mode | source-complete (hardware blocked) | Fresh observation id required for every input; monitor layout, display position/size and live DPI checked before input; password fields and UAC/secure desktops refused with handoff; focus verified after change; every action returns an after-state readback; JSONL receipts with redacted request and screenshot metadata; `write_file` readback; acceptance rig validator requires proof and redaction. Desktop Node tests pass. |
| S2-02 Android Agent Mode | source-complete (device/native blocked) | Android agent job module with environment probe, progress, checkpoints, Stop/Resume, review gate after interruption, foreground-notice plan, honest notices for airplane, notifications off, Doze/Battery Saver, screen off, heat, low power; screen with one/two column layout, 48dp controls and TalkBack labels; limits and user-confirmed handoff copy. `AtlasDeviceModule.kt` `agentEnvironment` method added but not compiled. |
| S2-03 clean chat | source-complete (UI not viewed) | Completed tool work folds into one 48dp "Work details · N steps" line; Work Center shows tool steps; normal chat keeps the single live indicator and hides the speed-test prompt; persistent dismissals keyed by issue fingerprint (errors and data-loss warnings are never hidden); draft key changes on chat switch, scroll does not snap while reading older content; Settings > Advanced > Show AI usage details switch added, default off; consumer labels changed from Assistant to Shelly. |
| S2-04 Shelly and Jake | source-complete (visual review blocked) | Character Director maps real events (read, write, coding, waiting, completed, failed) to Shelly states with explicit priority, 250 ms debounce and reduced-motion bypass; wired to the chat header. New original adult Jake art (256 thumbnail and 1024 portrait, RGBA, transparent corners); `jock-boyfriend` agent now shows it and is named Jake; provenance in `docs/JAKE_ART_PROVENANCE.md`. |
| S2-05 hubs | source-complete (UI not viewed) | New hubs: Learning & Memory, Knowledge & Library, Files & Folders, Documents & Data, Connections & Automation (Free/no key, key/account, OAuth, Local), Learn (Study planner, exam prep, tutor, languages & travel). Models Backup tab is Failover & API keys with inline controls. Game Sheets is hidden from primary menus and can be shown from Hidden tools. Old routes stay registered for saved deep links. |
| S2-06 mini apps | source-complete (device/visual blocked) | Standalone Sync Conflict Resolution mini app with side-by-side versions, diff, device labels when recorded, keep local/remote, merge only when valid, defer, restore, dismiss, confirmed bulk actions, receipts, clock-skew note. Code Sandbox adds language selector with verified-runtime-only Python/TypeScript, Run/Stop/Clear, input, paste/import, saved snippets, test suites and Windows-only Docker/SSH notes. Widget Studio unifies generated/simple widgets with saved canvas layouts preview/edit. Travel Phrases has situation categories, language switch, phrase of the day, opt-in validated cached AI phrases and clear-by-language. |

## Checks observed on this machine (2026-12-26)

- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` — exit 0.
- `npx eslint` on all changed TS/TSX/JS/CJS files — 0 errors, 12 pre-existing-style warnings.
- `npm run depcruise` — exit 0, no violations (2,947 modules).
- `node scripts/build-settings-index.cjs --check` — exit 0.
- Stage 1 original 9 failing suites — 9 suites, 42 tests passed together.
- Stage 1 focused runs — 28 tool/execution suites (161 tests), 15 backup/model suites (142 tests), 18 generation/LLM suites (476 tests), security gate exit 0.
- Stage 2 new suites — 30 suites, 147 tests passed (includes the 29 new suites from the workers plus the new usage-details test).
- Related regressions — 68 chat/Work Center suites (325 tests), 57 widget/sandbox/sync/hub/phrase suites (298 tests), 22 Agent Mode/Windows/phone suites (122 tests), plus 13 final suites (73 tests) covering hubs wiring, search, settings and the new route guards.
- Desktop Node tests — `extras-test`, `screen-safety-test`, `screen-hardening-test`, `screen-geometry-provenance-test`, `host-grants-test` all exit 0.

## Not verified and still blocked

- No physical Windows 11 PC: real UIA/OCR, two mixed-DPI monitors, UAC prompt, password fields, focus/launch, Windows capture and the full 40-step acceptance receipt were not run.
- No physical Android device and no Android SDK/JDK: Kotlin was not compiled; APK was not built here. Real foreground-service behaviour, notification permission, Doze, force-stop, reboot, screen off, airplane mode, folding and input interruption were not tested.
- No physical device: model load/generation, Qwen crash reproduction/fix, real Gemma template, draft survival after process death, backup and restore, two-device sync with clock skew, real Python/TypeScript sandbox runtimes and native pickers were not tested.
- UI, visual contrast, themes, TalkBack and keyboard checks were not viewed on a device, emulator or browser. The Stage 2 visual review items remain open.
- Full Jest suite (2,000+ suites) was not run locally. CI Core Audit and platform build workflows are authoritative. No signed release artifact or checksum was produced from these commits.
