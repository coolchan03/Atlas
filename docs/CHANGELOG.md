# Atlantis changelog

This file records what changed by version and channel. It does not claim a device, Windows or browser test unless one is listed with the entry. Per-item audit status is tracked in `docs/AUDIT_IMPLEMENTATION_2026-12-23.md`.

## Channels and release manifests

- **developer** - a local or internal build. Only the version, channel, branch, commit and build date are required. Missing tests, tested devices, changelog or rollback notes are warnings.
- **preview** - a release candidate for testing. Needs a branch, commit and changelog. Missing checks, device results or rollback notes are warnings. Failed or missing device results stay visible.
- **stable** - a release for everyone. Validation fails unless every check passes, at least one tested device has result `pass` and none has `fail`, every migration is marked tested, the changelog is filled in, and rollback notes and artifacts are present.

Make a manifest with:

```
node scripts/release-manifest.cjs --channel preview --input my-release.json
node scripts/release-manifest.cjs --channel stable --input my-release.json --out docs/release-notes.md
```

Without `--input`, the script reads the current commit, branch, package version and time, and marks every check `not run`. It never marks a test as passed by itself. Release notes from a manifest show changes, known issues, migrations, checks, tested devices and rollback.

## Version 0.0.605 (24 December 2026)

- Agents: Shelly and Cody appear in the Agents list and are restored unless the person archived them. Older saves that hid them as specialists are corrected.
- Project documents: full-screen editing and viewing for shared documents and protected read-only documents. The full-screen bar uses safe-area padding, hides the normal header, keeps a Preview/Edit toggle, and uses larger preview controls.
- Books: project actions export PDF, Word, Markdown and plain text with a title page, summary, chapter pages, section headings and subheadings. Stories export only the final published story; unfinished writing with no usable document says so plainly. A new Book preview shows title, summary, word count, chapter count, heading count and the chapter list before export.
- Projects and folders: choose a Feather icon in the edit screen; it shows in the list, project detail, project selector, preview pane and folder contents. Swipe or long press a project or folder to archive, unarchive or delete it; the project page has an Archive/Unarchive button and the Projects list has an Archived projects view with search.
- Navigation: phone and tablet main pages have an anchored New chat button that opens a fresh chat; it stays hidden on Chats, which keeps its own button, and on desktop.
- UI consistency: shared 48dp touch targets for small buttons, project rows, header and edit controls, quick starts, breadcrumbs, context links, knowledge-base rows, document preview controls, chat long-press Archive/Delete/Cancel, action sheets and sheet close controls. Project detail hard-coded spacing now uses shared spacing tokens, and the project actions and quick starts have side padding so content does not touch the screen edge.
- Tests and verification: local TypeScript, ESLint and focused Jest suites passed. CI runs, release evidence and publication results are recorded in `docs/RELEASE_0.0.605_LEDGER_2026-12-24.md`. No physical phone, tablet or Windows PC was available; visual layout and touch sizes were not viewed on a real device.

## Follow-up audit update (24 December 2026)

Version 0.0.604 fixes the next audit findings after 0.0.603 and the top user-visible findings from the 24 December new-build reaudit with screenshots. Detail is in `docs/AUDIT_2026-12-24_0.0.604.md`.

- Windows OCR probe: the sample read must contain the drawn word ATLAS in both the PowerShell probe and the host wrapper. A probe that reports success without reading the sample is now `ok: false` with a plain OCR language reason, so a silent failure cannot be reported as ready.
- Deep Research evidence: the chat path now appends the deterministic source list and citation audit to the finished assistant reply, including source links, full-page versus snippet labels, publication and retrieval dates, unknown citation numbers and uncited sources. Research date extraction now accepts only real calendar dates, including leap-year checks, and continues to later dates when an earlier candidate is invalid.
- Agent Mode consent: background, overnight or paid/costly requests now need a separate Start run confirmation. The alert shows the planned steps, no model or tool work starts until Start run is pressed, and the tool loop refuses the run without the approval in both local and remote paths.
- Chat: an open chat on Android and web has a floating New chat button above the composer. It hides while the keyboard is visible and moves the scroll-to-bottom button aside. Actions and phone action sheets scroll inside their sheet so lower rows are never clipped.
- Work center: the work list and approvals come first. Reply controls, artifacts, capability, model suitability and offline recovery sit under one collapsed Advanced details control. Model suitability now refreshes after a model switch.
- Small local models: models below 1B get no tools in ordinary chat (at most one safe explicit slash tool), models from 1B through 2B get at most three relevant tools, and full Agent Mode applies only to standard models. Tiny models get a short direct-answer note and no external or MCP tool catalogs.
- Still open or unverified: sync conflicts, Models Manager duplication, offline custom-topic feed, debate judge, Resume Roast upload, widget sizing, settings consolidation, full Windows Agent Mode W01-W06 and OCR auto-provisioning remain open. No physical phone or Windows PC was available; live Windows OCR and desktop checks, physical install/update/rollback and live research/provider checks remain unverified.
- Stable releases published from evidence commit `68a3e6642` (Core Audit run 1360 passed): web run 136 deployed to GitHub Pages with bundle `assets/index-DaeF8WNJ.js`; Windows run 184 created `atlas-windows-0.0.604-184` and replaced `atlas-windows-latest`; Android run 644 published `atlas-644` as the latest release. Evidence details are in `docs/RELEASE_0.0.604_LEDGER_2026-12-24.md`.

## Cross-platform Windows, Agent Mode and OCR audit update (24 December 2026)

Version 0.0.603 responds to `Atlantis_Deep_Cross_Platform_Windows_Agent_OCR_Final_Engineering_Audit_2026-12-24.md`. Per-item detail and open items are in `docs/AUDIT_RESPONSE_2026-12-24.md`.

- Windows OCR: added a real sample-image probe, structured `ok`/`unavailable`/`error` status in screen looks, and clear messages instead of silent failure. The default build still uses Windows OCR only; no fallback OCR engine is downloaded.
- Windows screen actions: capture follows the active window's display and records origin and physical bounds; OCR points map through them; looks get an observation id; the host rejects old observation ids, changed foreground windows and changed display layout; every screen-changing action clears the old look. Focus and window bounds now have the needed user32 declarations.
- Tools and workflows: unsupported tools and utilities are filtered from the library, search and command palette; AI Tool cards start a chat with that tool scoped to the chat; guided workflows no longer need tool switches, because their tools are added to the new chat; labels are Mini App, AI Tool, Skill and Agent; More has one Settings entry; Calculator is hidden by default for new installs; empty destination groups render nothing.
- Tests and labels: CRM tests use a frozen clock and cover 20 December, 24 December and the year end; web builds show the package version; Windows builds show `version (build N)` like Android. Physical phone and Windows PC checks, live desktop OCR and the rest of the audit's larger items remain open.
- CI runs for code commit `89cdcd252`: Core Audit run 1341 passed 2,064 suites and 15,096 tests in 780.037 s; web developer run 132 passed PWA, server backend, LLM, voice, ZIM, map, video, nearby UI and fatal-screen checks; Windows preview run 180 passed packaged shell self-tests and created prerelease `atlas-windows-0.0.603-180`; Android x86_64 test build run 639 passed its gates with identity `0.0.603 (build 639)` and artifact `Atlantis-639-x86_64.apk`; Android emulator smoke run `51639315896` installed, launched and kept MainActivity resumed (PID 5432 after 15 s, 1080x1920 screenshot, no app fatal logcat line). Evidence files for 0.0.603 are in `docs/release-evidence/`; the ledger is `docs/RELEASE_0.0.603_LEDGER_2026-12-24.md`. Stable releases from evidence commit `b8f925c1b` (Core Audit runs 1344 and 1345 passed 2,064 suites and 15,096 tests): web run 133 deployed to GitHub Pages (`assets/index-D6M7W7lu.js`); Windows run 181 created `atlas-windows-0.0.603-181` (`Atlantis for Windows 0.0.603 (build 181)`) and replaced `atlas-windows-latest`; Android run 640 published `atlas-640` (`Atlantis build 640`, app `0.0.603 (build 640)`) as the latest release. Details are in `docs/RELEASE_0.0.603_LEDGER_2026-12-24.md`.

## Final candidate audit pass (24 December 2026)

Code commits `7f95de3db76e3790a71196e27358ba180572b5d8`, `88d35e399609e269c41467ecb4d2f4bceee3f0ea`, `283843676b96bb24931657b76fc188886c4e0177` and evidence commit `568fdebcf567c46954de3af87d18e37d0cf979b3` address findings L01-L35 from `Atlantis_Final_Candidate_Release_Audit_and_Last_Build_Instructions_2026-12-23.md`. Per-finding status is in `docs/FINAL_CANDIDATE_AUDIT_2026-12-24.md`; user-level golden scenarios remain Not run except the automated G62 CI exit check, and all are listed in `docs/FINAL_CANDIDATE_ACCEPTANCE_2026-12-24.md`.

- Browser: one activation primitive in `browserTap.ts`; visual fallback rejects stale shots and needs one-time consent; tab messages are bound to tab id and epoch; switching tabs cancels pending work; risky-action consent shows a safe destination without query, fragment or credentials.
- Agent Mode and execution: deterministic preflight creates a managed goal and plan for clear multi-step requests, returns plain blockers for missing capability, and keeps one-step requests normal. A thrown irreversible side-effect step becomes `pending_reconciliation` and is not replayed after resume. Coding-only tools now require the effective Coder agent in both the tool list and runtime gate.
- HTML limits: `parseBoundedHtml` checks 2M characters, depth 64, 30k elements and 16k tag characters, removes scripts/styles/comments and reads responses with a hard ceiling. Used for `read_url` and Gemini/external history import. npm lockfile is unchanged; advisories remain triaged.
- Models and settings: one Models hub with Installed, Discover, Providers, Backup and Performance tabs; Settings keeps one Models row plus task-based shortcuts; app search finds the hub.
- Work and runtime state: persistent Work indicator on Home and Chat with task drawer actions; runtime capability panel in Help shows Available, Setup Needed, Unsupported, Temporarily Unavailable and Requires Approval from local facts.
- Art: ten Shelly states now use new generated art matching the supplied pictures (approved, warning, planning, writing, research, review, offline, sleeping, settings, desk). Offline is a separate variant, making 17 variants and 51 asset files. Eighteen built-in work, specialist and pal agents have distinct generated 256x256 portraits; the phone assistant keeps Shelly. Provenance is in `docs/SHELLY_ART_PROVENANCE.md`.
- Tests and hygiene: `jest.setup.ts` clears leftover real intervals after each test file and Core Audit warns if a worker still exits uncleanly. Added browser, preflight, reconciliation, HTML limit, Models hub, Work overview, runtime capability and art tests. Local checks: TypeScript, ESLint, generated Settings index, dependency-cruiser and focused Jest batches passed. Full Core Audit result and preview build IDs are recorded in `docs/FINAL_CANDIDATE_RELEASE_LEDGER_2026-12-24.md`.
- L02 native browser screenshot and OCR locator: Android WebView uses PixelCopy plus ML Kit text recognition, the Windows desktop guest webview uses capturePage plus Windows OCR IPC, and a shared word matcher returns screenshot-scaled tap centers; plain web iframes fail closed. L16 is fixed: Core Audit run 1334 at the evidence commit passed 2,064 suites and 15,090 tests in 598.287 s with no worker-exit warning. Truthful automated CI evidence files are in `docs/release-evidence/{web,windows,android}.json` (headless Chromium, cloud Windows runner, Android API 30 x86_64 emulator).
- Still open or unverified: physical phone and Windows PC install/update/rollback and human walkthrough checks, live OCR inside a real WebView, background/costly consent gate and 25-step kill/resume run, real device/provider/two-device checks, lockfile dependency upgrades, on-device visual review, chat context menu and one-file Windows packaging.

## Second audit pass (23 December 2026)

Findings from `Atlantis_Current_Development_Finalization_Audit_2026-12-23_v2` were reviewed against the current tree. Fixes in this pass:

- Agent Mode tool policy: agent tools are merged before the final Coder gate in `toolsForConversation`, and `runGatedTool` refuses coding-only tools for non-Coder chats with an audit entry.
- Browser tabs: `BrowserScreen` keeps a separate WebView per tab with a tab strip (show, close, new tab), and the bridge supplies real create, switch, close and active-tab methods. `BrowserTabController.ensure` accepts the host tab id.
- Visual fallback: coordinate taps are wired with screenshot-to-viewport scaling. Screenshot capture and image locating still fail closed with a clear message because the app has no native WebView capture or image locator.
- Team model routing: explicit remote agent models are routed per turn without changing the global model selection, so two remote workers with different models can run in parallel; local and shared global selections stay serialized.
- Agent Mode budget: longer bounded tool rounds for Agent Mode chats (remote 12 rounds/24 calls, local 6/12).
- Truthful capability copy: Windows and Android Agent Mode text no longer promises start-to-finish personal control, states email needs a connected mailbox and that Android cannot control other installed apps.
- Agents screen: one canonical gallery; the old `src/screens/AgentsScreen.tsx` re-exports `src/shell/AgentsScreen.tsx`.
- Docs and triage: `docs/NPM_AUDIT_TRIAGE.md` records the npm advisories; `docs/CAPABILITY_MATRIX.md` records capability status without parity claims; audit tracker, TODO and known issues updated.
- Not done: distinct built-in agent portraits, native screenshot capture/locator, real device/provider checks and the remaining verification findings listed in the tracker.

Preview releases at `822ec5be` (synced branch commit, same tree as local test-fix commit `9312b605`): Core Audit run `51462337722` (run 1308), web run `51465317905` (run 127, live bundle `assets/index-CbT6AUEp.js`), Windows run `51465317752` (run 175, pre-release `atlas-windows-0.0.601-175`) and Android run `51465317736` (run 632, pre-release `atlas-632`, arm64-v8a APK) all passed. The first Core Audit run failed on one stale `codingRunApproval` test that expected `coding_task` to run in a plain chat; the test now checks the new F04 refusal. All three releases are preview builds with passing typecheck, lint, unit and integration checks in their manifests, device tests not run, and no stable evidence file; `atlas-windows-latest` was not changed.

## Final audit pass and preview releases (23 December 2026)

Final audit fixes (commit `3604fb7c01e46ab91f3d2df0fe35da8a60761fed`) and the CI regression fixes (commit `ed263cc8ad9edb4bc6f2c4844fcf20a8725e61d3`, tree `569f7e414afc112fa5067d593db2d93891bfcc4d`) were synced to branch `freebuff/0e20c949530b4fcfbef92472` as commit `a4a9986f5358051fc28f2813f045da707e6af63c`. This documentation commit follows.

- Desktop shell: the main process now uses the exported `createGrants` factory, so the Windows shell starts and the shell-test job passes. The first preview attempt hung because `grantsLib.create` was not a function.
- Skills: the permission manifest now counts generic API use as a network permission. The skill capability and paging tests load the tool registry as the app does, so `web_search` is recognized.
- Deep Research: the integration test mocks `readPageForTool` from `webPageReader`, matching the current source.
- Search and CI tests: the generated settings search index was regenerated; the APK workflow tests pin the release manifest files, finish validation step and push publish command.
- Preview releases at `a4a9986f`:
  - Web: run `51439512393` (run 125) succeeded and deployed; https://coolchan03.github.io/Atlas/ serves bundle `assets/index-CkciWKwg.js`.
  - Windows: run `51439512456` (run 173) succeeded; pre-release `atlas-windows-0.0.601-173` has Setup, Portable, FlashDrive zip, `latest.yml` and the preview release manifest. The stable `atlas-windows-latest` tag was not changed.
  - Android: run `51439512445` (run 630) succeeded; pre-release `atlas-630` has `Atlantis-630.apk`, `Atlas-630.apk` and the preview release manifest with typecheck, lint, unit tests and integration tests passing.
  - Core Audit: run `51439512392` (run 1300) succeeded for the same commit.
- Channel limits: all three are preview builds. No real device evidence file exists, so stable stays blocked. No real phone, Windows app or browser test was run here; the Windows manifest recorded `not-run` for checks because Core Audit was still running when the Windows job read its result.

## Audit implementation wave 2 (committed `933e9acff5cd521e3aaffd528c70bf86c0718c90`, 23 December 2026)

Code changes are committed on branch `freebuff/0e20c949530b4fcfbef92472`; this changelog sync follows in a documentation commit. Focused local tests pass; real device, Windows, account and browser smoke checks remain pending. CI runs for `933e9acff5cd521e3aaffd528c70bf86c0718c90` were not observed when this entry was written.

- Dependency graph: removed all 126 new dependency violations without adding baseline exceptions; direct dependency added for `@pdf-lib/standard-fonts`; `depcruise` reports 0 violations.
- Teams: verified status now needs real executed checks or executor receipts; reviewed/unverified/draft/partial/blocked labels; per-member frozen model with local inference clamp; durable artifact files with checksum, disk diff and rollback, plus Team panel controls; team approval toggle does not pre-authorize sensitive tools.
- Execution and safety: ledger reconciliation for unknown external outcomes, idempotency tokens and no automatic replay for sends/purchases/finance writes; fail-closed encrypted output stash; explicit retention state.
- Browser and research: multi-tab tracking and visual fallback, strict browser token metadata, requirement for explicit user intent after fetched text (regex independent), scoped tool-enabled specialist delegation, truthful local OCR unavailable status, honest job submission state, lead provenance and qualification, messaging channel limitations.
- Windows: OS-enforced sandbox path and trusted folder grants, IPC guard, adversarial desktop tests (real Windows run still pending).
- Release and observability: release gate wired into Android, Windows, web and stable publish workflows with fail-closed evidence files; per-device/model performance dashboard with measured trace store, latency metric and hardware/dataset provenance; release smoke matrix expanded; web/PWA nearby smoke uses stable navigation, keeps pairing assertion and captures a failure screenshot.
- Known gaps: no real device performance samples yet (dashboard shows none), no real Windows/phone/account runs, no stable evidence JSON added, and the repaired Playwright smoke must pass in CI before publish.

## Audit implementation wave 1 (committed `95ff705e3`, 23 December 2026, branch `freebuff/0e20c949530b4fcfbef92472`)

These items were committed as `95ff705e3` and pushed to PR #113. This entry records the first audit wave; it does not claim device tests. CI at that commit failed Core Audit (126 dependency violations) and the web smoke; wave 2 above repairs those gates.


- Durable execution ledger (`src/execution/`): persisted jobs, steps, tool intents and completion receipts; restart recovery skips a side-effecting call that already succeeded; Goal Mode budgets, checkpoints, pause/resume and completion proof; per-platform background rules; large tool results saved in durable storage; paged long documents; approval wait states with idempotency keys.
- Browser tools: viewport-aware element discovery with scrolling and stable locators; cited page parts with headings, tables and links; shadow DOM and same-origin frames; authenticated bridge messages; semantic action risk; verified/inconclusive/failed outcomes; human handoff states with a visible Resume banner and `browse_resume` tool; private-address and redirect-hop checks shared with `read_url`.
- Windows native boundary: shell runs through a Job Object launcher with budgets and folder checks; shell, screen and other native actions require single-use host grants (renderer `approved` is ignored); screen tool failures return structured errors; tool audit records proposed action, approval, executed, output, changed resources and verification separately.
- Agents and teams: one effective-agent resolver for prompt, tools, skills, model and memory scope; per-agent model plan with visible fallback; searchable tool and skill pickers in the Agent editor; built-in agent promises and privacy wording corrected; Agent Lab workflows and traces; reviewable agent memory; agent delete with archive/reassign/default; action-capable roles with approval gating; parallel team workstreams with deterministic merge and conflict review; team journal checkpoints; team members use the shared native tool loop; canonical team deliverable; scoped specialist research.
- Skills, tools and research: skills labeled instructions-only or blocked with a reason; dependency graph, permission manifest and smoke test; paged skill loading; explicit web-research routing and prompt directive; nested tool schemas preserved and clear argument repairs; research breadth, logs, cross-source comparison, dates and citation checks; receipt image OCR boundary with low-confidence warnings; untrusted-content guard after fetched text.
- Product and UX work landing in parallel on the same branch (`src/workcenter/`, `src/projects/`, documents, backup, settings, diagnostics, coding, accounting, leads, jobs, MCP, long-message handling): see `docs/AUDIT_IMPLEMENTATION_2026-12-23.md` for status and tests per item.
- New tools this round: packaging report (`scripts/packaging-report.cjs`, audit E09) and release manifest/channel validation (`scripts/lib/release-manifest.cjs`, `scripts/release-manifest.cjs`, audit H26); performance budgets and regression report module (`src/services/performance/`, audit H27); research evidence citation helpers (`src/services/researchEvidence/`, audit H17); shared adapters for outcomes, permissions, task lifecycle, agent context, schema and model routing (`src/services/shared/`, audit H30); window layout rules for docked inspector, saved split pane and side-by-side projects (`src/workspace/windowLayout.ts`, audit H02).

Known gaps for this entry: no APK, desktop or web release was built; no phone, Windows or two-device test was run; Windows package sizes, R8 shrinking and device performance numbers are not measured. See `docs/KNOWN_ISSUES.md` and the tracker.

## 0.0.601 - 22 December 2026

Code state recorded in `docs/RELEASE_AUDIT_2026-12-22.md`; device, Windows and browser checks were still pending for that release.

- Themes: theme decorations for all 28 palettes using named design colours.
- Windows: screen tools send a vision screenshot; tools needing a Windows WebView are hidden on the web build; shell with modes, approval, denylist, folder limits, stop and audit; side rail, command palette, keyboard shortcuts; portable updater compares the build number; local SearXNG setup and cloned voices.
- Agents and tools: approved person tools (`ask_person`, approval gate, tool audit log, `draft_message`, calendar edit, spreadsheet tools, `work_in_steps`, `step_plan`), resume tools, book pipeline with pause/resume and Markdown export, writing project migration for old projects.
- Sync: docmanifest progress, tombstones to Trash, sync screen lists removed items, shared last-sync time, compact long chats by size, half-received files cleared.
- Stability: crash journal and native exit reasons at launch; long-message handling (tests only); `statement_to_csv` tested on text only; bug fixes in code for chat header alignment, stable composer key, Enter/Ctrl+Enter send on Windows and web, and clear GPU probe explanation for exit 3221225781.
- Tool groups with section search across chats, projects, documents, settings and tools; Health inside Self check; offline feed labels invented people and posts as fiction; wide screens fill the window; Home and Settings two-column grids balance by height.
