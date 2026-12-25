# Atlantis current audit status (NBUG-19)

Date: 2026-12-25
Baseline commit: `a184945103045f0d0b46fc434e5eab39fe58a336` (`0.0.605` release source)
Audit source: `Atlantis_ONE_GIANT_MASTER_AUDIT_UPDATED_WITH_NEW_BUG_HUNT_2026-12-24.md`

## How to read this ledger

- The top audit section, **NEW BUG HUNT: CURRENT PRIORITY OVERRIDES** (`NBUG-01` to `NBUG-19`), and the **Part I** release order are the current work list. Historical Parts II to XI are regression references, not automatically open bugs.
- `fixed-in-source` means the code and focused tests are in the working tree. It does not mean a release build or a physical device has the change.
- The audit fixes in this ledger are **uncommitted on top of the baseline**. Existing `0.0.605` build artifacts were built before these changes. Do not call them released or shipped until a new verification and release run succeeds.
- No physical Android phone or tablet, physical Windows PC, or live external provider was available. Device-only rows stay **blocked/unverified**. No row below is device-verified.

## Current priority overrides (NBUG-01 to NBUG-19)

| ID | Finding | Status | Source evidence and focused tests | Still needed |
| --- | --- | --- | --- | --- |
| NBUG-01 | Chats New chat button missing in installed build | fixed-in-source | Visible header `New chat` action in `ChatsTopBar.tsx`; local FAB wrapper in `ChatsListScreen.tsx` now has a real 56x56 anchor. Tests cover empty, populated, search and split layouts. | Installed-build and physical-device check. |
| NBUG-02 | Channels dark-theme labels unreadable | fixed-in-source | All `ChannelsScreen.tsx` text, card, input and error colors use theme tokens; inputs are at least 48dp. Rendered dark/light tests added. | Visual check on a real device. |
| NBUG-03 | Channel credential update overwrites saved token with blank | fixed-in-source | Blank save is ignored; activation accepts an already-saved token; clear token is a separate confirmed action. Secret stays in secure storage and is never shown. Unit and rendered tests added. | Real provider connection check. |
| NBUG-04 | Roundtable forces scroll to bottom | fixed-in-source | Near-bottom follow, paused follow, Jump to latest count and safe unmount in `RoundtableScreen.tsx` + `followScroll.ts`. Unit and rendered tests added. | Physical scroll and keyboard check. |
| NBUG-05 | Home reorder moves through hidden sections | fixed-in-source | Visible-only reorder, separate hidden tray, top/bottom moves, v2 layout migration with one-time review notice, undo and reset in `homeSections.ts` and `HomeSections.tsx`. Unit and rendered tests added. | Real-device layout check. |
| NBUG-06 | Skills look runnable without scripts or dependencies | fixed-in-source | Statuses are `Ready`, `Needs setup`, `Instruction-only` and `Unavailable`; runtime adapters and exact missing dependency text are shown. Script-backed skills never appear as working integrations. Unit and rendered tests added. | Check real skill packs and a real MCP setup. |
| NBUG-07 | Aera/Taxora workspace approval bypass through shell/file tools | partial-source | Protected connected-project policy blocks broad shell, file, traversal, symlink and sqlite access and allows read/proposal MCP only. Audit records are written without secrets. Desktop and bridge tests added. | Actual Aera/Taxora MCP servers and client data were not available; run the real protected-workspace flow. |
| NBUG-08 | Model tier inferred only from filename | fixed-in-source | `modelProfile.ts` prefers manual override, GGUF metadata, measured profile, then name/file-size guess. Loaded llama metadata feeds the real generation path. Model manager has Auto/Tiny/Small/Standard controls; overrides persist. Unit and integration tests added. | Check real GGUF files and small models on device. |
| NBUG-09 | Multi-monitor and DPI coordinate verification | partial-source | Screen capture and click helpers carry display ID, origin, scale, DPI and observation ID; mixed-DPI math, negative origins, stale observations and outside-display clicks have unit tests. | Real multi-monitor Windows hardware receipts at 100%, 125%, 150% and 200% remain blocked. |
| NBUG-10 | Windows OCR local fallback provisioning | partial-source | Consent-gated provisioning contract checks a manifest, size and SHA-256, keeps a verified cache and reports offline unavailability honestly. Native handlers and tests added. | No signed OCR package is bundled. Real download, cache and OCR fallback need a package and a Windows PC. |
| NBUG-11 | Sync Conflicts hard to discover | fixed-in-source | Settings row, universal search entry, Storage entry with live count, deep link and honest empty state added. Resolution actions are unchanged and covered by rendered tests. | Real two-device conflict and resolution check. |
| NBUG-12 | Advanced regression/statistics mini app missing | fixed-in-source | New Statistics mini app with QR-based OLS, multivariable regression, missing-data policy, rank/collinearity warnings, HC3 robust errors, residuals, influence, holdout and cross-validation, plain-English interpretation, CSV/XLSX export and charts. Route, Search and Home entries added. Unit, integration and rendered tests added. | Save/share export through the native file picker on a real device. |
| NBUG-13 | Now Playing offline song recognition | not-implemented (honest flag) | `songRecognition.ts` always reports not implemented with blockers, and Music Studio shows `Song recognition: not implemented` with no microphone action. Tests prove no false entry point. | Real licensed local fingerprint catalog, matching engine and device tests are still required. |
| NBUG-14 | Integration directory missing honest account labels | fixed-in-source | Canonical MCP directory now shows No account needed, Free key, OAuth, Paid key or Local app plus terms, limits, speed, data notes and platform compatibility. Unsupported entries are hidden. Server tokens and optional GitHub token reuse use secure storage with explicit consent. Unit and rendered tests added. | Real provider login and quota checks. |
| NBUG-15 | Resume Roast lacks unified job-context intake | fixed-in-source | Intake selects a saved resume or cover letter, posting, employer URL, role level, location, pay, optional profile and dated labor-market evidence. ATS checks, grounded strengths/gaps and fact-check judge rules added. Unit and rendered tests added. | Real resume and posting review on device. |
| NBUG-16 | 155-screen real navigation and theme audit evidence | automated-static-only | `scripts/audit-screen-navigation.cjs` checks 151 registered routes and 156 screen files. Result: 0 missing mappings, 0 duplicate names, 0 text-color review candidates, 18 unmapped files; 0 routes device-verified. Route matrix regenerated. | Real navigation and theme audit with a person and device receipts remains blocked. Static results do not replace that audit. |
| NBUG-17 | Managed Windows Agent Mode end-to-end tests | partial-source | Long-run tool receipts record hashed inputs/outputs, permission re-checks, approval need, timeout and failure recovery. Unit and integration tests added. | Full managed Windows Agent Mode run on real Windows hardware remains blocked. |
| NBUG-18 | Home overwhelming; no dismiss or restore controls | fixed-in-source | Cards and sections can be hidden with Undo and restored from Customize; primary actions stay outside removable sections; edit controls are labeled AI Tool or Mini App and use accessible buttons. Unit and rendered tests added. | Visual layout check with a person. |
| NBUG-19 | No `CURRENT_STATUS.md` ledger | complete (this file) | This ledger records baseline, source state, checks, blockers and device limits. | Update after commit, release build and device runs. |

## Part I release-order coverage

| Workstream | State after this pass |
| --- | --- |
| P0 Channels dark theme and Chats New chat | Source fixed and tested; device check pending. |
| P0 Windows Agent Mode, OCR and DPI | Partial source support and tests; real Windows hardware and OCR package blocked. |
| P1 navigation, capability registry, sync conflicts, model manager and skills health | Static route audit, sync-conflict entry, model metadata/override and skill statuses added; real 155-screen navigation audit pending. |
| P1 real Aera/Taxora MCP and skills runtime | Generic protected-workspace enforcement and honest skill adapters added; real Aera/Taxora servers and real script/MCP execution were not run. |
| P2 statistics, Now Playing, resume, home and speech | Statistics, Resume Roast intake and Home customization added in source; Now Playing recognition stays explicitly not implemented; speech was not changed in this pass. |
| Final evidence gate | Not reached. No new release was built, no device receipts exist, and historical Parts II to XI were not all manually re-executed. |

## Checks observed on the working tree

- `npx tsc --noEmit -p .` — exit 0.
- ESLint on changed and new TypeScript files — 0 errors. Remaining warnings are pre-existing nested-template and bitwise warnings; desktop `.cjs` files are ignored by the app ESLint config.
- `node scripts/build-settings-index.cjs --check` — exit 0 (generated index matches).
- `node scripts/audit-screen-navigation.cjs --json` — exit 0. 151 routes (119 stack, 32 registered), 156 screen files, 0 missing mappings, 0 duplicate names, 0 text-color review candidates, 0 device-verified.
- Unit-only focused Jest run — 26 suites, 132 tests passed.
- Combined focused Jest run (all changed and new suites plus related Home, Roundtable, Skills and Channel suites) — 44 suites, 350 tests passed.
- Desktop Node tests — `connected-projects-test.cjs`, `ocr-test.cjs`, `extras-test.cjs`, `shell-test.cjs`, `shell-isolation-test.cjs`, `host-grants-test.cjs`, `workfolder-test.cjs` all passed (exit 0).

These are local, focused, and synthetic checks only. They do not prove an installed build, a real network provider, a real OCR package, a real multi-monitor setup, or an end-to-end Windows Agent Mode run.

## Device and release evidence

| Platform | Audit changes verified | Note |
| --- | --- | --- |
| Android | No | Existing `0.0.605` APK evidence predates these audit changes. No physical device run. |
| Windows | No | Existing `0.0.605` Windows preview predates these audit changes. No physical Windows PC, mixed-DPI, OCR or managed Agent Mode receipt. |
| Web / PWA | No | Existing web artifact predates these audit changes. No browser confirmation of the new screens. |
| External providers | No | No live Aera, Taxora, MCP provider or OAuth login was tested. |

## Open blockers

1. Build and verify a new candidate containing these changes. The working tree is uncommitted and no new release exists.
2. Real hardware checks: Android/Windows install, navigation and theme audit, multi-monitor DPI, OCR provisioning, managed Windows Agent Mode and two-device sync conflicts.
3. Real service checks: Aera/Taxora MCP servers, skill runtime dependencies and integration logins.
4. A signed local OCR package must exist before provisioning can be called working.
5. Offline song recognition remains not implemented until a licensed local catalog, matcher and device tests exist.
6. Historical audit chapters and older acceptance rows must still be regression-tested where they apply.
