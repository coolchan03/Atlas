# Readiness status — 1 January 2027, version 0.614

## Baseline and working copy

- Authoritative copy: `/workspace/chats/3e403cf3a8fbfe90fca47bd9` (Atlas/Atlantis working copy).
- Branch: `feat/designer-skills-audit-0.613`, starting HEAD `69364e81a`; `package.json` and `desktop/package.json` report version `0.614`.
- The working tree was clean at the start of this turn. All changes below are uncommitted and were not pushed.
- The GitHub remote is `https://github.com/coolchan03/Atlas.git`. Local work was not replaced with remote content, and remote branch/PR/CI state was not changed or verified live in this turn.

## Implemented in this turn

### 1. Coding Mode website workflow (P1)

Root cause fixed beyond the example prompt:

- The coding preview used a scripts-off HTML frame and opened through an external file viewer, so a generated multi-file site could not run its local CSS/JS or be checked as a rendered page.
- `create_web_page` depended on a second write approval and did not save into the coding chat's authorized workspace with an in-app checked preview.
- A failed preview was not fed back for one bounded correction.

Changes:

- Added a generated-site preview builder (`src/coding/sitePreview.ts`) that finds the HTML entry, inlines local CSS and JS, removes page CSP, reports missing local files, and checks HTML/CSS/JS structure.
- Added preview verification and opening (`src/coding/websitePreview.ts`): runtime check through the page sandbox, `verified` / `static-only` / `failed` statuses, one automatic correction path, and clear reporting when the runtime check is unavailable.
- `create_web_page` now validates HTML, writes through the authorized workspace path, consumes the coding write approval, verifies/opens the in-app preview, and reports the folder.
- `codePreview` keeps scripts off by default; generated sites opt in with scripts on. Network is allowed in the preview (CSP `default-src * data: blob:`, `connect-src *`, `img-src *`, `style-src *`, `font-src *`). Preview route and screen carry the option. See `docs/USER_CASES_100_2027-01-01.md` for the later network change across previews, hidden JS playground, Python/TypeScript engine pages, Docker sandbox runs and WebView navigation.
- Coding cancellation/Stop errors are non-retryable and failed runs keep files already written.
- Acceptance test: `__tests__/integration/coding/interactiveWebsite.test.ts` (generic control-panel fixture, no news sample in the app) covers multi-file creation, inlined CSS/JS, sandbox runtime error + one fix, dead-control correction, preview open, follow-up heading correction, missing stylesheet, preview unavailable, declined write, cancellation and malformed model output. `testInSandbox.rendered.test.tsx` and `sitePreview.test.ts` cover the test button and preview builder. See `docs/TEST_READINESS_2027-01-01.md` for later changes.

### 2. One system prompt and model capability profiles (P1)

- Added `src/services/promptComposer.ts`: ordered section composer, duplicate section/paragraph removal, single-system normalizer, final request boundary.
- Added `src/services/promptDiagnostics.ts`: private-data-safe counts only (sections, chars, tools, schema chars, approx tokens, profile, optional latency). Prompt text and secrets are never stored.
- Every model boundary now uses the finalizer: remote OpenAI message builder, local llama response/tool paths, LiteRT response/tool paths, helper engine and active-model LiteRT input. Tool guidance normalizes to one system message before augmentation.
- Chat prompt sections now flow through the composer. Tools are prioritized for coding turns before the profile limit, and a limited/tiny coding turn keeps one essential coding tool instead of losing Coding Mode.
- Added `src/services/models/modelCapability.ts` with neutral profiles **Limited**, **Balanced**, **Expanded**, **Custom**; per-model persistence and limits for tools, context budget, access and workers. Existing model tier evidence stays the automatic source; the user can override it.
- Added `CapabilityProfileSection` in Models > Performance with profile controls, Custom fields and the last-request diagnostics summary. Model rows use neutral tool-budget labels.
- Tests: `promptComposer.test.ts`, `singleSystemRequest.test.ts` (real remote request body plus llama/LiteRT formatters), `modelCapability.test.ts`, `profileLoadMeasurement.test.ts`. Existing model/provider/chat tests pass.

Deterministic load measurement for one coding request (`make a simple test website`):

| Profile | Tools | Tool schema chars | Composed system prompt chars | Approx tokens (system + history + schemas) |
| --- | ---: | ---: | ---: | ---: |
| Limited | 1 (`create_web_page`) | 430 | 244 | 177 |
| Balanced | 3 (`create_web_page`, `coding_task`, `search_code`) | 2,410 | 424 | 717 |
| Expanded | 34 relevant tools (not all tools) | 20,719 | 466 | 5,304 |

This is a deterministic fixture measurement of composition/load, not model inference latency or task success. Real-model latency and success were not measured.

### 3. Windows protected system paths (P1)

- Added trusted-host module `desktop/lib/protectedPaths.cjs` to reject protected Windows areas and ambiguous spellings: case/slash/dot/trailing-dot variants, known short aliases, env expansion, device paths, UNC, ADS and unresolved names.
- Wired enforcement into: disk file operations/grants (`diskfs.cjs`), shell refusal/path preflight and command scanner (`shell.cjs`), PowerShell helper input (`runps.cjs`), connected-project shell/file checks (`connectedProjects.cjs`), native save/database dialogs (`main.cjs`), portable update extraction/download/target (`portableUpdate.cjs`) and voice model downloads (`voicebox.cjs`).
- Added ACL/ownership/registry/service/task/privilege-escalation command blocks. Refusals happen before process start or file mutation.
- Added `desktop/test/protected-paths-test.cjs` and registered it in `desktop/package.json` test script. It covers traversal, aliases, env paths, ADS/device/UNC, shell commands, PowerShell no-spawn refusal, diskfs refusal and protected roots. Real Windows NTFS junction/AppContainer behavior was not run here.

## Prioritized remaining gap register

| Priority | Gap | Impact / modules | Acceptance needed |
| --- | --- | --- | --- |
| P1 | Real-device verification absent | Windows, Android, iOS, real Chromium; all UI flows | Record real-device/browser evidence and keep stable release blocked until recorded |
| P1 | Windows interactive agent takeover, Stop gesture, leases, live status/recovery | `src/windowsHost`, `desktop/lib/screen*`, agent surfaces | Real Windows run: watch, steer, takeover detection, Stop outside text box, scope pause, recovery |
| P1 | Android agent limits/SAF/accessibility opt-in/resume | `src/agentMode/Android*`, Android host | Real phone/tablet/foldable: rotation, process death, revoked grants, external-app return |
| P1 | Connections/Task Center/template/memory gap work from product analysis | settings, tasks, memory, templates, integrations | End-to-end workflows for status/reconnect, pause/resume/replay, secret references, templates |
| P2 | Visual review of new Models profile section not done | `CapabilityProfileSection.tsx` | Inspect at phone/tablet/Windows widths with accessibility tools |
| P2 | Actual WebView rendering/runtime of generated site preview not observed | CodePreview/WebView | Real device/browser run of a generated test website and follow-up edit |
| P2 | Real-model latency and success not measured | prompt/tool budget/profile | Measure with representative limited/balanced/expanded local and remote models |
| P2 | Desktop protected-path behavior runs only in Linux simulated tests here | Windows host | Run on real Windows host with junctions, short names, AppContainer and nested archives |
| P3 | Release evidence not updated | `release-evidence/` | Record artifacts and device runs only after actual observation |

## Feature/platform matrix (this turn)

| Area | Status | Evidence |
| --- | --- | --- |
| Coding Mode website creation, preview inlining/check, control exercise, one correction, follow-up preview | Partial (automated verified; real device unverified) | `interactiveWebsite.test.ts`, `sandboxTestRun.test.ts`, `sandboxPageControls.test.ts`, 6 site preview unit tests pass with mocked page sandbox; WebView not rendered here |
| Single system message across remote/local/LiteRT boundaries | Verified in automated tests | Composer/provider/format tests pass; no live provider/model call |
| Capability profiles and prompt diagnostics UI | Verified in component tests; visual review untested | ModelSettings/ModelHub/Atlantis rendered tests pass |
| Prompt load reduction | Measured deterministically | Table above; latency/success unmeasured |
| Windows protected-path denial | Partial (source + simulated/Nod tests pass; real Windows unverified) | Desktop full Node test suite passes including new protected-paths test |
| Windows interactive agent (Skydive-style) | Untested on hardware; existing implementation not expanded this turn | No real Windows run |
| Android agent mode | Untested on hardware; existing limits/copy not expanded this turn | No Android run |
| Connections, Task Center, Memory Hub, Templates | Not completed this turn | Listed in `PRODUCT_GAP_ANALYSIS_2027-01-01.md` |
| Release candidate/stable release | Blocked | No device/browser evidence; no release bump/publish done |

## Later changes on 1 January 2027 (after the sections above)

- Page check now presses/changes visible controls and returns `{ total, exercised, inactive }`; `websitePreview` reports inactive controls as problems with one correction; `Test in sandbox` and the coding test bar open multi-file websites through the inlined site preview.
- Coding output and plan prompts are generic; run report adds `File actions: Created/Modified <path>.` lines.
- Parallel teams removed: deleted `src/teams/workstreams.ts` and its tests, removed `mode`, `maxParallel`, `teamRole`, `parallel-workstreams` preset, runner branch, `parallelLimitForTeam` and UI controls. Added `code-deep-dive` preset; roundtable presets and dispatched teams put the chair first.
- Windows Downloads access: host `dev:grantFolder` allows Downloads without a dialog and remembers it (`desktop/lib/userFolders.cjs`); `resolvePath` accepts Windows drive/virtual paths, calls the host grant, and refuses other folders, `..` and non-Windows drive paths. Email no-account message names the `screen_look`/`screen_launch` fallback.
- Lead search adds public meeting minutes/agendas/public notices from government and civic hosts (`minutes` source); social calendar accepts and applies `voice` with the target audience.
- Full user acceptance mapping, 60 additional tests and gaps: `docs/TEST_READINESS_2027-01-01.md`.
- No commit, push or release bump was made.

## Checks run (observed)

- `npx tsc --noEmit` — passed.
- Focused Jest suites: 5 suites / 30 tests passed (site preview, interactive website, prompt composer, capability profiles, single-system request).
- Broader coding/provider suite: 62 suites / 378 tests passed.
- Model settings/chat UI suite: 9 suites / 165 tests passed.
- Preview/tool gate/tool loop/prompt suite: 10 suites / 72 tests passed.
- Desktop Node test suite: all tests passed, including new `protected-paths-test.cjs`.
- ESLint on changed TypeScript files: 0 errors after fixes.
- `npm run security:pii` — passed (no personal or local-machine data found).
- `npm run depcruise` — failed on one existing orphan module, `src/integrations/hub/openapi.ts` (not touched by this turn; 1 error, 0 warnings across 3,548 modules). Not hidden or baselined.
- Web production build and typecheck: passed after installing the locked web dependencies (`npm ci`, `npm run typecheck`, `npm run build` in `web/`); Vite built `web/dist` and the PWA service worker, with existing large-chunk warnings. Windows/Android/iOS builds and real-device checks: not available in this environment.
- Dependency boundary check: `npm run depcruise` failed on the existing orphan `src/integrations/hub/openapi.ts`; no changed file is named in the failure.
