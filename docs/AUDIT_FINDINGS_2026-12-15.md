# Atlas full-app audit findings — 2026-12-15

## Scope

Reviewed the current GitHub mainline checkout across React Native app and tests, Android/iOS project files, desktop Electron security and test harness, web build and smoke path, dependency graph, npm audit reports, release workflows, document conversion and PDF ingestion, model lifecycle code, and existing user-facing security claims. The repository contains 2,277 import-graph modules and 11,449 dependency edges. This is a broad static and automated audit; it cannot establish that every feature works on every physical device, GPU, model, or file.

## Fixed in this audit branch

- Removed global React Native log suppression. It hid useful model-load and native failures.
- Fixed a logger recursion bug: if the debug-only stderr sink failed, the logger reported the failure through itself and could recurse.
- Hardened Electron file grants. Picking one file no longer grants its parent directory; folder grants and internal app-data paths now resolve symlinks and enforce canonical path boundaries. Added traversal and symlink regression cases.
- Made the Windows Stable Diffusion test harness runnable on Windows and injectable for process tests.
- Fixed a whole-repository lint issue in the podcast voice chip declaration and cleaned existing test lint issues.
- Fixed the web smoke runner's extensionless default screenshot path and made it accept the actual non-empty onboarding page title. Smoke now exits non-zero on page/console errors.
- Applied compatible npm security updates. The critical `cross-spawn` issue is cleared. Added a `tar` override for the current patched release in the web workspace.
- Corrected a false “zero dependency violations” claim. CI now checks dependency boundaries and rejects any finding beyond the 107-entry known baseline.
- Rewrote stale deferred-security notes to distinguish implemented Android features from remaining cross-platform limits.

## Confirmed findings still open

1. **Architecture debt:** 107 known dependency-cruiser findings remain. They include layering/cycle/dead-code/dependency hygiene issues. The gate prevents growth, but does not clean the existing graph. Knip reports three apparently unused source files and 363 unused exports; dynamic platform imports/test coverage make bulk deletion unsafe without feature-by-feature validation.
2. **Web initial load and offline size:** production build succeeds, but emits approximately 4.96 MB and 6.16 MB JavaScript chunks; the PWA precaches about 81 MB across 208 entries. Several static/dynamic import conflicts prevent code splitting. This is a substantial startup, storage, and update cost for a local-first app.
3. **Web dependency exposure:** `npm audit --omit=dev` still reports four high advisory instances through the `kokoro-js` / nested Transformers / `sharp` chain; npm reports no compatible fix. Do not claim the web dependency tree is vulnerability-free. Web build also warns about Node `fs`, `path`, and `crypto` imports in the voice dependency and `eval` in its ONNX runtime bundle.
4. **Root development dependencies:** after safe updates, npm reports 42 moderate and 3 high advisories; the remaining highs are in `eslint-plugin-react-compiler`'s Zod dependencies. The non-breaking fix offered by npm would require a React Native major upgrade for many moderate transitive findings. Avoid applying that upgrade without a separate compatibility migration.
5. **Platform-bound protection:** PIN-protected chats and projects rely on Android Keystore. Their UI/data lifecycle is not implemented equivalently on iOS or desktop/web. Ordinary saved chats remain plaintext at rest. Portable backup uses PBKDF2-HMAC-SHA256 plus AES-GCM (not a memory-hard KDF). Automatic end-to-end sync is not implemented.
6. **PDF extraction:** the default document path extracts text and optionally converts it to Markdown. It does not OCR PDFs in the ordinary attachment path. The knowledge/RAG page path detects scanned pages and, when a vision model is available, reads up to 300 scanned pages; pages without a vision model or beyond limits can be skipped. OCR may misread numbers and should be visibly labeled and checked.
7. **Physical-device gaps:** local Android Gradle verification is unavailable here because Java is absent. This audit did not reproduce the model test-close-launch sequence on a phone. The model service currently serializes native loads/unloads and diagnostics through the residency lock, unloads both text/image residents for diagnostics, and waits for native cleanup; regression tests and device telemetry remain necessary to prove reliability across native backends.

## Document-to-LLM recommendation

Keep normal format-aware extraction and Markdown conversion as the default: it preserves headings, tables, lists, and source structure. For PDFs, use extracted text first. If a page has no selectable text, render that page and use the vision/OCR path, clearly record which pages were OCR-read, and warn that numeric characters may be wrong. Do not replace parsed Markdown with a projector file: an mmproj is a vision adapter, not a text source. For financial reconciliation, use exact integer-cent arithmetic and explicit tie-out checks as the authority; ask the model to explain evidence and discrepancies, never to decide whether the sums balance. Existing statement processing already has a deterministic tie-out layer.

## Verification

- Desktop suite: all tests passed, including shell, Stable Diffusion, workfolder boundary, database browser, portable, voice, extras, OCR, and nearby tests.
- Web: TypeScript check, production build, and headless Chromium smoke passed; no page or console errors. Bundle/offline-size warnings remain as above.
- Dependency-cruiser: passed with 107 known findings ignored; it scanned 2,277 modules and 11,449 edges.
- Root Jest full run with two workers: **1,669 suites and 12,714 tests passed**. One Jest worker was force-exited after tests because of leaked teardown work; asynchronous React Native imports after teardown still appear in some integration logs and should be cleaned up separately. The initial three-worker run had six failures, including the Windows `/tmp` assumption in the PDF writer test. The `practiceModes.rendered` and `coding/rewindSince` suites pass on rerun; the two-worker full run is fully green.
- Root ESLint and TypeScript checks passed. Version consistency, generated settings-index freshness, and `git diff --check` passed after removing a trailing blank line from `jest.setup.ts`.
- Desktop suite: all tests passed, including shell, Stable Diffusion, workfolder boundary, database browser, portable, voice, extras, OCR, and nearby tests.
- Android Gradle suite: not run locally because no Java/JDK is installed. GitHub CI/device testing is required.
