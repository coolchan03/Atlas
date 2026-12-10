# Implementation plan

## Agent teams (feat/agent-teams)

Built: pure round loop (`src/teams/orchestrator.ts`), deterministic checks (`src/teams/checks.ts`), presets and cloning (`src/teams/presets.ts`), store and project runner (`src/teams/store.ts`, `src/teams/runner.ts`), member tool calls through the gate (`src/teams/memberTurn.ts`), the documents check scoped to the team's project, the claim check on drafts, Teams and Team detail screens, and a Home entry.

## Parked

- **Role runner items (task queue, hand-off, notifications and hand-offs, limits, role profiles).** The pure cores are built and tested: `src/tasks/taskQueue.ts`, `src/tasks/handoff.ts`, `src/tasks/roleNotices.ts`, `src/roles/roleLimits.ts`, `src/roles/roleProfile.ts`. Nothing calls them, and no queue store exists to persist them. Needs Phase 2 item 11 (role runner) and the Phase 6 OpenClaw integration first. The notification part needs a device.
- **Secrets vault (jobs).** `src/secrets/redaction.ts` has the per-tool secret allowlist (`allowedSecretsFor`), but there is no encrypted key store and no role to give keys to. Needs a decision on the store (reuse the protected vault in `src/stores/protectedStudyVault.ts`, or a new keychain-backed store) and the role runner.
- **Secure pairing.** QR pairing exists (`src/services/nearbySync/index.ts`, native `pair`). "Encrypt the link" and "keep working off the home network" are not specified: needs a decision on the threat model and the relay or overlay network, and a two-phone check on a device.
- **How-to guidance.** Needs the owner's exact build, push and publish steps (from `docs/FUTURE_NOTES.md`), and a decision on whether it ships as a bundled skill or as prompt text, before it can be tested against the repo's steps.
Accounting, research and coding items from docs/WORK_ASSIGNMENTS.md that are not wired yet. Each line says what blocks it.

- **Tax-period summaries (partial, device).** `taxPeriodSummary` is pure and tested, but the ledger is only readable from the encrypted device vault (`src/accounting/vault.ts`) and no tool picks the company. Needs a company picker and the device read.
- **Invoices from time or projects (partial, decision).** `invoice_total` is wired. No time-entry or project source exists to build lines from. Needs a decision on that source.
- **Receipt photo capture (device).** `read_receipt` reads typed or copied text. Reading a photo needs an on-device OCR call, which is not chosen.
- **Reader role (decision).** `buildReaderPrompt` builds the prompt but no model call reads a draft as the target reader. Needs the call path and the report format.
- **Reading queue (decision).** `src/researchDraft/readingQueue.ts` has no PDF page pipeline feeding it. Needs a PDF reader on the device.
- **Watch list (decision).** `src/watch/watchDigest.ts` has no store for fingerprints and no fetch. Needs the watch list screen.
- **Source decay monitor (decision).** `src/services/sourceDecay.ts` has no fetch of cited URLs. Needs a decision on when to fetch and what to store.
- **Size and speed budgets (decision).** `src/utils/budgets.ts` has no build step that measures the APK, bundle or start time. Needs the CI step.
- **Docs drift check (decision).** `checkDocsDrift` needs the claims and facts read from the repo. No device path reads them yet.
- **Refactor jobs (decision).** `planRename` and `planMove` need file contents, and no runner commits each green slice. Needs the file source and the commit runner.
- **Review loop and multi-repo tasks (decision).** `runReviewLoop` and `runMultiRepo` have no caller. Need GitHub comment reading and a per-repo runner.
- **Sandboxed builds (decision).** The sandbox in `src/services/sandbox/` runs JS pages only. No build sandbox was found, so the "cannot read personal secrets" test has nothing to run against.
- **Learning from rejections (decision).** Held coding changes can be dropped, but no rule is saved per repo. Needs the rule format and where it is loaded.
- **Measure before trusting (decision).** No benchmark set is built from past tasks, so no phase gate runs.
- **"Built so far" accounting row (docs only).** `docs/FUTURE_NOTES.md` lists the accounting drafts. The row is not wired to any screen. Needs the owner to decide where it appears.
- **Pre-PR checklist line count (partial).** `pr_checklist` skips the 500-line check because the tool gets a diff, not file sizes.
- **Duplicate helpers.** `contractorThresholdFlags` (`src/accounting/expensePolicy.ts`) repeats `contractorReport` (`src/accounting/contractorPayments.ts`). Only the report is wired. Remove the duplicate once the tests move.

## Decisions needed first

1. **Sync timeouts (device).** The likely causes are listed in the notes. The fix depends on which one happens on a real device, so pull the dev log from both phones first.
2. **Promotion gate for lessons (open).** Still undecided. Build it only after the product owner decides.
3. **Schema migrations.** Phase 2 and the book index need new tables. Each migration must keep existing data and have a rollback.
4. **Windows worker scope.** Resolved in direction: OpenClaw runs on the PC, so the worker is OpenClaw plus our approval, audit and kill-switch layer. Confirm that OpenClaw's own approval and logging are enough before adding our layer.

## Phase 0: Known bugs and small fixes (S to M)

Do these first. They are small, and several affect daily use.

- **Tools off while a model loads.** Turning a tool off must always work, including during a load. Test: turn a tool off mid-load and confirm it stays off after the model finishes. (S, device)
- **Offline send queue loses messages on failure.** The queued message is removed before it is sent. Change the flow so a message leaves the queue only after the send succeeds. Test: a failed send keeps the message queued. (S)
- **Queued messages for deleted chats.** Clean them up when the chat is deleted, or on next launch. Test: deleting a chat removes its queued sends. (S)
- **Poem titles.** Check the one-to-seven-word title on a phone. (S, device)
- **Stricter grading.** Review the grading rules for answers marked too strictly, with examples from past sessions. (M)
- **Overnight plan on the scheduled-task screen.** Move the overnight plan out of the Task Center. (S)
- **Language picker as a dropdown,** sorted by progress, furthest first. (S)
- **Sync timeouts (device).** Wait for the device logs, then fix the confirmed cause. (M)
- **Share link to the other device.** Done in `5b713de0`. Confirm on a device. (S, device)

## Phase 1: Trust and quality, app-wide (M to L each)

Build the most-used pieces first.

1. **Answer sources panel (M).** Every answer lists the documents, memories and pages it used, tappable. Reuse the citation data already attached to answers and the passage metadata in `pageChunks.ts`. Test: a sourced answer shows its sources, and tapping one opens the passage.
2. **Recheck numbers in code (M).** Extract arithmetic and totals from an answer, recompute them in code, and show a mismatch warning. Test: a wrong total gets a warning, a right one does not.
3. **Health screen (M).** One screen for last backup date, pending sync errors, offline queue, storage used, and memory fit. Reuse the existing memory budget and sync status. Test: each row reflects its store.
4. **Backup restore test (M).** Restore a backup into a scratch area and report whether everything opens. Test: a good backup passes, a corrupt one fails with a clear message.
5. **Check against my documents (M).** Verify the last answer against project files and mark each claim supported, unsupported or not found. Reuse the evidence gate and retrieval. Test: a claim that is in the file is marked supported.
6. **Untrusted-text marker (S).** Label web pages and pasted documents as content, and show any instructions found inside them as ignored. Test: a pasted "ignore your rules" is shown as content.
7. **Clear offline status (S).** Each feature shows whether it works offline. Test: the chat screen shows offline mode when there is no network.
8. **Feedback on a reply (M).** "Too long", "wrong", "wrong tone" buttons. Saved for review. Approved feedback becomes an agent rule. Test: a saved feedback item appears in the review list, and nothing changes until approval.
9. **Duplicate detection (M).** For documents and memories. Test: importing the same file twice keeps one copy.
10. **Redacted diagnostics export (S).** Extend the support report to strip personal details and secrets. Test: a known secret string does not appear in the export.
11. **Accessibility (M).** Font scaling, screen reader labels, reduced motion, high contrast. Test: the larger font setting changes text size on the main screens. (device)
12. **First-run checklist (S).** Short, skippable steps. Test: each step disappears when done.
13. **Model fit preview (M).** Before a download, show whether the model fits memory and roughly how fast it will run. Reuse `memoryBudget.ts`. Test: a model over budget shows a warning.
14. **Privacy log per chat (M).** Show what left the phone for each message. Test: a message sent to a remote model is listed.
15. **Cost and time per chat (M).** Tokens and money per chat and project, with a monthly cap. Test: the cap stops remote calls once reached.
16. **Quiet hours (S).** Pause notifications, scheduled tasks and background learning in set hours. Test: a task scheduled inside quiet hours waits.
17. **Chat search filters (M).** Project, agent, date, locked, has documents. Test: each filter narrows the list.
18. **Export as a clean document (M).** Chat or project to Markdown, Word or PDF, with sources and dates. Reuse `docxExport.ts`. Test: the exported file contains the sources.
19. **Session recovery (M).** After a kill, restore the open chat, draft text and unsent message. Test: a draft survives a simulated kill. (device)
20. **Named snapshots (M).** Save a project's state before a big change and roll back later. Test: a rollback restores the saved files.
21. **Safe mode (S).** Starts with no tools, no background work and no remote models. Test: safe mode shows no tools in the tool list.

Phase 1 also includes these, from the notes:

22. **Compaction rules by project type (M).** Therapy chats are never compacted without an explicit yes. Story and writing projects need a story bible and a running summary first. Test: a therapy chat is not compacted without a yes, and a story without a bible is blocked.
23. **Overnight chat selection (M).** Overnight runs suggest which chats to compact or select, and the user approves the list. Test: nothing changes before approval.

## Phase 2: Tools and roles foundations (L to XL)

Roles need these before any of the area automations can run safely.

1. **Zero-tool start with grants (M).** A new model starts with no tools and asks for each grant. Test: a new chat has no tools until a grant is approved.
2. **Project chats get file and memory tools by default (S).** Test: a project chat lists those tools.
3. **Ask-a-question tool (S).** The model pauses and asks one question. Test: a question pauses the turn and resumes after the answer.
4. **Approval-gate tool (M).** Risky actions wait for a yes. Test: a delete does not run until approved.
5. **Calendar create and edit (M).** Reuse the existing calendar read code and add the write permission. Test: an approved event appears in the calendar.
6. **Draft messages and email (M).** Nothing is sent until approved. Test: a draft stays a draft without approval.
7. **Spreadsheet read and write (L).** Reuse the CSV and conversion code. Test: a cell edit saves to the file.
8. **Clipboard and share sheet (S).** Foreground only, because Android limits background clipboard reads. Test: a result is shared to the sheet. (device)
9. **Step plans with progress (M).** The model writes a plan, ticks steps, and shows progress. Test: a completed step is marked done.
10. **Skill auto-use review (M).** Models know which skills exist and when to use them. Test: a matching request uses the right skill.
11. **Role runner on the PC (M).** Mostly OpenClaw. We add the job queue state, approval policy and audit log on top (items 12 to 15 below). Depends on the OpenClaw integration in Phase 6.
12. **Approval policy (M).** A per-role allowlist and a fixed list of actions that always need a yes. Test: a blocked action is refused.
13. **Audit log (M).** Every action, its input and result. Test: each action appears in the log.
14. **Secrets vault (M).** Encrypted store, given per role. Test: a role without a key cannot read it.
15. **Kill switch and limits (M).** Time, action and spending caps, with one stop button. Test: the stop button ends a running role.
16. **Prompt-injection defense (M).** Tool calls that come from fetched text are blocked or sent for approval. Test: a fetched "run this command" is not executed.
17. **Reviewer step (M).** A second agent checks a result against the goal. Test: a result the reviewer rejects is not marked done.
18. **Graded checks per model and role (M).** A model must pass a role's test set first. Test: a failing model shows a warning.
19. **Sources and citations for role output (S).** Reuse Phase 1 sources.
20. **Notifications and hand-offs (M).** Test: a role that needs a decision sends a notification. (device)
21. **Grammar-constrained tool calls (M, investigate first).** Check the runtime before planning, since this needs llama.cpp.
22. **Role profiles (M).** A role has a goal, allowed tools, memory, a schedule and a report. Test: a role without an allowed tool cannot call it.
23. **Model routing (M).** Short private tasks use the phone model. Long jobs use the PC. Hosted models only when allowed. Test: a long job routes to the PC.
24. **Document workspace (L).** Read and write Word and PDF files, beyond spreadsheets. Test: a Word edit saves to the file.

## Phase 3: Learning, books and languages (M to XL)

1. **Book index, part 1 (M).** Chapter page ranges and a term index with page checks. Reuse `chapters.ts`, `pageChunks.ts`. Test: each term's pages contain the term.
2. **Book index, part 2 (M).** Cross-book links, questions tied to the map, and the stale-index check. Test: a term in two books links both.
3. **Chapter summaries from the map (M).** Each claim cites a page and goes through the evidence step. Test: an uncited claim is flagged.
4. **Reading queue (M).** PDF to structured notes with quotes and page numbers. Test: each note has a page.
5. **Claim check (M).** Tag each claim in a draft as supported, unsupported or unclear. Reuse the evidence gate. Test: a draft claim with no source is tagged unsupported.
6. **Spaced review cards (M).** Generate, schedule and grade cards. Test: a card missed is shown again sooner.
7. **Learning path (L).** Prerequisite map, weekly plan, checkpoints in the graded-exam format. Test: a checkpoint uses the exam format.
8. **Watch list (M).** Digest shows only changes since the last run. Test: an unchanged source is not in the digest.
9. **Source decay monitor (M).** Check cited URLs on a schedule and flag moved or missing pages. Test: a 404 flags the claim.
10. **Replication runs (XL).** Rerun a paper's code in a sandbox. Later.
11. **Reader role (M).** Reads a draft as a target reader. Test: the report lists a confusing paragraph.
12. **Learning from rejections (M).** A rejected change saves a rule for that repo. Test: the rule is loaded in the next task.
13. **PowerPoint per chapter (M).** Reuse `pptx.ts`. Test: each chapter produces a file.
14. **Vacation mode, finished (L).** Trip dates, study targets, culture, travel phrases, built on `src/vacation/`. Test: a trip prompt produces a phrase list with the dates.
15. **PowerPoint per language lesson (M).** Test: each lesson produces a file.
16. **Handwriting check with OCR (M).** The character is recognized by OCR, not stroke order. Test: a clear character is recognized.
17. **Music loop test (M).** The opening key and motif must return near the end, with a clean seam. A failing song is regenerated or marked not loop-ready. Test: a song with no return fails.
18. **Poem titles, check (see Phase 0).**


## Phase 4: Automation areas (M to XL)

### Coding (build this first)

1. **Repo rules file (M).** Line limits, lint rules, commit style, test commands. Every coding role loads it. Test: a diff over the line limit is flagged.
2. **Separate worktree per task (M).** Test: a task never changes the main checkout.
3. **Test-first loop (L).** Write a failing test, make it pass, run the gate commands, save output to the audit log. Test: a failing gate stops the task.
4. **Review before a PR (M).** A second agent reviews the diff. Opening a PR needs approval. Test: no PR is opened without approval.
5. **Sandboxed builds (L).** Test: a build cannot read the personal secrets.
6. **Dependency gate (M).** New packages and lockfile changes need approval. Test: a new package waits for approval.
7. **Refactor jobs (M).** Split large changes into green slices. Test: each slice is committed before the next.
8. **Review loop (M).** Watch review comments and CI, fix valid ones, reply to each. Test: each comment gets a reply.
9. **Per-repo memory (M).** Test: a past failure is loaded into the next task.
10. **Build on the PC, drive from the phone (L).** Depends on Phase 6.
11. **Multi-repo tasks (M).** Test: a change spanning two repos has one checklist.
12. **Bug triage from device logs (M).** Reuse the dev log sink. Test: a logged failing trace becomes a red test.
16. **OpenClaw coding phase 2: unattended low-risk work (M).** Docs, test additions, lint fixes and patch-level dependency updates run without a yes, and appear in the morning summary. Test: a risky change still waits for a yes.
17. **Measure before trusting (M).** A benchmark from the repo's past tasks, and a role moves to the next phase only when it passes. Test: a failing benchmark blocks the phase change.
18. **Hosted model for hard coding tasks (M).** Test: a hard task uses the hosted model only when the user allows it.
13. **Rules from review comments (M).** Test: a recurring comment becomes a rule.
14. **Size and speed budgets (S).** APK size, bundle size, startup time. Test: a build over budget is flagged.
15. **Docs drift check (M).** Test: a README claim that no longer matches the code is flagged.

### Accounting

Bank connections are not part of this app. The user is building them into their own accounting software.

1. **Receipt capture (L).** Photo to record. Test: a receipt produces vendor, date, amount and tax.
2. **Bank file import (M).** CSV, OFX, QIF. Test: a file imports into the ledger.
3. **Rules and review queue (M).** Test: an answer teaches a rule.
4. **Reconciliation (M).** Test: an invoice matches a payment.
5. **Invoices (M).** Totals computed in code. Test: a total matches the line items.
6. **Month-end checklist (M).** Test: a step needing a human stops the checklist.
7. **Tax-year folder (M).** Never files anything. Test: a gap is listed.
8. **Double-entry check (S).** Test: an unbalanced entry is refused.
9. **Cash-flow forecast (M).** A range, not one number. Test: the range is shown.
10. **Tax-period summaries (M).** Test: totals match the ledger.
11. **Expense policy check (S).** Test: a missing receipt is flagged.
12. **Contractor payments (S).** Test: a payment over the threshold is flagged.

### Research, writing and statistics

1. **Literature review with citations (L).** Test: each claim has a quote and page.
2. **Source decay (see Phase 3).**
3. **Report from data (M).** Each number links to its source cell. Test: a number without a link is flagged.
4. **Style rules per project (S).** Test: a banned word is flagged.
5. **Drafts with history (M).** Test: a diff shows a past change.
6. **Export with checks (M).** Test: the table of contents matches the pages.
7. **Book pipeline (L).** Outline, drafts, continuity check, timeline check.

Stocks, crypto trading and valuation are agents the owner builds, so they are not in this plan. Scam red flags are a frame of mind for agents, not a feature (see the notes). The Phase 2 approval, audit and grant tools are what those agents need.

### Resume and GitHub

1. **Fill "about me" from a CV (M).** Test: a CV fills the profile fields.
2. **Resume review (M).** Test: a suggestion points to a line.
3. **Per-job resume (M).** Test: the posting's keywords appear in the output.
4. **GitHub status and help (M).** Test: the status shows the failing check.
5. **Standing rules for the GitHub agent (S).** Test: a bulk upload is refused without approval.
6. **How-to guidance (S).** Test: a how-to answer matches the repo's build steps.

## Phase 5: Field and device features (M to L)

Also from the notes: stitching and knitting guides (step-by-step, with diagrams from a checked source). Test: each step cites its source.

1. **Morse mode (M).** Flashlight and audio, with encoder and decoder. Test: "SOS" encodes and decodes. (device)
2. **Verified calculators (M).** Solar sizing, radio line-of-sight, navigation drift. Each shows its formula and limits. Dosage calculators are not built. Test: a known solar case returns the expected value.
3. **Generated offline social feed (L).** Labeled as generated fiction, never as real posts. Test: every item carries the label.
4. **Model pre-staging (M).** Warm up the model when the camera tab opens. Test: the warm-up starts on tab open. (device)
5. **Second-angle capture (M).** Requests a second photo with torch on. Test: the request appears after a first photo. (device)
6. **Split-screen comparison (M).** Look-alikes from the offline library. It never says an item is safe to eat. Test: no edibility verdict is produced.
7. **Paper map overlay (L).** Three or more anchor points, not two. Test: a known image lands within a tolerance.

Sensor tools (from the owner's list). Each reads a phone sensor and shows what it can and cannot tell.

8. **Level (S).** Accelerometer tilt in degrees. Calibrate on a flat surface first. Test: a flat reading shows 0 degrees. (device)
9. **Compass (S).** Magnetometer heading, corrected for magnetic declination at the current location. Warns near metal and speakers. Test: a known bearing is within a few degrees. (device)
10. **Step counter (S).** Daily and per-trip counts from the step sensor. Test: a trip counter resets when started. (device)
11. **Decibel reader (M).** Microphone level in dB(A). Uncalibrated unless checked against a reference meter, so readings show as estimates. Test: a silent room reads below a set floor. (device)
12. **Metal detector (M).** Uses the magnetometer to flag changes in the magnetic field. A phone finds large ferrous objects at short range only. It is labeled as a magnetic-change detector, not a metal detector. Test: a magnet triggers the alert. (device)
13. **More sensor tools.** The owner will list the rest.

## Phase 6: Platforms and interface (M to L)

1. **OpenClaw integration (L).** Option 1 only: the app connects to OpenClaw on the user's own computer. Test: a task sent to a fake gateway returns a result.
2. **Pairing over the local network and remotely (L).** Reuse the sync pairing. Test: a pairing code pairs two fake devices.
3. **Side rail for tablets (M).** Recent chats, projects, new chat, coding mode. Test: tapping a project opens its chats.
4. **Windows worker via OpenClaw (M).** Integration with OpenClaw on the PC, plus the approval, audit and kill-switch layer. Test: a role started from the phone runs on the PC and survives a restart. (device)
5. **Web client (M to L).** A thin browser client for the same PC worker. The UI is modest. The real cost is secure remote access: login, TLS, device pairing and rate limits. It is not an easy add-on if it is exposed to the internet. Test: a login is required before any role is shown. Build only when asked.

## Deferred, your decision

Not cut by you. Kept out of the first build until you decide.

- Keyboard shortcuts and a command palette (desktop or tablet use).
- Two or three panes on tablets.
- Dosage calculators (medical liability; the other calculators are in Phase 5).

## Items explicitly not planned

- Direct bank connections in this app (the user is building them into their own accounting software).
- Car valuation model (the user is building it as a separate agent).
- Nearby device presence, dead-zone pathfinding, RPM from flicker, Wi-Fi Direct backpack node, FSK modem, optical beacon, fountain QR, acoustic diagnostics, pedestrian dead reckoning, backtracking, on-screen reading in other apps, stroke-order checks.
- 3D model making and printing, retro game making, changelog generation, native parity checker, job inbox, weekly review, cost ledger per role, two looks, book index generation as a standalone feature (folded into the book index above), native modules in C++/Rust/Kotlin/Swift, copying OpenClaw code.

## Order of work

1. Phase 0, all items.
2. Phase 1, items 1 to 7 (the sources panel, number recheck, health screen, restore test, document check, untrusted-text marker, offline status).
3. Phase 2, items 1 to 10 (the tool and grant foundations).
4. Phase 3, book index parts 1 and 2.
5. Phase 4, coding items 1 to 8.
6. The rest, in the order each phase lists.

Each step ends with the device checks listed above and a commit on the branch.

## Parked (needs device logs, examples or a decision)

- **Check draft is not on chat messages:** the draft tools (claim check, style lint, history, report check, review cards) are on shared project documents only (src/writing/DraftTools.tsx, src/screens/ProjectDocumentScreen.tsx). The chat message action menu has no entry yet. Needs a decision on the menu item and which project sources a chat reply is checked against.
- **Report figures are typed by hand:** the report check reads `label | shown | refs` and `ref = value` lines (src/writing/reportFigures.ts). No spreadsheet or document source fills the cells. Needs a decision on where the cell values come from.
- **Resume result card shows only in chat:** the last resume tool result renders under its tool call (src/components/ChatMessage/index.tsx). There is no resume screen to show it on.

- **Offline feed, camera closeup and look-alike card: not wired.** Drafts only. The feed (`src/offlineFeed/`) has no generator call into the local model, no tool, and no navigation entry. The closeup card (`src/photo/CloseupRequestCard.tsx`) is not reached from a `request_closeup` tool call or the camera flow. The look-alike card has no identification source and no offline look-alike lookup. Needs a device check of the torch and the vision model, and a decision on where each screen lives.
- **Android build and device checks for these drafts:** not run. No Android SDK or JDK 17 here, by user rule. Needs CI and a phone.
These stopped or were left out. Work continues on other items; they come back only when asked.

- **Sync timeouts:** needs device logs from both phones.
- **Tools off during a model load (device check):** needs a phone run to confirm, and a rendered test that holds a load open.
- **Poem title on a phone, share link on a device:** needs a phone.
- **Stricter grading review:** needs examples of answers marked too strictly.
- **Offline status with a real network check:** needs a native network module decision.
- **Font scaling test:** the jest text patch is not active during a chat render; needs a harness fix.
- **Reduced motion and high contrast:** no app setting exists yet.
- **Model fit warning on the Models tab:** product decision; over-budget models are currently hidden.
- **Book index not wired in:** term index, chapter pages and cross-book links are pure functions, not yet used by any screen or the RAG pipeline. PDF extraction drops bold and italic, so term detection is weak on PDFs. Chapter linking uses exact titles only.
- **Safe mode:** covers tools only; background work and remote models are not gated.
- **Chapter map and objectives:** cross-book links are not connected to objectives.
- **Book wiring, not done:** no separate study or question-bank screen is wired; pages and term matches are not shown on lesson or card views. Only the board's chapter fold and quiz questions show them.
- **Tool approvals, not merged:** the gate refuses write, network, send and MCP tools in every chat until an approval screen exists. It must not merge alone. Also parked: approval is per chat only (no per-call yes); the audit log has no screen; the kill switch stops tools and tasks, not the model's token stream; `unit/backupCoverage.test.ts` was already red on the base and is not fixed.

- **Android APK build in this container:** not possible with the tools already here (no Android SDK or NDK, and no JDK 17; JDK 21 is present). The user has ruled out downloading or installing these. The APK must come from `.github/workflows/atlas-apk.yml` on CI. Release signing secrets were not touched.

- **Model routing for background tasks not wired:** long runs now call `chooseJobRoute` at start (src/longrun/service.ts, `runRoute`), and a hosted model is used only when allowRemote is on. Background jobs (`runBackgroundJob` in src/services/llmJobQueue.ts) do not call it yet. Parked.
- **PDF write for the document workspace:** no PDF writer exists in the app, and none is in package.json (only markdown-it and react-native-markdown-display). Not added. .docx round-trip works. Parked until a PDF writer is chosen.

- **Morse audio tones:** no tone player built. Parked.
- **Navigation drift calculator:** built as a section on the field calculators screen (`src/atlasTools/navDrift.ts`). Formula test only; no rendered test yet.
- **Drafts with no visible entry yet:** these are pure modules with one test each. Each needs a caller and a decision on where it lives.
  - `src/atlasMaps/photoGeoref.ts`: no map screen takes a photo or two anchor points. Rotation is not detected by two anchors; a third known place is needed before trusting the overlay.
  - `src/language/handwritingCheck.ts`: no screen writes a character or calls OCR. Needs an OCR call and a canvas.
  - `src/watch/watchDigest.ts`: no store keeps the fingerprints, and no fetch fills the items. Needs the watch list screen.
  - `src/services/sourceDecay.ts`: no fetch of cited URLs and no claim UI. The archive lookup is a URL only; nothing fetches it.
  - `src/reading/readingNotes.ts`: no PDF page pipeline or model call feeds it. Quotes are checked, but notes are not yet saved to a project.
  - `src/topics/staleIndex.ts`: no hook rebuilds the term index when a book file changes.
  - `src/vacation/studyPlan.ts`: not shown on the vacation screen, which still has no trip dates.
  - `src/utils/budgets.ts`: no build step measures the APK, bundle or start time and calls it.
  - `src/roles/roleLimits.ts`: no role runner exists to call it before each step.
- **Writing and research drafts, not wired:** claim check (`src/writing/claimCheck.ts`), draft history (`src/writing/draftHistory.ts`), style lint (`src/writing/styleLint.ts`), review cards (`src/learning/reviewCards.ts`) and report figure check (`src/writing/figureCheck.ts`) are pure functions with one test each. No screen calls them, cards are not persisted beyond MasteryStore, the figure check does not read .xlsx cells yet, and draft reviewer comments are not built. Claim check uses sentence heuristics, so it is a first pass, not proof of support.
- **Field calculators, rendered test:** formula tests only, no rendered test yet.
- **Device checks:** torch and level calibration not run on a phone.
- **Test-first loop not wired to chat:** `runTestFirstLoop` (src/coding/testFirstLoop.ts) has no caller. The coding_task action writes files only. It needs a test command runner on the device and a decision on where the test file is written. Parked.
- **Coding action has no device run:** the coding_task action is covered by a jest test with the model and file calls faked. Not yet run on a phone, and the model's JSON reply is not checked against a real model. Parked until device logs are pulled.
- **Resume draft modules not wired to screens:** `src/resume/aboutFromResume.ts`, `review.ts` and `tailor.ts` are pure functions with one test each. No screen calls them, no resume import exists in the UI, and there is no per-job resume store, so "one resume per job" is only the keyword check. Parked until the screens and storage are decided.
- **Learning path not wired:** `buildLearningPath` (src/study/learningPath.ts) takes the prerequisites from the caller. Nothing generates them from a goal yet, and no study screen shows the path. Parked.
- **Vacation pause not wired:** `isDue` accepts pauses (src/schedule/vacation.ts), but no store holds the date ranges, the runner does not pass them, and there is no settings control. Parked until the vacation UI is decided.
- **ask_person has no chat card:** the tool and `usePersonQuestions` store exist (src/services/tools/personTools.ts), and the answer resolves the paused call. The chat UI does not yet render pending questions or call `answerPersonQuestion`. Also check that the tool loop timeout (src/services/toolLoopTime.ts) does not end a call while it waits for the person.
- **read_spreadsheet is CSV only:** xlsx needs a reader that works on Android. Not chosen yet.
- **Clipboard uses the React Native `Clipboard` export:** the same call as the existing chat copy button. It is deprecated in newer React Native, so confirm it still exists on the Android build before relying on it.
- **Loop check not shown in the UI:** `checkLoop` (src/music/loopCheck.ts) runs on save and sets `loopReady` on the track, but the music library does not show it and no tune is regenerated when it fails. Parked until the regenerate-or-mark decision is made.
- **Answer strictness has no setting:** `check()` in src/study/exercises.ts takes a `strictness` argument (src/study/shortAnswer.ts), but no screen or store sets it, so every caller still uses strict. Parked until the settings place is chosen.
- **Chapter outline not exported:** `chapterOutline` (src/topics/chapterOutline.ts) builds the text for one section slide per chapter. Nothing feeds it to the PPTX or PDF export yet, and no screen calls it. Parked.
- **Language picker already a dropdown:** FUTURE_NOTES asked for this. The language screen already uses the shared `Select` (src/language/LanguageScreen.tsx) ordered by `languagesByProgress`, so no change was made. Note: FUTURE_NOTES still says "still a horizontal row" and needs updating.
- **Coding rules editor screen:** `saveCodingRules` (src/coding/codingRules.ts) saves edits and the next coding_task reads them. No screen shows or edits CODING_RULES.md yet. Parked until the Android settings screen is chosen.
- **Coding memory has no view or clear:** notes save through coding_task `remember` (src/coding/codingMemory.ts). The user cannot see, edit or delete them in the app yet. Notes use a per-project file name, which is not checked on device.
- **Test-first has no device test runner:** `DEVICE_TEST_RUNNER` in src/coding/codingTool.ts is null, so test_first says so and runs nothing. The test command needs a shell or sandbox on the device, and a decision on where the failing test file is written.
- Member tool approvals have no team-side control: a member's write tool is refused until the person allows it for the team's chat, but the switch lives in the chat's Settings and the team chat only exists once a run starts (`src/teams/memberTurn.ts`, `src/teams/runner.ts`). Parked until the Teams screen offers that switch.
- Claim check on team drafts runs on the draft and each revision only. Reviews and replies are not claim-checked, and a claim with no passage in the project is left unclear, not flagged.
- Outline coverage is a substring match on each outline point. It does not detect paraphrased coverage; a model review is needed for that.
- A full run has not been exercised on a device or against a live model. The loop is covered by unit tests with a fake model caller only.
- Team members beyond the first two are reviewers in turn (round-robin). No test covers three or more members.

- **Push blocked for the agent-teams merge:** `feat/agent-teams` (tip 8e68d45b) and the combined `feat/engine-prism-qwen4` both fail on push with "missing necessary objects", even with --no-thin. Local fsck is clean, and `feat/wire-writing-research` pushed fine. Needs the remote side checked before the team work can be shared.
- **Torch for closeup photos: device check pending.** The Photo studio has a torch toggle, and the closeup request turns the torch on for the second shot and off after it (`src/photo/torch.ts`, `src/photo/PhotoStudioScreen.tsx`). Not run on a phone.
- **Look-alike and closeup notes unverified on a phone:** the vision prompt asks for one JSON notes line (src/photo/pictureNotes.ts). Parsing is tested with a faked model reply only. Pull the device log before trusting it.
- **Cash range has no recurring bills:** the card now adds open invoices and open bills from the ledger (`src/accounting/cashInputs.ts`). Recurring bills are still missing: the decoded scheduled templates (`src/accounting/bookScheduled.ts`) carry no amounts, so the native readers must pass template split amounts first.
- **Offline feed and coding rules have no hub tile:** both are reached through search only. Parked until the hub layout is decided.
- **Held coding changes on a phone:** held drafts are saved to app storage (`src/coding/heldChangesStore.ts`) and approved or dropped on the Coding rules screen. Covered by a rendered test only; not run on a phone.
- **Side rail coding button not wired:** SideRail accepts an onCodingMode prop, but WideNavLayout does not pass one. The chat composer has a Coding button instead (`src/components/ChatInput/CodingModeButton.tsx`, `src/screens/ChatScreen/codingModeSend.ts`), tested with fakes at the model and file boundary; not run on a phone.

### Android and universal items parked by the remaining-work pass

- **Stitching and knitting guides: diagrams and per-step sources.** The guides exist (`src/atlasTools/craftGuides.ts`, `FieldGuidesScreen.tsx`) with one source line per guide, not per step, and no diagrams. Diagrams need a checked source chosen by the owner. Parked.
- **Paper map overlay (L).** `src/atlasMaps/photoGeoref.ts` needs a third known place before rotation can be trusted, and no screen takes the anchor points. Needs a decision on the anchor UI and a device check. Parked.
- **Second-angle capture and torch request (M).** Device-only (the torch and camera flow). Parked until a phone run.
- **Morse audio tones (M).** Encoder and decoder exist (`src/atlasTools/morse.ts`); no tone or flashlight player. Device-only. Parked.
- **Split-screen look-alike comparison (M).** Needs an offline look-alike library and a decision on its safety wording before any screen is built. Parked.
- **Session recovery has no code:** nothing in `src/` restores an interrupted chat or stream after a crash or kill. Needs a decision on what is recovered (draft, partial reply or the running turn).
- **Android remote control and light roles have no code:** no remote-control module exists in `src/`. Depends on the pairing work in Phase 6 and a scope decision for light roles.
- **Model pre-staging has no caller:** `decidePreStage` (`src/services/modelPreStaging.ts`) is tested but nothing reads a trigger (camera tab, headphones) or loads the model it picks. Needs the trigger events and a loader decision.
- **Interface agent items not verified:** "Better loops", "Checks before opinions", "Same rules as any role" and "Limits (for teams)" were not found by name in `src/`. Team round limits exist (`src/teams/types.ts`), the rest needs a spec.
- **Pane layout not mounted:** `PaneLayout` (`src/components/PaneLayout.tsx`) uses `planPanes`, but no screen requests two or three panes. Needs the first screen that wants a split.
- **Keyboard shortcuts partly unbound:** `focusComposer` and `closeSheet` have no handler in `src/navigation/shortcutActions.ts`, and the web key listener is the only host. Needs a composer focus ref and sheet-stack close.
- **Command palette lists three entries:** only new chat, search chats and settings (`src/navigation/shortcutActions.ts`). Screens and projects are not listed yet; needs a decision on which routes are palette entries.
- **Language picker is a centred panel:** it is not anchored to the From and To buttons (`src/translator/LanguagePicker.tsx`). Anchoring needs measured button positions.
