# Atlas future work and audit handoff

Updated 2026-12-16. This is the tracked follow-up list because GitHub Issues are disabled on the repository.

## Current follow-up changes

- [x] Enable Nearby Sync in the Windows desktop host; previously the shared app service enabled it only on Android, hiding the pairing UI on Windows.
- [x] Canonicalize pairing links before calculating confirmation codes so Android and Windows agree despite URL parameter order and repeated Android IP fields.
- [x] Make Windows try every advertised local IP in an Android invitation, rather than only the first address.
- [x] Align Windows navigation and model settings with desktop capabilities: hide launcher widget tools, remove phone NPU/OpenCL choices and wording, and explain that LiteRT models are Android-only while GGUF runs through llama.cpp.
- [x] Reuse My Practice's selectable-text → Windows/Android OCR → vision-on-unresolved-tie reader for bank statements requested from chat.
- [x] Show chat document attachments as processing, ready, or failed; allow retrying failed extraction and prevent sending until every document is ready. The status and retry URI remain composer-local.
- [x] Avoid creating persistent copies of documents attached in private chats; the parser reads for the current session and the attachment points back to the selected source.
- [x] Block private chats from project assignment at creation and move time; exclude any legacy private chat's project documents, project instructions, project tools, and research libraries from generation.
- [x] Return a Markdown table preview in the chat and save the full checked CSV with `Date (MM/DD/YYYY)`, `Full bank description`, `Vendor/customer (guess)`, `Account/category (guess)`, and signed `Amount`.
- [x] Expose the Windows native menu bar and route its working chat, navigation, search, settings, and shortcut commands through the existing action registry; add a desktop menu test.
- [x] Detect the Electron/Windows host before the Android-first web shim in `currentTarget()`, so Windows-only routing and capability gates resolve correctly.
- [x] Add Windows chat document drag-and-drop through Electron's `webUtils` bridge and the existing processing, privacy, retry, and unsupported-file handling.

## Product work in progress and future phases

- Professional, responsive modernization across Android, Windows, and web is authorized and underway. The existing Windows shell already has a desktop sidebar, resizable divider, chat tabs, keyboard shortcuts, and a command palette. The first refinement exposes a native menu bar and connects its working navigation commands. A broader visual redesign, panel persistence/docking, document tabs, and multiwindow behavior remain separate phases; preserve the existing responsive layouts on phones, tablets, and foldables.
- A dedicated agentic mode that shows available abilities, lets a person assign tasks, and visibly demonstrates computer interaction. Define permissions, action approvals, allowed computer surfaces, and audit trail before building.
- My Practice as a business workspace/project: CEO/CFO/HR role chats, roundtable, lead pipeline and tracking, client/project-wide memory, and reusable defaults.
- People screen redesign around useful contacts, relationship tracking and business lead follow-up.
- Bring chat-first tools and skill discovery into the active chat. Separate hidden-by-default capabilities from user-blocked capabilities; model-visible skills should be activated by clear intent and side effects require per-action approval.
- Make file editing reviewable with a before/after diff and explicit replace confirmation. Preserve safe copy behavior until approval UX exists.
- Rework Look Up / Quick Answer into a user-invoked Circle-to-Search-style action in the active chat, with supported OS capture/share permissions.
- Simplify the tool catalog by combining related document open/read/edit actions while preserving permission and format boundaries.
- Keep game sheets out of settings and activate them only in relevant chats/projects.
- Keep Telegram bot setup and runtime Windows-only.

## Remaining audit/engineering work

- Reproduce the reported model lifecycle failure on real Windows and Android devices: test a model, close Atlas, then launch a different model. Capture logs and verify engine shutdown, process cleanup, and memory reclamation for each backend.
- Complete the Windows↔Android Nearby Sync pairing and data-transfer test on actual devices and networks. The code now addresses UI availability, confirmation-code canonicalization, and repeated IP addresses; network firewall, hotspot, sleep/resume, retries, document transfer, and merge behavior still need device verification.
- Decide whether SumoOCR Tiny improves statement OCR over existing Android ML Kit and Windows OCR. It is a small Apache-2.0 ONNX line-text reader, but has no table/layout model; benchmark it against representative statements before adding a dependency.
- Add chat integration coverage for scanned statement attachments on Android/Windows, OCR page source reporting, vision retry only when deterministic tie-out fails, and CSV/table rendering.
- Close the existing 107 dependency-cruiser baseline findings incrementally, reduce unused exports after checking dynamic imports, and improve web startup/precache size.
- Resolve the web production advisory chain if upstream-compatible dependency updates become available; keep remaining root development advisories documented.
- Revisit saved-chat encryption and protected-chat parity on Windows/iOS, and evaluate a memory-hard KDF for portable backups.
- Fix repository TypeScript check setup for Node test files missing `child_process` type declarations; this is currently a known unrelated repo-wide `tsc --noEmit` failure.
- Inspect user-visible error handling and feature wiring on physical platforms; the static/automated audit does not prove every screen/backend/model/file works on every device.
- Add document selective retrieval for large attachments and a Windows end-to-end unique-sentence attachment test. Current extraction is bounded and delivered to the model, but not selectively retrieved from the full source.

## Audited in the broad pass

- Source/import graph, tests, lint/typecheck and CI configuration.
- Android/iOS project manifests, build/release workflows, version metadata and APK build workflow.
- Windows Electron shell, filesystem grants, process launchers, desktop build workflow and test harness.
- Web production bundle, smoke run, PWA precache and dependency advisories.
- Chat tools and permission gates, file write/edit behavior, skills/mode context, model lifecycle and native load coordination.
- Document conversion, PDF text extraction, scanned-page OCR/vision and deterministic statement reconciliation.
- My Practice, People, Roundtable, Look Up/Quick Answer, Game Sheets, Telegram and platform navigation.

## Not fully audited or not verified

- No line-by-line manual review of every line in the repository; the broad pass used targeted source review, import/dependency graph analysis, tests, CI, and feature-path tracing.
- No physical-device matrix for Android/iOS/Windows hardware, every GGUF/vision projector, GPU driver, LiteRT file, or OCR quality.
- No production authentication, privacy, threat-model, or external penetration test.
- Windows version 0.0.268 build 70 is published from audit merge `2cb7f1f`; it contains the statement, platform capability, and pairing fixes, not a desktop UI redesign. Android build 580 (all four ABIs) completed and published before the ARM64-only preference was applied; a newer ARM64-only build 581 is now in progress.
