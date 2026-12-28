# Phase 3 blocked checks and remaining gaps (2026-12-27)

This file keeps every Phase 3 item that is not proven or not finished in this VM visible. "Blocked" means no hardware, native toolchain, real browser, Windows host or release build was available. No blocked row counts as passed.

## Blocked in this VM

| ID | Blocked check | What exists now | What is still needed |
|---|---|---|---|
| P3-B01 | Android build, device run, cover/inner Razr screens, tablet portrait and landscape | Shared shell, theme, undo and diagnostics logic pass in Jest | Clean Android build, APK install, real screens, real pickers and visual captures |
| P3-B02 | Windows Electron build and native desktop run | Shell plan, seven screen contracts, window bounds clamp, workspace reset and tab rules pass in Jest and script tests | Real Windows shell, Electron build, installer or portable build, real title bar/menu/file pickers, restart restore |
| P3-B03 | Multiple monitors, monitor removal, 100–200% scaling, Surface touch, mouse and keyboard only | Bounds clamp is unit tested; shell rules are unit tested | Real display setups, DPI scaling, hover/focus capture, keyboard-only run and restore after restart |
| P3-B04 | Production web build, real browser navigation and E2E route trace | Rendered Diagnostics panel and shared logic pass in Jest | Production web build, browser E2E run and runtime trace (`runtime-inventory.cjs --runtime`) |
| P3-B05 | Visual review of all styles at wide and narrow sizes | 14 skins and 11 style directions exist with non-colour traits; OLED black and Paper serif are unit checked | Screenshots of every installed style on shared controls, dialogs, navigation, disabled states and representative screens; no visual pass claim |
| P3-B06 | Real book PDF font embedding and reader check | Existing Phase 2 typeset/delivery pass with standard Times fonts; strict font embedding still blocks with `fonts-not-embedded` | Add or approve a font embedding library, embed a licensed font, open the PDF in real readers and view pages |
| P3-B07 | Performance measurements and budgets | No measurements or invented budgets | Measure cold start, first token, memory, long lists, cancellation and recovery on Android, Windows and web, then set budgets |
| P3-B08 | Release evidence receipts and candidate build IDs | Release evidence files were not changed | Signed device, browser and Windows receipts against an accepted build, sample book PDF, screenshots, rollback instructions |
| P3-B09 | Real hardware and live services from Phase 1 and Phase 2 | Only the Phase 3 automated suites ran here | See `docs/PHASE2_BLOCKED_AND_REMAINING_GAPS_2026-12-27.md` and `docs/PHASE1_REMAINING_GAPS_TO_PHASE2_2026-12-27.md`; those rows stay open |

## Source gaps still open

| ID | Gap | Current state |
|---|---|---|
| P3-G01 | "Why is this unavailable?" control | `ActionGate` and tool readiness show the missing prerequisite inline, but there is no separate app-wide "Why is this unavailable?" control that opens the exact prerequisite and proves original inputs stay intact. |
| P3-G02 | Jump to source for book findings | Chat citations open the cited document at its quote. Book findings (`src/book/*`) are not connected to a book editor, so there is no jump from a manuscript finding to its passage in the UI. |
| P3-G03 | Windows screen arrangements in 3.0 | `windowsScreenContract.ts` describes the seven arrangements, and the shell handles widths and panes. Home, Chats, New agent chat, Tools and connections, Models, Book editor and Settings are not rebuilt as native desktop tables/trees by this pass. |
| P3-G04 | Windows desktop polish list | Saved presets for Writing, Research, Accounting and Coding, detachable tabs, multiple windows, configurable status bar, quick switch to previous model, per-chat context budget with file usage, searchable action history and "what changed?" diff after agent edits were not added. |
| P3-G05 | Desktop shortcuts in the 3.1 table | Existing shortcuts remain. Ctrl+O open file and F2 rename selection were not added in this pass; Esc dismisses the existing palette. |
| P3-G06 | Style application across every control | New skins and direction traits exist, but icon family, scrollbars, loading indicators, motion and every dialog/control are not re-skinned per direction. |
| P3-G07 | Settings → Diagnostics database and memory checks | The panel reports database integrity as "Not checked" when no SQLite file is open; memory is reported only where the runtime exposes `performance.memory`. A live open-database quick check is not wired. |
| P3-G08 | Disposable fixtures for diagnostics self-tests | The panel runs real local checks only. Existing quality probes remain in `QualityChecklistScreen`; no separate disposable-fixture switch was added. |
| P3-G09 | Home Bento widgets and destination leftovers in 3.2–3.3 | Existing Home, Chats, Settings, Tools and Tasks screens were not rebuilt for every listed item (for example resizable Bento widgets, reset by settings category, restart notices, task pause/resume). |
| P3-G10 | Phase 2 live UI gaps | Shared skill executor is still not called by live chat, agent, scheduled-task and project skill paths. Tool contract status is not shown on every tool screen. API connector import/preview has no live setup screen. Windows agent session has no live Windows UI. Book turns are not called by live book screens. |
| P3-G11 | `App.test.tsx` is excluded by Jest config | The file exists but the existing `testPathIgnorePatterns` excludes it. It did not run. |
| P3-G12 | Runtime inventory warnings | **Closed in follow-up.** 0 tools without a handler branch (prefix and imported ID-set routes are now followed), 0 empty handlers, 0 duplicate test IDs. The 20 manifest tab/alias names remain an expected warning, and runtime reach is still not compared (no runtime trace). |
| P3-G13 | ESLint warnings | `npx eslint .` exits 0 with 0 errors and 360 warnings. Warnings were not removed. |
| P3-G14 | Release decision | With no device, browser, Windows run, visual review or performance data, the build stays a test candidate at most. Completed source work is not a release pass. |
