# Next version: open items and notes

Last checked in code: 22 December 2026 for the list below. Audit work on 23 December 2026 is in the section at the top and in `docs/AUDIT_IMPLEMENTATION_2026-12-23.md`. This file lists what is still open and what is already built. It does not claim a device, Windows or browser test. See `docs/KNOWN_ISSUES.md`, `docs/CHANGELOG.md` and `docs/RELEASE_AUDIT_2026-12-22.md`.

## Final candidate pass, 24 December 2026 (code commit `7f95de3db76e3790a71196e27358ba180572b5d8`)

Status per L01-L35 is in `docs/FINAL_CANDIDATE_AUDIT_2026-12-24.md`; the G01-G65 and device-feedback sheets are in `docs/FINAL_CANDIDATE_ACCEPTANCE_2026-12-24.md`; preview run IDs are in `docs/FINAL_CANDIDATE_RELEASE_LEDGER_2026-12-24.md`.

- Built in code with focused tests: browser one-shot activation, tab id/epoch binding and cancel on switch, safe consent destination; Agent Mode deterministic preflight, automatic managed goal and plan for multi-step tasks, plain blockers and uncertain irreversible step reconciliation; coding tools require the effective Coder in list and runtime gate; bounded HTML parsing and response ceiling; one Models hub with task search; Work indicator on Home and Chat; Help runtime capability panel; ten new Shelly state pictures (with separate offline variant) and eighteen distinct built-in agent portraits.
- Decided: Pause keeps the partial reply and resumes; Stop cancels. Folder drilldown uses the existing nested folder code. Chat long-press/right-click menu and one-file Windows packaging remain open product decisions.
- Still open, partial or unverified: native WebView screenshot capture and vision image locator (fail closed); background/costly Start consent gate; runtime panel on every tool list, agent picker and onboarding; real device, Windows, provider, two-device, model, pixel-review and performance checks; lockfile advisories (21 total, 9 production, 2 high, bounded parser mitigation only). Some audit items remain partial as listed in the tracker. The v2 line saying distinct agent portraits are not implemented is superseded by this section. Do not add fake evidence files.

## Audit implementation, 23 December 2026 (wave 1 committed `95ff705e3`; wave 2 committed `933e9acf`, branch `freebuff/0e20c949530b4fcfbef92472`)

Status per item is in `docs/AUDIT_IMPLEMENTATION_2026-12-23.md`. Wave 1 and wave 2 code changes were synced to branch `freebuff/0e20c949530b4fcfbef92472` (docs commit `541e7b3a`, tree `efba7277`). Core Audit run `51439512392` and the web, Windows and Android preview builds at `a4a9986f` passed; preview releases `atlas-windows-0.0.601-173` and `atlas-630` and the live web bundle were published. Android, iOS and Windows installer builds still cannot run in this Linux workspace (no Java/Android SDK, Xcode, wine or real Windows PC); CI performs the Android and Windows builds. No phone, real Windows, real account or two-device test was run. The second audit pass adds F04 tool-policy/execution fixes, F02 browser tabs, F03 coordinate tap, F09 remote model routing, F10 Agent Mode budget, F11/F12 truthful copy and F19 one Agents gallery; see the v2 section in the tracker for open items. The second audit pass code was synced as `822ec5be`; Core Audit run `51462337722` and web run `51465317905`, Windows run `51465317752` (`atlas-windows-0.0.601-175`) and Android run `51465317736` (`atlas-632`) passed and published preview builds. No real device check or stable evidence file exists. A generated status ledger is still not built (F35).

Wave 2 (live development deep audit N01-N22) adds: zero dependency cycles and direct `@pdf-lib/standard-fonts` dependency; truthful Team deliverables and artifact diff/rollback controls; per-member model clamp; ledger reconciliation with idempotency and no auto-replay for external effects; Windows AppContainer/trusted grants and IPC adversarial tests; fail-closed encrypted output stash; browser tabs and visual fallback; scoped specialist research tools; truthful OCR unavailable state; honest job submission confirmation; lead qualification/provenance; channel limitations; release manifest gate in all publishers; per-device/model performance dashboard and measured trace store; expanded release smoke matrix; and web/PWA nearby smoke navigation repair.

Still pending before any stable release: real device performance traces for the dashboard, real Windows AppContainer/IPC run, real phone/account/two-device checks, Playwright web smoke pass in CI, new Core Audit run pass on `933e9acf`, and real `docs/release-evidence/<platform>.json` files. Do not add fake evidence.


Built in code and tested with focused suites:

- Durable execution: `src/execution/*` job ledger, restart recovery with completion receipts, Goal Mode budgets, per-platform background rules, durable large tool results, paged long documents, approval wait states. Teams, roles and coding now write jobs, steps and final status to the shared ledger (`A01` wired, `A02`, `A03`, `A04`, `A06`, `A07`, `A08`).
- Browser and web safety: element discovery with scroll and stable locators, cited page parts, verified outcomes, semantic action risk, authenticated bridge messages, handoff states and `browse_resume`, shared private-address and redirect-hop checks for `read_url` (`B03`-`B09`, `B11`, `D04`; B05 partial: no multi-tab or screenshot fallback).
- Windows native boundary: Job Object shell launcher and folder checks, single-use host grants that ignore renderer `approved: true`, structured screen tool errors, audit detail fields (`D01`, `D02`, `B09`, `D05`). Needs a real Windows check.
- Agents, roles and teams: one effective-agent resolver, per-agent model plan, searchable tool/skill pickers in the Agent editor, built-in agent fixes, Agent Lab workflows, reviewable agent memory, agent deletion choices, action roles with gated writes, parallel team workstreams, TeamDetail Review/Parallel switch and worker/reviewer controls, team journal checkpoints, shared native tool loop for members, canonical deliverable, scoped specialist research, and encrypted agent memory sync connected to nearby sync (`AG01`-`AG20`; AG14 sync transport connected).
- Skills, tools and research: instructions-only/blocked labels, skill dependency graph and smoke test, paged skill loading, explicit web research routing, nested tool schemas, research breadth/logs/citation checks, receipt OCR boundary, untrusted-content guard (`C01`-`C07`, `D03`; C02/C07 partial).
- Release and product modules added this round: `scripts/packaging-report.cjs` (`E09`), `scripts/lib/release-manifest.cjs` and `scripts/release-manifest.cjs` with `docs/CHANGELOG.md` (`H26`), `src/services/performance/*` (`H27`), `src/services/researchEvidence/citations.ts` (`H17`), `src/services/shared/*` (`H30`), `src/workspace/windowLayout.ts` (`H02`).
- Parallel workers added workcenter, projects/folders, documents, backup, settings, diagnostics, coding, accounting, leads, jobs, MCP, long-message, sync merge and design changes in the same branch, with focused tests; check the tracker for each file and test, and run those suites before release.

- Follow-up fixes in the same tree: shared permission and outcome adapters are called by chat, team, role and scheduled paths (`H24`, `H30`); ReplyControlPanel is mounted in the chat composer while a reply runs or is paused and in Work center (`E06`, viewed in the web preview); GuidedWorkflowsCard is mounted on Home (`H29`, viewed in the web preview); Windows window-layout helpers are wired into `src/windowsHost` (`H02`); TeamDetail can switch an existing team to Parallel (`AG03`, viewed in the web preview).

Still needs real hardware or input: `B01` Android app control, `B10` Windows computer use, `E03` device matrix, `E07` Windows local integrations, `E08` model/device compatibility, and device logs for the long-message, coder timeout and bank statement PDF crashes (`E01`, `E02`, `C08`).

## Open bugs and decisions

- Phone project screen (0.0.261 screenshot): check that the Add and New buttons do not overlap rows, the "Save chats as Markdown" label fits, the empty state clears the Delete Project button, and section spacing is even. Needs a phone check.
- Home screen two-column balance needs a large-screen screenshot. See `docs/KNOWN_ISSUES.md`.
- Pause the AI reply: decided and built in code — Pause keeps the partial reply and resumes; Stop cancels. Needs a real phone check (open issue row 9).
- More options on long-press and right-click on a chat: not built; open product decision.
- Sub-folders in projects and client folders in business projects: nested folder drilldown is built in code; needs a phone and desktop check.
- PIN pairing: Kotlin change so the native module accepts a PIN-derived key, then a two-phone test. Parked by request.
- Sync checks on two phones: incoming deletions go to Trash and the sync screen lists what moved, docmanifest shows what is arriving, both phones show the same last-sync time, and half-received files are cleared. All are in code and need two-phone checks.
- Long-message crash: cause not found. Needs a crash journal from the phone. Splitting one long message into several chats needs a decision.
- Coding timeout reported on 0.0.261: a small coding job stopped after 5 minutes with no progress. Needs the device log (`[GEN-SM]` lines) and a slow-model check.
- Bank statement first-use crash: not diagnosed. `statement_to_csv` is tested on text only, not on a real PDF or phone.
- Flaky recorder CI test seen once (`recorderFlashcards.rendered.test.tsx`); not reproduced.
- App-wide default tools (web search, read link, knowledge base, step splitting) are on for every chat. Whether to switch some off by default needs a decision.
- Empty and error state sweep and raw error text: still in progress in screens outside this round's changes; check `docs/RELEASE_AUDIT_2026-12-22.md` for what this release fixed.
- Choose the chat type when creating a chat (today it is a second button). There is no rendered test of the send itself in a coding chat yet.
- Offline feed home-screen widget (`AtlasFeedWidgetProvider.kt`, `src/widgets/feedWidget.ts`): needs a phone check.
- Android default assistant with a Circle to Search style screen read: not started (see `docs/FUTURE_NOTES.md`).
- Web: check the Recorder with a browser microphone; voice cloning stays hidden until a WebAssembly engine exists; check that Pages loads the new build after publish. Windows: real PowerShell command, voicebox and local SearXNG checks; the GPU probe row 24. Shell now runs through a Job Object launcher and native host grants in code (audit D01/D02), and both need a real Windows check. A one-file-only Windows release is a packaging decision.
- Open `docs/OPEN_ITEMS.md` items: per-chip QNN libraries, R8 shrinking trial, lint and type cleanup, emulator screen-flow tests in CI, Metro patch, older CPU builds of llama.rn.

## Built and verified in code (not device-tested)

- Theme decorations for all 28 palettes (`ac9d2181f`). Typography uses shared styles: only the `TYPOGRAPHY` / `FONT_SIZE` definitions in `src/constants/index.ts` use raw numbers.
- Screen vision: `screen_look` and `screen_wait` attach a screenshot to the tool result when the model supports vision, and both local and remote message builders include it. Attachments stay in the live loop and are not saved to the chat (`987baeddc`). Browser tools that need a WebView are hidden on the web build, and copy and quality checks match the build.
- Coding chats: `Conversation.kind`, project and Chats list buttons, composer sends as a coding task, badge and header indicator, Coder-only tool set, plan-first for big tasks, and Test in sandbox.
- Tools: `ask_person`, `clipboard_copy`, `share_text`, `read_spreadsheet`, `create_spreadsheet`, `edit_spreadsheet`, `add_calendar_event`, `edit_calendar_event`, `draft_message`, `work_in_steps`, `step_plan`. The approval gate, tool audit log and Approvals screen are in code.
- Resume tools: review, tailor to a posting, fill About me from a resume, apply changes and Save to Downloads.
- Book pipeline: 10 stages saved as project documents, pause and resume, `BookCard` on Schedule, overnight step support, and a Markdown export with a contents list.
- Windows: screen control with a vision screenshot; `run_shell` with four modes, folder limits, approval, denylist, streaming, stop and audit; Settings > Backup > Cloned voices (voicebox); local SearXNG setup; portable updater that compares the build number; Setup exe, portable exe and zip builds; side rail, command palette and keyboard shortcuts.
- Sync: docmanifest and receiving progress; tombstones saved to Trash; compact long chats by size; half-received files cleared; manifest summary.
- Crash journal in release builds and native exit reasons read at launch (`DeviceMemoryModule.kt`).
- Long messages: paste chip, numbered parts, refusal above 1,000,000 characters and paging. Tests only.
- News briefing source cap and last four covered topics.
- Bank statement tool `statement_to_csv` and `/convert`, `/statement`, `/csv` slash command mapping. Tested on text only.
- Existing writing projects get the empty "Book so far.md" once at startup (`migrateWritingProjects` in `projectSetupWriter.ts`). Earlier shipped Writer prompts get the book bookkeeping rules without changing custom prompts (`agentStore.ts` migration).
- Bug fixes in code for the next device check: chat header icon alignment; stable composer key so typing does not stop during a reply; Enter and Ctrl+Enter send on Windows and web; offline feed labels invented people and posts as fiction; Windows GPU probe explains exit 3221225781 (no usable GPU runtime).
- Tools grouped by section; search covers chats, projects, documents, settings and tools; archive a folder from visible chats; Health inside Self check; offline feed Random feed button; wide screens fill the window; Home and Settings two-column grids balance by height.

## Permanently different

- Android: phone sensors, camera, on-device voices, background work.
- Windows: shell, local model host, screen control; no phone sensors.
- Web: browser only; no native modules, shell or local models.
