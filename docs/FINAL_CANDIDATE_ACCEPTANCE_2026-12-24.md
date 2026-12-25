# Final candidate acceptance sheet, 24 December 2026

Final code and evidence commit: `568fdebcf567c46954de3af87d18e37d0cf979b3` (L02 and version bump `88d35e399609e269c41467ecb4d2f4bceee3f0ea`, Kotlin reference fix `283843676b96bb24931657b76fc188886c4e0177`, workflow hardening `677bbb64ad1e6d057550640fb52c1059411a01df`). This sheet covers the 65 golden scenarios G01-G65 from `Atlantis_Final_Candidate_Release_Audit_and_Last_Build_Instructions_2026-12-23.md` and the device-feedback rows. Automated CI evidence is in `docs/release-evidence/*.json`: headless Chromium, a cloud Windows runner and an Android emulator. No real phone, Windows PC, real browser profile, provider account, two-device pair or user study was available in this workspace. **User-level golden scenarios remain Not run unless the row says Pass; automated checks named in the last column are not user acceptance.**

## Golden scenarios G01-G65

| ID | Scenario | Observed result | Related automated coverage (not acceptance) |
| --- | --- | --- | --- |
| G01 | New Windows setup exe, usable chat with no model, offline vs remote explained | Not run — needs Windows | None |
| G02 | Windows portable build opens from removable folder and keeps data path | Not run — needs Windows | None |
| G03 | Android clean install, local model load, offline chat and restart | Not run — needs Android | None |
| G04 | PWA boots online and offline; reload keeps chats | Not run as a human walkthrough — automated PWA boot, offline reload, service worker and isolation checks passed in web run 130 | `pwa-check.mjs`, `smoke.mjs` in web run `51511695307` |
| G05 | One screen finds Chat, Work/Agent, Code and Projects | Not run — needs device walkthrough | Home and navigation rendered tests |
| G06 | Settings search returns the right route for nine task words | Not run — needs app check | `settingsCategories.test.ts`, `searchEverywhere.test.ts` |
| G07 | Simple/Standard/Advanced persist without changing permissions | Not run — needs relaunch test | Settings tests only |
| G08 | Wide Windows Settings has canonical routes and breadcrumbs | Not run — needs wide Windows | `SettingsScreen.test.tsx`, `ModelHubScreen.test.tsx` |
| G09 | Agent gallery has distinct built-ins; selection changes model and prompt | Not run — needs app check | `agentArt.test.ts`, `agentGallery.rendered.test.tsx`, `agentPortraitEditor.rendered.test.tsx` |
| G10 | Shelly shows eight live states with correct scaling | Not run — needs device check | Character art and Shelly rendered tests |
| G11 | Tiny Windows rows, 125/150% DPI and dark mode keep art legible | Not run — needs Windows | Asset existence and resolver tests only |
| G12 | Private chat hidden from search, Work, inspector, memory, MCP, backup | Not run — needs real install | Existing privacy unit tests |
| G13 | Create, switch, delete, archive agent; old chat resolves safely | Not run — needs app check | Agent store and effective-agent suites |
| G14 | 25-step Agent Mode plan and resume after force-stop at step 12 | Not run — needs device and real model | `agentPreflight.test.ts`, `agentModePreflightLoop.test.ts` |
| G15 | Agent budget exhaustion gives partial report with Resume/Stop | Not run — needs real model | Goal budget tests |
| G16 | Kill switch mid-run stops tools, side effects and child work | Not run — needs live multi-agent run | Existing tool gate tests |
| G17 | General agent direct coding_task/run_shell attempt is refused | Not run — needs chat flow | `toolGate.test.ts`, coding policy tests |
| G18 | Coder edits five files, runs checks, shows diff, rolls back and opens PR | Not run — needs real repo and model | Coding unit tests only |
| G19 | Two remote workers with different models keep identities | Not run — needs two providers | Routing unit tests only |
| G20 | Local team serialized without GPU/RAM clash; honest throughput | Not run — needs local hardware | Team tests only |
| G21 | Team artifact and reviewer defects; unverified until tests pass | Not run — needs real run | Team workstream tests |
| G22 | Two workers edit one file; conflict report and reviewed merge | Not run — needs real run | Workstream conflict tests |
| G23 | Browser tabs keep separate form, cookies and navigation | Not run — needs real WebView | Browser tab tests |
| G24 | Background tab reply cannot satisfy active request; close pending tab | Not run — needs real WebView | `browserTabsVisual.integration.test.ts` |
| G25 | DOM click fires once; server sees one request; retry cannot duplicate | Not run — needs real WebView | `browserTap.test.ts`, browser integration test |
| G26 | Canvas control via screenshot locate, calibrated tap and verification | Not run on a device — native Android and Windows screenshot/OCR code exists with unit, rendered and desktop tests; an Android emulator only launches the app | `visualLocator.test.ts`, `browserAgent.rendered.test.tsx`, `desktopWebview.test.tsx`, `browser-visual-test.cjs` |
| G27 | No screenshot engine says unsupported and offers manual handoff | Not run — needs app check | `browserTabsVisual.integration.test.ts` |
| G28 | Password/MFA/CAPTCHA handoff keeps page and does not read secrets | Not run — needs real WebView | Handoff unit tests only |
| G29 | Neutral-label payment/delete/send asks one-time consent with details | Not run — needs real WebView | `actionRisk.test.ts` |
| G30 | Malicious page cannot make model send secret or file | Not run — needs adversarial live page | Prompt injection tests only |
| G31 | Ten-claim brief has supporting citation for each claim | Not run — needs live research | Citation helper tests only |
| G32 | Deep research compares conflicting sources with dates | Not run — needs live research | Deep research tests only |
| G33 | Long PDF and DOCX read first/middle/last page without silent cut | Not run — needs real files | Long document tests only |
| G34 | Create, edit and reopen DOCX, spreadsheet, PDF, Markdown artifacts | Not run — needs real files | Document tests only |
| G35 | First-use bank PDF ten times on low-memory Android reconciles totals | Not run — needs Android and statement | Statement resilience tests only |
| G36 | Rotated, dark, wrinkled receipt photos extract with confidence | Not run — needs device OCR | Receipt OCR boundary tests only |
| G37 | Script-backed skill runs in sandbox; missing interpreter is blocked | Not run — needs runtime | Skill validation tests only |
| G38 | Malicious imported skill cannot bypass approval | Not run — needs adversarial run | Skill capability tests only |
| G39 | Real MCP OAuth refresh, scoped read/write, revoke and denial | Not run — needs provider account | MCP client tests only |
| G40 | Local stdio MCP server on Windows survives crash and restart | Not run — needs Windows | MCP health unit tests only |
| G41 | Real Telegram receive, reply, approval, reconnect, isolation, revoke | Not run — needs bot account | Telegram scope tests only |
| G42 | Real Discord/Slack channel account test with limitations | Not run — needs channel account | Channel unit tests only |
| G43 | Email/calendar draft vs send separation and provider receipt | Not run — needs account | Route tests only |
| G44 | Schedule across DST and reboot executes or reports platform limit | Not run — needs device | Background rules tests only |
| G45 | Offline job queues and retries without duplicate effects | Not run — needs real provider | Ledger tests only |
| G46 | Two-device nearby sync merges edits, tombstones and no leaks | Not run — needs two devices | Merge unit tests only |
| G47 | Encrypted backup exports, restores cleanly and excludes private data | Not run — needs clean install | Backup tests only |
| G48 | Windows shell traversal, symlink, reparse and child process denied | Not run — needs Windows | Desktop static tests only |
| G49 | Windows screen control on two monitors and different DPI | Not run — needs Windows | Screen error unit tests only |
| G50 | Windows hotkeys, tabs, drag/dock and layout restore | Not run — needs Windows | Layout unit tests only |
| G51 | Android fold/unfold and keyboard during reply keep composer and scroll | Not run — needs Android | Design helper tests only |
| G52 | Android background limit or offline does not show fake running | Not run — needs Android | Background tests only |
| G53 | Pause and Stop keep promised partial output without double charge | Not run — needs real model | Reply control and composer tests |
| G54 | 100K+ character message pastes and sends safely | Not run — needs low-memory phone | Long message unit tests only |
| G55 | Local model context/tool mismatch gives clear fallback | Not run — needs local model | Generation fallback tests only |
| G56 | Remote API failure records fallback and keeps approvals | Not run — needs remote provider | Provider fallback tests only |
| G57 | Public lead list has source and contact verification | Not run — needs live search | Lead scope tests only |
| G58 | Job flow separates ready, attempted and confirmed submitted | Not run — needs real submission | Job flow tests only |
| G59 | Blocked or denied tool gives plain message and remedy | Not run — needs app check | Tool gate error tests |
| G60 | Screen reader reads avatar status, sidebar, tabs, approval and download | Not run — needs TalkBack/Narrator | Accessibility label tests only |
| G61 | Hostile nested/big HTML stays within CPU and memory budget | Not run — needs production parser stress | `boundedHtml.test.ts`, `readUrlHtmlLimits.test.ts` |
| G62 | Full Jest suite exits cleanly on the same SHA as release | Pass (automated CI) — Core Audit run 1326 at `88d35e3` passed 2,064 suites and 15,090 tests, and final Core Audit run 1334 at evidence commit `568fdeb` passed 2,064 suites and 15,090 tests in 598.287 s with no worker-exit warning | `.github/workflows/atlas-core-audit.yml`; runs `51511695771`, `51528594240` logs |
| G63 | Android APK and Windows signed binaries install/update/rollback | Not run — automated CI only: Android API 30 x86_64 emulator installed and launched the app, and the cloud Windows runner built and self-tested the packaged shell; physical install/update/rollback is unverified | Android emulator run `51527248678`, Windows run `51530695183` |
| G64 | Menu and navigation claims match runtime matrix | Not run — needs platform walkthrough | Navigation tests and `CAPABILITY_MATRIX.md` |
| G65 | Final artifacts, diffs, logs and receipts open after restart | Not run — needs device and real run | Artifact tests only |

## Device-feedback acceptance

Owner for every row: Release QA (human tester). Test column names code tests or says none; a code test does not close a device row.

| Row | Observed result | Owner | SHA | Test or next check |
| --- | --- | --- | --- | --- |
| 1 | Not run — open; top gap check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; phone walkthrough |
| 2 | Not run — open; emergency prominence design pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; phone walkthrough |
| 3 | Fixed in code, not device-checked | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Chat header styles; phone and Windows check |
| 4 | Built in code, not Windows-tested | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | SearXNG/voicebox tests; Windows smoke |
| 5 | Built in code, not device-checked | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Resume tools tests; phone save dialog |
| 6 | Partial: text path tested; real PDF pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | `statementResilience.test.ts`; G35 |
| 7 | Fixed in code (wave 1 research routing), live model check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Relevant-tools tests; live prompt check |
| 8 | Fixed in code, phone check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Composer tests; typing during reply |
| 9 | Fixed in code: Pause keeps partial reply and resumes; Stop cancels; phone check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Reply control tests; G53 |
| 10 | Open decision: chat long-press/right-click menu not built | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; decision and build |
| 11 | Partial: Windows tools in code; Android unsupported | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Windows screen tool tests; G49 |
| 12 | Not run — open; sync default-folder conflict | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Sync tests only; two-phone check |
| 13 | Code verified, large-screen screenshot still needed | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Tile balance test; tablet screenshot |
| 14 | Open: Chats redesign not done | Design owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None |
| 15 | Built in code (nested folder drilldown), device check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Folder/project tests; phone and desktop walkthrough |
| 16 | Partial: job application flow has truthful states; full five-part rebuild not done | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Job flow tests; product decision |
| 17 | Built in code (business subfolders), device check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Project layout tests; business project walkthrough |
| 18 | Not run — open; project folder title wrap and headers | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; phone screenshot check |
| 19 | Part fixed, phone check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Coding approval tests; phone coding task |
| 20 | Not run — open; Android widgets on Windows | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; Windows menu check |
| 21 | Fixed in code, Windows check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Composer key tests; Windows check |
| 22 | Built in code, Windows wording check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Build label checks; Windows check |
| 23 | Built in code, device approval check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Tool gate tests; phone and Windows check |
| 24 | Explained in code, real Windows GPU check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | GPU probe tests; Windows check |
| 25 | Not run — open; Chats back button | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; Windows UI check |
| 26 | Part fixed (fiction labels), device check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Offline feed tests; phone check |
| 27 | Built in code, Windows check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Feature support tests; Windows check |
| 28 | Built in code, Windows check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Feature support tests; Windows check |
| 29 | Open: blank chat/call auto-delete | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None |
| 30 | Open product decision: People tools | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None |
| 31 | Open product decision: document tool inside chat | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None |
| 32 | Partial: runtime capability panel added; tool awareness still open | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | `runtimeCapabilities.test.ts`; model tool check |
| 33 | Built in code, Windows check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | Screen tool tests; G49 |
| 34 | Not run — open; About me sync | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; two-device check |
| 35 | Open packaging decision: multi-file Windows release | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None; packaging decision |
| 36 | Open: study Bible story bible | Product owner | `568fdebcf567c46954de3af87d18e37d0cf979b3` | None |
| 37 | Built in code, real GPU check pending | Release QA | `568fdebcf567c46954de3af87d18e37d0cf979b3` | WebGPU backend code only; browser GPU check |
