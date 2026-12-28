# Phase 2 finalization report (2026-12-27)

This report records what was built and checked in this VM for Phase 2 (sections 2.0 to 2.4), and what remains blocked. No device, native build, real browser, live provider or hardware run was done here. Nothing in this file claims a device or release pass.

## Also fixed from the same request

- **Full-screen message draft loss:** opening the full-screen composer now pins the draft so the blank-chat cleanup cannot delete the chat while the editor is open. Tests: `__tests__/integration/phase2/composeDraftSurvival.test.ts` and the ChatScreen/ChatInput suites.
- **Slow screen loading:** `AppNavigator.tsx` and `App.tsx` no longer load about 105 screens at startup. Screens load on first use through `src/navigation/lazyScreen.tsx` and `src/navigation/lazyScreens.ts`, with a small loading view. Tests: `__tests__/rntl/navigation/lazyScreen.test.tsx`, `__tests__/rntl/navigation/AppNavigator.test.tsx`.
- `__tests__/App.test.tsx` is excluded by the existing Jest `testPathIgnorePatterns` rule, so it did not run. No claim is made for it.

## What changed in Phase 2

### 2.0 Connections, MCP, API connectors, hooks and events

- Connections manager: `src/hubs/connectionsManager.ts` and `src/hubs/ConnectionsAutomationHubScreen.tsx` put each catalog item in exactly one of Installed, Available or Needs setup, show data-leaves-device, Windows-only reasons, MCP server state, and search across actions, data, agents and projects.
- MCP: `src/mcp/client.ts` adds server capability checks, cursor pagination, reconnect for reads only, abort handling and result validation. `src/mcp/callLedger.ts` adds idempotency keys, a persisted call ledger, unknown state after a timeout, and no replay of a finished write. `src/mcp/toolExtension.ts` adds stable unique names for clashing tools, project scoping and revocation checks.
- API connectors: `src/integrations/apiConnectors.ts` imports OpenAPI 3 and Swagger 2 actions disabled by default, previews REST and GraphQL calls with secret headers redacted and undeclared values dropped, and keeps templates and the Windows-only local API.
- Hooks and events: `src/extensions/eventCatalog.ts`, `webhookStore.ts` and `webhookRunner.ts` add a shared event list with versions and preflight flags, event catalog validation for rules, project scope, static targets, bounded retries, cooldowns, inbound signature verification, dedupe, redacted payloads, disable-all, failure history and recovery of only failed rules.
- Unit tests: `__tests__/unit/hubs/connectionsManager.test.ts`, `__tests__/unit/integrations/apiConnectors.test.ts`, `__tests__/unit/extensions/webhooks.test.ts`.
- Integration tests: `__tests__/integration/phase2/mcpHardening.test.ts`, `__tests__/integration/phase2/automationBookHooks.test.ts`.

### 2.1 Executable contracts for tools and skills

- Tool contracts: `src/services/tools/toolContracts.ts` gives every advertised tool an input list, required and optional tools, permissions, project scope, network and model needs, API keys, platform support, executor, output validator, recovery path and one of the seven statuses. Tests: `__tests__/unit/services/toolContracts.test.ts`, `__tests__/integration/phase2/skillToolContracts.test.ts`.
- Skill contracts: `src/skills/skillContract.ts` resolves every skill to one of Ready, Setup required, Permission required, Offline unavailable, Limited, Unsupported or Failed, with one remedy. Tests: `__tests__/unit/skills/skillContract.test.ts`.
- Shared execution: `src/skills/skillExecutor.ts` keeps run id, input, step, checkpoint, outputs, attempts, bounded retries, validated output and failure dedupe, and accepts the six entry labels (chat, agent-mode, direct-launch, scheduled-task, project-shortcut, project).

### 2.2 Minimum end-to-end fixtures

- `src/phase2/fixtureMatrix.ts` lists 12 minimum fixtures: Resume Roast, Deep research, Accountant, Coding agent, Study guide, Document analysis, Podcast and voice, Image, Call and camera, Windows email, Scheduled jobs, Dating sim (Visual Novel).
- `__tests__/integration/phase2/minimumFixtures.test.ts` runs a small real flow for 11 fixtures and checks that all named existing suites exist. `call-camera` stays blocked with its hardware reason. Every fixture also lists the hardware, native or real-service checks not run.
- Existing suites named by the matrix were checked to exist. Only the 11 fixture flows in the new test ran here; the other named suites were not all run by this pass.

### 2.3 Windows agent mode

- `src/windowsAgent/agentMode.ts` provides `AgentRunSession`: bounded outcome and scope, window observation and recheck, explicit authorization for high-impact actions, one step at a time, checkpoint after each step, restart restore, inspect-before-resume, duplicate-effect refusal and redacted activity history.
- Tests: `__tests__/unit/agentMode/windowsAgentMode.test.ts`, `__tests__/integration/phase2/windowsAgentInvoice.test.ts`. The invoice fixture reads invoices, handles a duplicate spreadsheet name, writes and reopens a sheet, drafts an email and never sends. It uses a fake desktop boundary, not a real Windows host or mail client.

### 2.4 Three book turns and delivery

- `src/book/manuscript.ts`: manuscript freeze, stable paragraph ids, chunks and coverage map.
- `src/book/writingChecklist.ts`: 14 checks (`WC-*`), pinned sources, check ids matched to the independent outline, tones and justified exceptions.
- `src/book/literaryCritic.ts`: frozen chunk read, resume without losing read chunks, coverage blockers, evidence and paragraph validation, stable finding ids.
- `src/book/bookTurns.ts`: Writer changes only stored finding ids, keeps locked passages, makes a new version only when text changes, and shows a readable diff; Final Editor rechecks, sends checklist findings to the Writer, runs at most two correction cycles, keeps old versions and leaves open issues visible.
- `src/book/bookTypeset.ts`: offline 6 by 9 PDF with mirrored margins, front matter only when supplied, contents, chapter openings, running heads, page numbers, bookmarks and metadata. It writes a temp file, validates and reopens it, compares it, then finalizes; a failed check leaves no final file and keeps or restores the temp file.
- `src/book/bookDelivery.ts`: store-only ZIP writer, EPUB 3, DOCX through existing Word parts, and Markdown, with the same temp, validate, finalize and reopen compare path.
- Tests: `__tests__/unit/book/bookTurns.test.ts`, `__tests__/unit/book/bookTypeset.test.ts`, `__tests__/integration/phase2/bookAcceptance.test.ts`.

## Checks observed in this VM

- Focused Phase 2 Jest run: **15 suites passed, 103 tests passed** (`__tests__/integration/phase2`, the 8 new Phase 2 unit test files).
- Focused rerun after the last lint edits: **6 suites passed, 48 tests passed** (lazy screen, Windows agent unit and invoice, minimum fixtures, compose draft survival, book turns).
- Touched regression run: **8 suites passed, 63 tests passed** (`mcpTools`, `hooks.integration`, `hooks`, `hubCatalog`, `hubScreens.rendered`, `AppNavigator`, `skillInChat`, `mcpCredentialGate`). `App.test.tsx` was ignored by the Jest config as noted above.
- `./node_modules/.bin/tsc --noEmit`: exit 0.
- `npx eslint .`: exit 0, **0 errors, 360 warnings** (warnings remain).
- `npm run depcruise`: exit 0, no violations.
- `node scripts/audit/runtime-inventory.cjs --check`: exit 0. It still reports 108 tools with no direct handler case, 9 controls with empty handlers, 12 duplicate test ids in one file, and runtime reach not compared. These warnings were not resolved in this pass.
- `git diff --check`: exit 0.
- `git diff -- docs/release-evidence/web.json docs/release-evidence/windows.json`: no diff; both files still match HEAD.

## Platform outcomes

| Platform | Automated logic and contract result in this VM | Real platform verification |
|---|---|---|
| Android | Jest unit, integration and rendered suites listed above pass. Force-offline, permission, setup and unsupported contracts are tested with runtime facts. | **BLOCKED.** No Android SDK build, emulator or phone. No APK, native Gradle check, real picker, camera, microphone, notification, background alarm or visual check. |
| Windows | Windows agent invoice, MCP, hooks and tool contract suites pass with fake boundaries. Windows-only options are shown as unsupported or Needs setup on other targets. | **BLOCKED.** No Windows desktop host, Electron build, installer, Outlook or mail client, real window control or Windows visual check. |
| Web | Jest unit, integration and rendered suites listed above pass. | **BLOCKED.** No production web build, real browser navigation, real E2E trace or visual check. |

## Visible limits kept open

- **PDF embedded fonts:** the PDF uses standard Times fonts from `pdf-lib` because `@pdf-lib/fontkit` is not a project dependency. Validation reports `fontEmbedded: false` as a warning. With `requireFontEmbedding: true`, validation fails with `fonts-not-embedded` and finalization does not run.
- **No performance data:** no cold-start, first-token, memory, long-list, cancellation-latency or recovery numbers were measured. No budget is set or invented.
- **No release evidence update:** no device, browser or Windows receipt was produced. The release evidence files were not edited.
