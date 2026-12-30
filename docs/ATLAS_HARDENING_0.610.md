# Atlantis 0.610 hardening pass: ledger, build steps and limits

This pass covered personal data, sync, network timeouts and Round Table dispatch. It did not cover every screen. The open list below says what is left.

## Fixed

| Priority | Defect | Fix | Test |
|---|---|---|---|
| P1 | The tracked tree held a LAN IP address, local drive and user paths, an Apple team ID and upstream sponsor handles. | Removed or replaced with placeholders. `npm run security:pii` checks the tree. | `__tests__/unit/security/piiScan.test.ts` |
| P1 | A business name and a person's name were in source, tests, docs and screen text. | Renamed to neutral words; older exports still import. The scanner also reads private words from `.pii-denylist` or the `PII_DENYLIST` secret. | `__tests__/unit/learning/advisoryImport.test.ts`, `__tests__/unit/security/piiScan.test.ts` |
| P1 | Every sync made a new copy of an existing conflict copy (chats, projects, agents). | The copy's origin mark no longer changes its identity. | `__tests__/integration/sync/syncConvergence.test.ts` |
| P1 | One deletion dated more than a day ahead, from a fast clock, failed the whole sync. | Future deletion times are clamped to now. | same file |
| P1 | More than 25,000 deletions of one kind blocked sync. | The newest 25,000 are kept. | same file |
| P1 | The web app did not record deletions, because tracking started only where nearby sync runs. | Tracking starts on every platform. | `__tests__/integration/sync/exchangeFile.rendered.test.tsx` |
| P1 | Two devices with no shared network could not merge. | Encrypted exchange files in Settings, Backup: preview, then merge with the same rules as nearby sync. | same file |
| P1 | Practice clients, leads, prospects, contacts and business profiles were replaced whole by whichever device changed last. | Merged item by item, with deletions recorded in the data. Earlier records can be put back from sync conflicts. | `__tests__/integration/sync/businessMerge.rendered.test.tsx` |
| P1 | A business project edited on two devices was duplicated as a conflict copy. | Its clients, deadlines and time merge inside the one project. | same file |
| P1 | A second exchange file from a device that had not imported yours could delete items you had made. | Only items the other device really had count as shared. | same file |
| P2 | Making an invoice PDF saved over anything typed while it was written. | Only the invoiced time entries are marked, on the current record. | `__tests__/rntl/practiceScreen.rendered.test.tsx` covers the marking |
| P3 | A fee that was not an amount was dropped without saying so. | An error says the saved fee is unchanged. | none |
| P2 | GitHub, lead search, webhooks, link checks, maps, MCP sign-in and address lookups could wait with no limit. | Time limits and cancel support. | `__tests__/integration/tools/networkDeadline.test.ts` |
| P2 | A business Round Table ended in text, with no way to hand the work on. | One button opens a team run: CFO, marketing and HR agents work, the CEO agent reviews. | `__tests__/integration/tools/roundtableDispatch.rendered.test.tsx` |
| P3 | A desktop test expected the old version numbering. | Test updated. | `desktop/test/ocr-test.cjs` |

## Added

| Feature | Where | Test |
|---|---|---|
| Repeating deadlines, invoices with paid and unpaid state, and a Today tab of what is due, owed and unbilled | Practice | `__tests__/rntl/practiceToday.rendered.test.tsx` |
| Features a version cannot run are not shown; Device Information lists them and the versions that have them | Settings | `__tests__/rntl/platform/elsewhereFeatures.rendered.test.tsx` |
| "Solve a problem" and "Plan my work day" helpers | Multi-step helpers | `__tests__/integration/workflows/businessJobs.rendered.test.tsx` |
| Analysis tools: sensitivity, decisions, NPV, Delphi, critical path, linear programming, order quantity, queuing, simulation, A/B test, forecasting, clustering, classification, chi-square, regression, difference in differences, two-stage least squares | Analysis tools screen, and the `analysis` assistant tool | `__tests__/unit/analysis/methods.test.ts`, `__tests__/rntl/platform/analysisTools.rendered.test.tsx` |
| Connect the Aera books and Taxora tax programs; the Accountant categorises, answers and drafts through them | Windows, MCP tool servers | `__tests__/rntl/platform/accountingApps.rendered.test.tsx` |

## Business workspace audit

Added: project image, business records (deliverables, meetings, decisions, admin, vendors, experiments, templates), Today review with boxes chosen per window size, daily workflow quick starts, pipeline stages and filters, profile completeness, palette entries, gallery delete and reconcile fixes.

Not done from that audit:
- Campaign results are recorded as experiments by hand. Nothing reads them from a social account.
- No lead CSV import, and no board view of the pipeline.
- Desktop panes are not resizable inside the Practice screen.
- No accessibility pass with a screen reader, and no visual check on Windows or Android hardware.

## Aera and Taxora limits

- Neither program files or e-files a return. The Accountant prepares drafts, and you file.
- Aera offers no report tool, so the Accountant totals only what Aera sends it. Run official statements in Aera.
- Aera and Taxora do not pass data to each other.
- Both programs answered through the Windows host's connector code in a Linux container. It has not been run on a Windows PC or against a real set of books.
- The Windows host can mark an accounting folder as protected, but no screen sets it and the mark is lost on restart. Coding tools with shell access could open those folders.

## Open

Not done in this pass. None of these has a code change.

- Screen-by-screen audit of every route, action and state transition.
- Layout and theme redesign for phone, tablet and desktop.
- Importing skills and workflows from ChatGPT, Claude, Codex and OpenClaw.
- Client intake, retention and ad planning beyond what 0.610 already has.
- Screen or skill consolidation. No modules were merged.
- Dry-run preview exists for exchange files only.
- Git history is left as it is, by the owner's choice. Only current files are cleaned.
- No check on a physical Android device or Windows PC.

## Platform limits

- X, Facebook, Instagram and similar sites block automated reading and limit it in their terms. Signed-in channels use the local Agent-Reach tool in the Windows app. On phone and web, open the page yourself and share or paste the text into a chat.
- Nearby sync needs both devices on one network and does not run in the web app. Use an exchange file there.
- Windows screen and input control has no counterpart in the web app.

## Build and release

GitHub Actions is the supported route. A run with `publish` and `deploy` unticked is a trial and releases nothing.

| Target | Workflow | Local build |
|---|---|---|
| Web | Build Atlas web (PWA), `atlas-web.yml`. Tick `deploy` to publish from a branch. | `npm ci`, then `cd web && npm ci && npm run typecheck && npm run build` |
| Windows | Build Atlantis for Windows, `atlas-windows.yml`. Tick `publish` to release. | On Windows: `cd desktop && npm ci && npm run web && npm run llama && npm run dist` |
| Android | Build Atlantis APK, `atlas-apk.yml`. Tick `publish` to release signed APKs. | Use the workflow. It applies native patches that a plain Gradle build skips. |

Checks before a release: `npm run lint`, `npx tsc --noEmit`, `npx jest`, `npm run depcruise`, `npm run security:pii`, `cd desktop && npm test`.

## Fixed after device testing

| Report | Cause | Fix |
|---|---|---|
| A website request stopped part way | Tool call text is hidden, so the stall watchdog saw no progress | Every token counts as progress; the LiteRT runtime gets a longer silent allowance |
| One chat listed as several agent jobs, rows did not open it | Each turn left its own paused job | A new turn closes the earlier paused one; Home shows one row per chat |
| "No internet" on mobile data | Only the Wi-Fi address was checked | Android's active network is asked first |
| Three running signals, one arrow that opened nothing | Work bar repeated the open chat; the arrow was always drawn | The bar skips the open chat; the arrow shows only with details |
| Agent mode showed four unlabeled icons | The box shrank to its icons inside the centred empty chat | The box fills the width |
| Three table copy buttons | Each format had its own button | One Copy table button and an arrow for the other formats |
| Crossword, Word search and the score editor failed to open from search | They assumed a lesson or tune had been chosen | A lesson prompt, and a blank tune |

A browser sweep opened all 166 screens at 390 and 1440 pixels wide. Screens that need a chosen item still show the error page if opened without one; no menu or search path does that. The sweep does not replace testing on a phone or a Windows PC.

A second pass pressed 1,457 controls across the 166 screens in the web build. It found one crash: opening a Survival Manual topic on web, because the picture size helper was missing. Fixed. It does not cover typing, long presses, file pickers or anything that needs a loaded model.


## Added after the first round

| Change | Test |
|---|---|
| Business team chat, fill-in templates, template upload, letters, in-app business calendar | `__tests__/rntl/platform/businessTeam.rendered.test.tsx` |
| Fix: "Lost" and "Proposal" lead stages were treated as open or uncontacted in reviews and follow-ups | full suite |
| Fix: a plain term list with words like "key" or "answer" was read as a quiz | `__tests__/unit/importSets.test.ts` |
| Agent mode is no longer offered by the web app | full suite |

Not checked on a real phone or Windows PC.
