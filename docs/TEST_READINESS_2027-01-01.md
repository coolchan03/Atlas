# Test readiness — 1 January 2027

## What this document is

A plain check of the user's acceptance tests and 60 more tests against the local Atlas/Atlantis working copy. It records what was observed in this environment (Linux cloud sandbox, Jest with faked device/browser/model boundaries, Node desktop tests) and what still needs real hardware, a real desktop build or a live network. It does not claim a real Windows, Android, iOS or Chromium run.

- Copy: `/workspace/chats/3e403cf3a8fbfe90fca47bd9`; branch `feat/designer-skills-audit-0.613`; uncommitted work only, nothing committed, pushed or released.
- No test news website is built into the app. The old news test file was removed and replaced with a generic control-panel fixture. The app ships no sample site.
- Check run results are in the last section.

## The user's acceptance tests

| User test | What was changed or checked | Automated evidence in this turn | Not verified here |
| --- | --- | --- | --- |
| Coding agent builds lots of things (websites, apps, formulas, more), shows each file created/modified, and tests via sandbox | Coding run report now starts with `File actions: Created/Modified <path>.`; multi-file sites are tested as one inlined page; `manage_document` can create Excel sheets with `=` formulas; `Test in sandbox` covers JS/TS/Python/JSON, HTML pages, CSS/Java structure | `interactiveWebsite.test.ts`, `runReport.test.ts`, `sandboxTestRun.test.ts`, `testInSandbox.rendered.test.tsx`, `officeCreate.test.ts` passed | Real WebView of the preview; real model writing an `.xlsx` end to end |
| Website with several working controls (buttons, switches, levers, etc.) | Page check presses/changes every visible button, switch, checkbox, radio, range slider, select and `role=button/switch`; a control that changes nothing visible is a problem and triggers one correction | `sandboxPageControls.test.ts`, `sandboxTestRun.test.ts`, `interactiveWebsite.test.ts` passed (`controls: { total, exercised, inactive }`) | Real browser/WebView rendering and a live model task |
| Running teams parallel removed | Deleted `src/teams/workstreams.ts` and its tests; removed `mode`, `maxParallel`, `teamRole`, `parallel-workstreams` preset, parallel UI, parallel branch and `parallelLimitForTeam`; teams always take turns; team review chat test now scripts a review JSON reply | `teamDeepDive.test.ts`, `teamDeepDive.rendered.test.tsx`, `teamChat.rendered.test.tsx`, `roundtableDispatch.rendered.test.tsx` passed; leftover grep for parallel team fields in `src`/`__tests__` is clean | Nothing hardware-specific; no real model run |
| Roundtable and teams deep dive into code | Added `code-deep-dive` preset: Lead reviewer writes first, then Bug hunter, Security reviewer, Speed reviewer and Test/readability reviewer review in turn; lead revises; round limit 2; all have `run_code` and `search_code`; roundtable-dispatch teams put the chair first | `teamDeepDive.test.ts`, `teamDeepDive.rendered.test.tsx`, `orchestrator.test.ts`, `orchestratorCheckpoint.test.ts`, `teamLedgerWiring.test.ts` passed | A live multi-model deep dive on a real repository; real latency |
| Business project: voice/target audience → social media calendar | Added `voice` input to `business_playbook` (`social_calendar`, `calendar_csv`); rows carry `Brand voice:` in `source_or_claim`; notes and readable calendar state voice and audience; saved profile voice is the default | `socialCalendar.test.ts` passed (rows, notes, CSV, readable calendar) | Real posting to social platforms (app drafts only) |
| Client search on social media and public listings such as public meeting minutes | Added public meeting source: client searches also ask web search for meeting minutes/agendas/public notices/RFPs; accepts `.gov`/civic hosts (Legistar, CivicPlus, Granicus, etc.) and requires meeting words; adds `minutes` source label; social results stay filtered to known social/job sites | `publicMinutes.test.ts`, `publicLeads.test.ts`, `leadFlow.test.ts`, `leadQueue.test.ts`, `leadQualification.test.ts` passed (35 tests total) | Live web search results; some towns use other domains, so a plain web search is still available for those |
| Windows: look at email and summarize the most recent | Existing `email` tool lists newest first and reads full text; its no-account message now tells the agent it can open the mail app with `screen_look`/`screen_launch` and say that is how it read it | `mailTool.test.ts` passed (list/read, draft, send approval, no-account + screen fallback) | Connected IMAP/SMTP mailbox; real Windows mail app/window reading; live model summary |
| Windows: create a text document in Downloads | Host `dev:grantFolder` now opens Downloads without a dialog (real or virtual `/C:/...` form, any case, trailing slash), remembers it, and still refuses other folders; `resolvePath` accepts Windows drive/virtual paths, asks the host to grant the folder, and refuses `..`, drive-relative paths and non-Windows drive paths | `desktop/test/host-grants-test.cjs`, `windowsDownloads.test.ts`, `fileTools.test.ts`, `workFolderPaths.test.ts` passed | Real Windows host write with confirmation dialog; real Downloads folder on NTFS |
| Android agent: job application (read resume, find jobs, read requirements, tailor resume/cover letter/CV, fill what it can, save unknown questions + link, try another job) | Existing job assistant flow and auto-apply pipeline reviewed; browser agent/autofill/safety tests rerun | `assistantAutoApply.test.ts`, `jobFlow.test.ts`, `jobWriting.test.ts`, `intakeQuestions.test.ts`, `__tests__/integration/jobs/*`, browser unit suites passed | Real Android device/WebView, live job sites, real resume files and real model writing; no live application submitted |
| Android agent browses, clicks, fills forms with understanding | Browser tools read numbered controls, match by words, refuse ambiguous matches, fill/click with safety checks and handoff for passwords/payment/upload/CAPTCHA | Browser unit suites (`browserMatch`, `autofillPlan`, `browserTap`, `browserSafetyLogic`, `browserFreedom`, `urlSafetyHardening`, `pageDocument`, `pageScript`, `applyAllowed`, `actionRisk`, `openReadiness`, `visualLocator`) passed | Real Android WebView; cross-app control beyond share-sheet handoff |
| Music studio, roundtable, teams | Music composer agent, score parsing, loop check and MIDI import reviewed and rerun; roundtable/team tests above | `composerAgent.test.ts`, `loopCheck.test.ts`, `midiImport.test.ts`, team suites passed | Real audio output/speakers; real soundfont rendering; real model composing |

## 60 more tests

Status key: **Passed** = ran and passed in this turn; **Existing** = automated test exists and was read, not rerun in this turn; **Gap** = cannot be fully tested here or missing real environment.

### Coding agent (T01–T11)

| # | Test | Evidence and status |
| --- | --- | --- |
| T01 | Multi-file website is created and the reply names each created/modified file | `interactiveWebsite.test.ts`, `runReport.test.ts` — **Passed** |
| T02 | Every visible button, switch, checkbox, radio, range, select and ARIA control is pressed or changed in a protected page | `sandboxPageControls.test.ts`, `sandboxTestRun.test.ts` — **Passed** |
| T03 | A control that changes nothing visible is reported and triggers one correction turn | `interactiveWebsite.test.ts` ("reports a control that does nothing") — **Passed** |
| T04 | A follow-up request to change one file updates the open preview | `interactiveWebsite.test.ts` — **Passed** |
| T05 | Missing linked CSS/JS is reported and a correction is requested | `interactiveWebsite.test.ts`, `sitePreview.test.ts` — **Passed** |
| T06 | When the runtime sandbox is unavailable the app says so instead of claiming a pass | `interactiveWebsite.test.ts`, `sandboxTestRun.test.ts` — **Passed** |
| T07 | Stop/cancel keeps files already written and does not start another model turn | `interactiveWebsite.test.ts` — **Passed** |
| T08 | A declined write stops the run and keeps earlier files | `interactiveWebsite.test.ts` — **Passed** |
| T09 | Spreadsheet creation with `=SUM(...)` style formulas works through document tools | `officeCreate.test.ts` — **Passed** (code: `src/documents/officeCreate.ts`); full coding-model-to-xlsx run not done |
| T10 | Non-website files run in the sandbox: JavaScript/TypeScript/Python/JSON tests; Java/CSS structure checks; unsupported types listed as skipped | `sandboxTestRun.test.ts`, `testInSandbox.rendered.test.tsx` — **Passed**; Python/TS engine suites not rerun |
| T11 | Unattended or risky file changes are held for approval and nothing is written while nobody is there | `codingTaskFiles.test.ts`, `codingRunApproval.test.ts` — **Existing** (not rerun) |

### Teams and roundtable (T12–T22)

| # | Test | Evidence and status |
| --- | --- | --- |
| T12 | No parallel team mode, field, preset, runner branch or test remains | `teamDeepDive.test.ts`, grep of `src`/`__tests__` — **Passed** |
| T13 | Code deep dive preset has lead first, four focused reviewers, `run_code`, `search_code` and two rounds | `teamDeepDive.test.ts` — **Passed** |
| T14 | Team detail screen shows take-turns rule and no parallel chips, help, stepper or reviewer toggle | `teamDeepDive.rendered.test.tsx` — **Passed** |
| T15 | Business roundtable dispatch puts CEO first, others review, all have web/document tools | `roundtableDispatch.rendered.test.tsx` — **Passed** |
| T16 | Panel format dispatch puts Moderator first and keeps other panel roles | `roundtableDispatch.rendered.test.tsx` — **Passed** |
| T17 | Team chat runs a take-turns review and files the answer in the team chat | `teamChat.rendered.test.tsx` — **Passed** (model script queued draft + clean JSON verdict) |
| T18 | Reviewer reply without JSON is an error, not a silent pass | `orchestrator.test.ts` — **Passed** |
| T19 | Review rounds open/close findings and check hits, and revise the draft | `orchestrator.test.ts` — **Passed** |
| T20 | Paused/interrupted team run resumes from saved steps without repeating calls | `orchestratorCheckpoint.test.ts`, `teamLedgerWiring.test.ts` — **Passed** |
| T21 | Deliverable labels (verified/unverified), checks, artifact handles and rollback confirmation | `teamRunPanel.rendered.test.tsx` — **Passed** |
| T22 | Member scope refuses unapproved tools/paths; team tool switch approves named tools | `scope.test.ts`, `teamToolsSwitch.rendered.test.tsx`, `teamApprovalTools.test.ts` — **Passed** |

### Windows (T23–T31)

| # | Test | Evidence and status |
| --- | --- | --- |
| T23 | Email list is newest first and read returns full text for summarizing | `mailTool.test.ts` — **Passed** (host bridge faked; live IMAP not run) |
| T24 | Email reply draft fills address, `Re:` subject and thread links; send asks first and refuses/keeps draft on failure | `mailTool.test.ts` — **Passed** |
| T25 | No connected account gives setup steps and names the screen-control fallback | `mailTool.test.ts` — **Passed** |
| T26 | Host grants Downloads without a dialog for real, virtual, case-varied and trailing-slash paths | `desktop/test/host-grants-test.cjs` — **Passed** |
| T27 | Host refuses non-Downloads folders, Documents-like paths and `..` escapes | `host-grants-test.cjs`, `windowsDownloads.test.ts` — **Passed** |
| T28 | `resolvePath` accepts Downloads raw/virtual/file-URL paths and subfolders; refuses outside, `..`, drive-relative and non-Windows drive paths | `windowsDownloads.test.ts` — **Passed**; full `writeFile` confirmation/readback on Windows not run |
| T29 | Windows move/copy/create-folder tools confirm result and never overwrite | `fileTools.test.ts` — **Passed** |
| T30 | Screen look/click/type/window/app-launch extras validate target handles | `desktop/test/extras-test.cjs`, `screen-launch-app-test.cjs` — **Passed** |
| T31 | Protected system paths and shell approvals are refused before mutation/process start | `desktop/test/protected-paths-test.cjs`, `shell-test.cjs`, `host-grants-test.cjs` — **Passed** (Linux simulated Windows rules) |

### Android and browser (T32–T39)

| # | Test | Evidence and status |
| --- | --- | --- |
| T32 | Browser reads numbered controls, clicks/types/fills by visible words and scrolls/waits | `__tests__/unit/browser` (11 suites) — **Passed**; real WebView not run |
| T33 | Ambiguous control labels stay ambiguous and nothing is pressed | `browserMatch.test.ts` — **Passed** |
| T34 | Autofill fills profile/resume/cover-letter fields once, skips passwords, filled and file fields | `autofillPlan.test.ts` — **Passed** |
| T35 | Tap clicks once, scales screenshot coordinates, fails closed when no element is at the point | `browserTap.test.ts` — **Passed** |
| T36 | URL checks block local/private/reserved IPv4/IPv6, percent-encoded hosts and unsafe schemes | `urlSafetyHardening.test.ts` — **Passed** |
| T37 | Prompt injection on a page is treated as data and cannot order new tool calls | `promptInjectionPolicy.integration.test.ts` — **Existing** (not rerun) |
| T38 | Android agent job resumes/stops with environment notices and saved checkpoints | `androidAgentFlow.test.ts` — **Existing** (not rerun) |
| T39 | Platform tool filtering: Android/Windows get browser tools, Windows gets screen/email, plain web gets none of them | `agentMode.test.ts` — **Passed**; `browserFreedom.test.ts` — **Passed** |

### Business, leads and social calendar (T40–T46)

| # | Test | Evidence and status |
| --- | --- | --- |
| T40 | Social calendar has exact dates, right weekdays, all CSV columns, varied platform captions | `socialCalendar.test.ts` — **Passed** |
| T41 | Given brand voice and target audience appear in rows, notes, readable calendar and CSV | `socialCalendar.test.ts` — **Passed** (fixed this turn) |
| T42 | Saved Business Profile supplies defaults and forbidden claims stay out of the calendar | `socialCalendar.test.ts` — **Passed** |
| T43 | Social search keeps only known public social/job sites and reports failed sources | `publicLeads.test.ts`, `leadFlow.test.ts` — **Passed** |
| T44 | Public meeting minutes/agendas/RFPs from government/civic hosts become leads; non-meeting pages and non-public hosts are dropped; search failure does not hide other leads | `publicMinutes.test.ts` — **Passed** (added this turn) |
| T45 | Leads dedupe against records, queue stages, save as client/prospect/job, daily watch | `leadFlow.test.ts`, `leadQueue.test.ts`, `leadQualification.test.ts` — **Passed** |
| T46 | Business desk/profile flow and community search plan work from the Business project | `__tests__/integration/business/*`, `businessGrowth.test.ts` — **Passed** |

### Job applications (T47–T52)

| # | Test | Evidence and status |
| --- | --- | --- |
| T47 | Resume facts (roles/education) are read and resume/cover-letter writing follows them | `assistantAutoApply.test.ts`, `jobWriting.test.ts` — **Passed** |
| T48 | Search finds openings from sources, ranks them and builds an employer brief | `assistantSearchFlow.test.ts`, `assistantFullScenario.test.ts` — **Passed** |
| T49 | Auto-apply fills known contact/cover-letter fields and skips passwords, files, sensitive and filled fields | `assistantAutoApply.test.ts` — **Passed** |
| T50 | Many unknown questions are saved together with the job link and reused on the next pass | `assistantAutoApply.test.ts` — **Passed** |
| T51 | Submit happens only with active standing authorization, once, and an unconfirmed click is never pressed again | `assistantAutoApply.test.ts` — **Passed** |
| T52 | Complete search-to-interview scenario passes all Part 2 acceptance conditions | `assistantFullScenario.test.ts` — **Passed** |

### Music studio (T53–T56)

| # | Test | Evidence and status |
| --- | --- | --- |
| T53 | Compose a tune, save score/sound, start playback; fall back to built-in composer when model fails or is absent | `composerAgent.test.ts` — **Passed** |
| T54 | Model score parsing reads titles, tempo, notes, drums and instruments; drops bad lines and caps notes | `composerAgent.test.ts` — **Passed** |
| T55 | Loop check marks non-matching endings and retry can request a loop-ready version | `loopCheck.test.ts` — **Passed** (loopRetry not rerun) |
| T56 | MIDI import reads notes into the studio | `midiImport.test.ts` — **Passed**; real audio output not heard |

### Stability, efficiency and release checks (T57–T60)

| # | Test | Evidence and status |
| --- | --- | --- |
| T57 | One system prompt across providers; Limited/Balanced/Expanded/Custom profiles reduce tool/schema load | `promptComposer.test.ts`, `modelCapability.test.ts` — **Passed**; real latency not measured |
| T58 | Real-device flows: Windows host, Android phone/tablet, iOS, real Chromium/WebView, audio playback | — **Gap**: no hardware or Electron/WebView in this environment |
| T59 | Live services: web search, public minutes fetch, IMAP/SMTP mailbox, live model deep dive and job sites | — **Gap**: unit tests fake the network; nothing live was sent or submitted |
| T60 | Full build/security/dependency gate: web build, Android/iOS/Windows packaging, `security:pii`, `depcruise` | — **Gap**: not rerun this turn; earlier note records web build passed and `depcruise` failed on the existing orphan `src/integrations/hub/openapi.ts` |

## Code changes made so the tests could occur

1. Sandbox page check now exercises controls and returns `{ total, exercised, inactive }`; website verification makes inactive controls problems with one correction; `Test in sandbox` and the test bar use the multi-file site preview for HTML.
2. Coding output prompt and plan prompt are generic (no news wording); run report adds explicit `File actions` lines.
3. Teams: removed all parallel run code, fields, preset, UI and tests; added `code-deep-dive`; roundtable-dispatch teams and roundtable presets put the chair first; team chat review test uses a queued draft/verdict fake.
4. Windows: `desktop/lib/userFolders.cjs` and `dev:grantFolder` allow Downloads; `resolvePath` handles Windows drive/virtual paths and grants Download access through the host; tool descriptions and agent copy mention it.
5. Email: no-account message names the screen-control fallback; test asserts it.
6. Leads: added public meeting minutes/agendas/RFPs source with tests and `minutes` label in both lead source label maps.
7. Business calendar: added `voice` input and row/note/readable-calendar use with tests.

## Checks observed in this turn

- `npx tsc --noEmit` — passed after the final edit.
- Desktop Node tests: `host-grants-test.cjs`, `extras-test.cjs`, `protected-paths-test.cjs`, `screen-launch-app-test.cjs`, `workfolder-test.cjs`, `shell-test.cjs` — all passed.
- Coding/teams/windows/mail focused Jest suites — passed after fixes: `interactiveWebsite`, `sandboxTestRun`, `sandboxPageControls`, `runReport`, team unit/integration suites, `roundtableDispatch`, `teamDeepDive`, `teamDeepDive.rendered`, `teamChat`, `mailTool`, `agentMode`, `codingModeCopy`, `workFolderPaths`, `fileTools`, `windowsDownloads`.
- Lead suites: 6 suites / 35 tests passed.
- Business calendar + wiring + leads batch: 8 suites / 49 tests passed.
- Final broad focused batch: 41 suites / 248 tests passed after updating the old HTML preview assertion in `testInSandbox.rendered.test.tsx` (40 suites / 247 tests passed first, then the fixed suite's 5 tests passed).
- Not run: full repository Jest suite, web production build, Android/iOS/Windows builds, live network/IMAP/SMTP/model calls, and any real-device or audio check.
