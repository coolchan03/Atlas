# Phase 2 blocked checks and remaining gaps (2026-12-27)

This file keeps every Phase 2 item that is not proven in this VM visible. "Blocked" means no hardware, native toolchain, real browser, live service or release build was available here. None of these rows counts as passed.

## Blocked in this VM

| ID | Blocked check | What exists now | What is still needed |
|---|---|---|---|
| P2-B01 | Android build and device run of all Phase 2 flows | Jest suites pass; contracts classify Android setup, permission, offline and unsupported states | Clean Android Gradle build, APK install, real picker, camera, microphone, notification, alarm and visual runs |
| P2-B02 | Windows desktop run of Windows agent mode and email | `AgentRunSession` and invoice fixture pass with a fake desktop boundary | Windows host bridge wiring, real window observation, focus recheck, spreadsheet app, mail client draft check, Electron build and installer |
| P2-B03 | Web build, real browser navigation and E2E route trace | `lazyScreen` and `AppNavigator` Jest suites pass | Production web build, browser E2E run, exported route trace, `runtime-inventory.cjs --runtime` comparison |
| P2-B04 | Live Deep Research search and provider answer | Citation, date, query and source appendix checks pass with fixed sources | Live search and provider run with recorded sources and errors |
| P2-B05 | Real book PDF font embedding | 6 by 9 PDF builds, reopens, validates, compares and finalizes with standard Times fonts; strict `requireFontEmbedding` blocks with `fonts-not-embedded` | Add or approve a font embedding library, then embed a licensed font and re-run strict validation and reopen compare |
| P2-B06 | Real book engine and visual check | Three book turns, writing checklist, PDF, EPUB, DOCX and Markdown pass with fake model at reader/writer boundary | Run with a real local model, open files in real readers and view pages on device |
| P2-B07 | Hardware fixtures: call and camera | `call-camera` row in the fixture matrix is marked blocked; unit suites exist | Device run with real camera, microphone and call audio |
| P2-B08 | Windows email real send refusal | Invoice fixture drafts an email and never sends with a fake desktop | Real Windows mail client test showing no send without explicit approval |
| P2-B09 | Native audio, image model, OCR and file pickers named in fixture limits | Fixture rows list these as blocked checks | Device runs for podcast voice, image generation, scanned PDF OCR and pickers |
| P2-B10 | Performance measurements and budgets | No measurements and no invented budgets | Run the Phase 1 measurement method on Android, Windows and web, record baselines, then set budgets |
| P2-B11 | Release evidence receipts | Release evidence files were not changed | Signed device, browser and Windows receipts against an accepted build |

## Module gaps still open in source

| ID | Gap | Current state |
|---|---|---|
| P2-G01 | Skill contract and shared executor are library modules only | `resolveSkillContract` and `executeSkillFromEntry` are tested. The live chat, agent, scheduled-task and project skill call sites still use their existing paths and do not call this executor yet. |
| P2-G02 | Tool contract status is not shown in every tool screen | `listToolContracts` and `resolveToolContract` are tested and available. Every tool and skill screen was not migrated to show the contract status and remedy. |
| P2-G03 | API connector import and preview have no new setup screen | `importOpenApi` and `previewApiAction` are tested; templates are exposed through the Connections manager. A live API connector setup flow still needs wiring and visual checks. |
| P2-G04 | Windows agent session is not used by a live Windows UI | `AgentRunSession` is exported through `src/platform/agentScope.ts` and tested. No Windows screen or host bridge calls it yet; W01 to W06 desktop work stays open. |
| P2-G05 | Book turns are not called by the live book screens | The modules and acceptance fixture are tested with a fake model. The live book UI and generation loop were not switched to these turns. |
| P2-G06 | Fixture matrix names existing suites that were not all run here | The new matrix test checks that every named file exists and runs 11 small fixture flows. It does not run the other named suites. |
| P2-G07 | `App.test.tsx` is ignored by Jest config | The file exists but the existing `testPathIgnorePatterns` excludes it. It did not run in this pass. |
| P2-G08 | Runtime inventory warnings remain | 108 tools have no direct handler case, 9 controls have empty handlers, 12 duplicate test ids are in one file, and runtime reach is not compared. |
| P2-G09 | ESLint warnings remain | `npx eslint .` exits 0 with 0 errors and 360 warnings. No claim is made that warnings are gone. |
| P2-G10 | Phase 1 gaps GAP-01 to GAP-18 still need device or CI proof | `docs/PHASE1_REMAINING_GAPS_TO_PHASE2_2026-12-27.md` still lists them. This pass did not produce device, visual, clean native build or release evidence for them. |
