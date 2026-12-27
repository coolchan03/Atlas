# Stage 4 release audit, UI/UX audit and credential audit status (2026-12-26)

Branch: `fix/audit-nbug-updates` (PR #114)
Base before this pass: `c0830602ce6f711512fa86748f81564e9247c7ce`
Source commits for this pass: `017dfac25` (main Stage 4 source/release audit pass) and its follow-up audit-fix commit on this branch
Plan: `Atlantis_Staged_Implementation_Plan_2026-12-25.md` (Stage 4 items)
Build date: 2026-12-26

This record is not a release approval. It states what changed in source, what was checked on this cloud machine, and what still needs a real device, signed artifact or CI run. Device, visual and live-provider checks were not observed here.

## Stage 4 plan items

| Item | Status | What is done in source | Still needed |
| --- | --- | --- | --- |
| Real-device QA | blocked (no device) | Source fixes from the audit pass (screen, navigation, touch target, wording and credential gates) are in this commit and covered by focused tests. | Physical Android and Windows install, upgrade, fresh install, offline, TalkBack, keyboard, font scaling and theme checks. No Android device, SDK or JDK and no Windows machine are available here. |
| Model matrix (Qwen E3B, Gemma and control) | blocked (no model runs) | Model settings, model test, comparison and diagnostics source paths stay honest about unknown measurements. Existing unit and rendered tests pass. | Real GGUF models on real hardware with measured speed, memory, temperature and answer checks. No real model run was made here. |
| Data-integrity migration proof (build 644) | partial / blocked | Backup, restore, duplicate handling, stale wording and credential stores have source fixes and tests. | Install build 644 or an earlier build, upgrade to the accepted build, and prove chats, projects, skills, models and credentials survive on a real device. |
| Visual route audit | partial / blocked | Navigation duplicates are consolidated; screen copy, touch targets, theme use and labels were fixed from line-by-line and screen-by-screen code review. About, Diagnostics/Self-check and the build stamp show exact provenance or unknown. | Visual receipts do not exist. `node scripts/visual-evidence.cjs --strict` exits 1: 165 current routes, 0 of 4,950 platform/viewport/theme receipts, and 14 routes missing from the manifest (AndroidAgentMode, ConnectionsAutomation, DocumentsData, ExamMaterials, FilesFolders, HypothesisLab, KnowledgeLibrary, Learn, LearningMemory, MarketResearchStarter, ModelCompare, SyncConflict, UsageDetails, VisualNovel). No screen was visually viewed or screenshotted in a browser or on a device. |
| Release and reproducibility | source-complete (pipeline); signed artifact pending | `scripts/release/build-stamp.cjs --source-only` runs before the JS bundle in `atlas-apk.yml`, `atlas-web.yml` and both `atlas-windows.yml` jobs. Each stamp uses the exact `github.sha`, branch and run number. The app placeholder in `src/utils/buildStamp.generated.json` stays unknown; About, Diagnostics and Self-check show unknown or unverified instead of inventing a commit, signature or passing check. | Run the workflows on the accepted commit, verify the artifact SHA-256 and signature, and install the resulting artifact. Existing `0.0.605` artifacts predate this pass. |
| Integration scope | partial / blocked | Keyed tools (xAI search, GitHub), hosted remote servers, sign-in MCP servers, Telegram/channel providers and Mem0/Supermemory are blocked until their key, token or sign-in exists. Known providers show a real HTTPS get-key link. Built-in skills need no key; an imported skill that declares a secret stays off until the live store reports that key ready (GitHub token, xAI key, web-search keys or a saved remote-server key for the matching provider) and shows the key page when the key name is known. | Live provider calls, real third-party accounts and imported keyed skills with unknown vendor key names were not tested. Those stay blocked and can declare their own HTTPS `api-key-url`. |
| No feature creep | source-complete | The Skills library is curated to original thinking, writing and teaching guidance; third-party workflow packs are not selectable. Tools hold external abilities such as web search, GitHub, xAI search and MCP connectors. No new product feature was added. | None. |
| Release manifest | source / workflow only | Provenance and release manifest tooling stays in the release workflows; CI runs must use one accepted SHA for code, checks and artifacts. | Do not commit new evidence JSONs from this pass. The old uncommitted `docs/release-evidence/web.json` and `docs/release-evidence/windows.json` (`0.0.605`) remain untouched and are not evidence for this commit. |

## Audit fixes in this pass

### Skills are thinking and wording guidance

- `src/skills/library.ts` now holds 58 original skills for thinking, explaining, planning, writing and teaching. API-only, script-backed and third-party service packs are not part of the selectable library. The directory `src/skills/packs/` stays on disk only because the existing license inventory and security scripts audit those 15 files; the app does not import them.
- `src/skills/skillGate.ts` is the single activation check. A skill with `requires-secrets` or metadata env keys cannot turn on until every required key exists. Blocked skills are forced off after load, refused on activation and during v2 migration, and skipped by agent and project selectors.
- `defaultSkillRuntime()` in `skillCapabilities.ts` fills `secretStates` from the live app stores: GitHub token readiness, the xAI key, Exa/Parallel/Tavily search keys and saved remote-server keys for OpenAI, OpenRouter, Groq, Anthropic, Gemini, Google and Mistral. Tools that the current build cannot run are filtered out before skill capability checks.
- `skillGate.ts` maps the real get-key page for OpenAI, Anthropic, OpenRouter, Groq, Google Gemini, Mistral, xAI, Exa, Parallel, Tavily, GitHub, Notion, Linear and Stripe; `SkillsScreen.tsx` renders the link. `skillHealth.ts` reports the missing key state. Links are HTTPS only. `parseSkill.ts` reads the real `requires-secrets`, metadata env, license, platform, approval and `api-key-url` fields.
- The Skills screen copy states plainly that skills change how the model thinks and writes and do not add new abilities; tools do the outside work.

### Tools need their real keys

- `src/services/tools/toolCredentials.ts` centralizes key requirements. `x_search` needs an xAI key (`https://console.x.ai`); GitHub tools need a GitHub token (`https://github.com/settings/tokens`). Keyed tools are filtered out at runtime when the key is missing.
- Keyed web-search providers (Exa, Parallel, Tavily) cannot be selected without a key; the UI shows the real key page and keeps a clear fallback note. Tools Library and Tools screen switches, groups and "all" actions stay blocked without the key, with 48dp controls and clickable get-key links.
- Remote servers: any server outside the local network now requires a non-empty API key in `RemoteServerModal`, before Test Connection or Save. Known hosted providers (OpenAI, OpenRouter, Groq, Anthropic, Google Gemini, Mistral) show their matching get-key page; another public OpenAI-compatible endpoint says to use its provider's key page. The modal refuses plain `http://` for public servers. Shared logic is in `src/services/remoteServerKeys.ts`.
- MCP servers that use sign-in or a token are blocked until the sign-in or token exists (`src/services/mcp/credentialGate.ts`), and the store itself keeps a gated server switched off without contacting it (`src/stores/mcpStore.ts`). GitHub, Notion, Linear and Stripe token paths show real key pages. Mem0 and Supermemory need their key or URL; Telegram needs the bot token and bot check, and its screen states that the bridge runs only in the Windows app; channels, connection hubs and Settings show setup and get-key links. Removing a key turns the provider off and falls back to on-device behavior where available.

### UI and UX consolidation

- Duplicate Tools library entries (Documents workspace, raw Knowledge, Offline Library, Folder Helper, Learning, Teach list) are removed from the primary list; their hubs remain the single entry points. Failover servers and API keys now point at the Models hub instead of a second entry, and search points there too. Hub tabs and shared back buttons have 48dp targets; remaining Tools, MCP, Telegram and remote-server controls were raised to 48dp.
- Settings categories and search destinations point to consolidated hubs. Phone places and Tools library title are aligned.
- Screen-by-screen fixes across Stage 3 screens (Visual Novel, Hypothesis Lab, Market Research, Model Compare, Exam Materials, Agent-Reach) and chat, projects, agents, tools, models, help, artifacts, About and Diagnostics: stale state cleared, invalid inputs handled, save/delete states guarded, duplicate headings removed, honest fallback text, themed switches and 48dp touch targets. Skills and tools are described consistently.
- Agent Chat creates a real attached chat; Give task attaches the chosen agent through `startAgentChat(modelId, projectId, agentId)`. Agent editor and MCP catalog cards keep blocked skills/tools off with a reason and a key link.
- Build provenance: `buildStamp.ts` labels placeholder, source-only and unsigned builds as unverified or not signed. About and Self-check show the digest, channel, commit and checks when present and unknown when absent.

## Checks observed on this machine (2026-12-26)

- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` — exit 0.
- `npx eslint` on every existing changed/new TS/TSX/JS/CJS file (160 files) — 0 errors, 12 warnings (nested template literals and one intentional test script URL; pre-existing style). Follow-up audit-fix pass ESLint on its changed files — 0 errors, 2 warnings.
- `npm run depcruise` — exit 0, no violations (3,016 modules).
- `node scripts/build-settings-index.cjs --check` — exit 0 after regenerating `src/search/settingsIndex.generated.ts`.
- All 49 changed/new Jest suites — 49 suites, 367 tests passed (25 suites/240 tests and 24 suites/127 tests, `--runInBand`). This includes all new credential gate, skill gate, start-agent-chat, remote server, build stamp, navigation and Stage 3 tests.
- Follow-up audit-fix pass checks — `tsc --noEmit` exit 0; `depcruise` exit 0 (no violations); settings index check exit 0; 17 suites/168 tests (skills, live key-store unlock, MCP store/gate, remote server modal, tools, search, connections) and 10 suites/40 tests (Telegram, hubs, phone layouts, Tools library, web search key gate, GitHub, tool credentials) passed. This pass wires live skill secret states from real stores, filters unavailable platform tools, gates every public remote endpoint, adds Notion/Linear/Stripe key pages, enforces the MCP gate in the store, fixes Skills/Backup wording and raises remaining touch targets to 48dp.
- `node scripts/release/build-stamp.cjs` syntax check and YAML parse of the three edited workflows — exit 0.
- `node scripts/visual-evidence.cjs --strict` — exit 1 as designed (0 receipts; 14 routes absent from the manifest). No visual receipt was invented.
- `docs/release-evidence/web.json` and `docs/release-evidence/windows.json` — pre-existing modified old `0.0.605` files, left untouched and not staged.

## Not verified and still blocked

- No physical Android device and no Android SDK/JDK: Kotlin was not compiled; no APK was built here. No physical Windows PC: no installer, screen capture, OCR, Task Scheduler or MCP host run.
- No screen, modal or flow was viewed in a browser, emulator or on a device. Rendered tests check structure and actions only; contrast, spacing, font scaling, TalkBack and keyboard behavior remain open.
- No real model run, real two-device sync, real microphone, real Aera/Taxora server, real Telegram bot, real OAuth login or live provider request was made. All such tests use local stubs and fixtures.
- No signed artifact exists for this commit yet. CI on the exact committed SHA is authoritative for the full type check, full ESLint, dependency boundaries, security gate, full Jest and platform builds.
- Full Jest (2,000+ suites) was not run locally; CI Core Audit runs it. Platform workflows are manual dispatch and must be run on the accepted SHA.
