# Atlantis audit and fixes, 2026-12-19

This pass covered three audits: desktop and screen design, code quality and bugs, and feature realism (does a normal user request really work). Every item below was found in code. Nothing here was checked on a phone or a Windows PC unless the section says so. Checks run: focused Jest suites (15 suites, 108 tests, plus the MCP client suite after a test fix), ESLint on changed source files (0 errors, 17 warnings), `tsc --noEmit` (0 errors), and the desktop Node tests (`mcp-stdio-test.cjs`, `extras-test.cjs`).

## 1. Desktop and screen design

### Fixed

| # | Problem | Where | Fix |
|---|---------|-------|-----|
| D1 | Chat stretched to 1180dp on a wide desktop window; messages and composer were very wide | `src/screens/ChatScreen/index.tsx` | Chat column now uses `SIZES.readableColumn` (760dp) and centres |
| D2 | Workspace tabs used `flex: 1`, so two tabs became half-window-wide buttons | `src/screens/WorkspaceScreen.tsx` | Fixed 180dp tab width, `TYPOGRAPHY.body`, spacing tokens |
| D3 | Desktop Home used a 1000dp breakpoint, 26-30dp click targets, and bold title | `src/windowsHost/DesktopHomeScreen.tsx` | Uses `BREAKPOINTS.large`, `SIZES.pointerTarget` (32dp) for buttons and rows, weight removed |
| D4 | Screens drew their own header inside the Windows tab frame, duplicating the tab title and back arrow | `SettingsScreen`, `ModelsScreen`, `ToolsScreen`, `StudyScreen`, `MyModelsScreen`, `MapsScreen`, `OfflineLibraryScreen` | They read `useInWideFrame()` and hide their own title/back row in the frame; Offline Library keeps its back row while an article is open |
| D5 | 279 bold or heavier font weights in source (rule: 400 or below), plus `FONTWEIGHT_600/700` constants | 40+ files | All changed to `'400'` (or `'normal'` where the type only allows that). Design weight ratchet ceiling lowered from 280 to 0 |
| D6 | One serif heading in My Models, the only non-theme font in the app | `src/screens/MyModelsScreen.tsx` | `fontFamily: 'serif'` removed |

### Found, not fixed

| # | Problem | Where | Why not fixed |
|---|---------|-------|---------------|
| D7 | About 530 literal `fontSize` values remained instead of tokens | 155 files across screens and components | **Fixed later in this pass:** all bare numeric `fontSize` values now use `FONT_SIZE.*` from `src/constants` (the token set is a named scale from micro 9 to display5xl 84). A few outlier sizes were snapped to the nearest token (7 -> 9, 19 -> 20, 21 -> 22, 25 -> 24, 26-30 -> 28, 42 -> 36, 56/72 -> 64, 80 -> 84). Zero remain; `designTokensRatchet.test.ts` enforces the ceiling. A device visual pass is still advised. |
| D8 | About 49 screens used generated `literalStyles` (s1..sN) with their own spacing, radii and type scale | 48 `literalStyles` files plus `MyModelsScreen.tsx` (`styles.s1..s63`) | **Fixed later in this pass:** each file now has a named StyleSheet with descriptive keys, and padding/margin/gap values that matched 4/8/12/16/24/32 use `SPACING.*`. No visual values were changed apart from the snapped font tokens in D7. Zero `literalStyles` and zero generated `sN` style keys remain; `designTokensRatchet.test.ts` enforces this. A device visual pass is still advised. |
| D9 | Other legacy screens draw custom headers that may duplicate the desktop tab title (Phrases, Emergency, Survival Manual, and others not converted to `ScreenHeader`) | those screens | Same pattern as D4; the highest-traffic screens were fixed first |
| D10 | Hardcoded hex colours remain only in data/presets and are allowlisted by the design test | widget presets and swatches | Not a rule break; `noRawColours.test.ts` passes |

## 2. Code quality and bugs

### Fixed

| # | Problem | Where | Fix |
|---|---------|-------|-----|
| C1 | Agent mode offered `coding_task` but not `step_plan`, so big jobs were refused forever with "needs a plan first" | `src/services/tools/chatTools.ts` | `step_plan` added to `AGENT_MODE_TOOL_IDS` |
| C2 | Coder prompt and core tools named `read_file`, a hidden legacy tool the model never receives | `src/coding/codingChat.ts`, `src/coding/coderPrompt.ts`, `src/coding/coderAgent.ts` | Coder gets `manage_document` instead; prompt updated; removed dead `write_file` from the Coder agent; tests updated |
| C3 | Coder could write an HTML page but had no preview tool | `src/coding/codingChat.ts`, `src/coding/coderPrompt.ts` | `create_web_page` added to Coder core and prompt; it saves `Sites/<name>/index.html` and opens a preview |
| C4 | Off-grid mode did not stop remote MCP servers; tools stayed in the prompt and network calls could run | `src/mcp/toolExtension.ts` | Remote MCP servers are hidden and refused while off-grid; local command servers stay |
| C5 | Removing an MCP server left saved "Always allow" approvals for its tool names, so a later server with the same name inherited them | `src/stores/mcpStore.ts` | `removeServer` now clears approvals for that server's tool prefix |
| C6 | Local MCP child process could crash the Electron main process on a failed start (unhandled stdin `error`) | `desktop/lib/mcpStdio.cjs` | Added a stdin error handler that marks the child dead and rejects pending calls; added a test with a missing program |
| C7 | Telegram loop did not restart when the token was re-saved with the same bot name | `telegramStore.ts`, `TelegramScreen.tsx`, `TelegramBridgeHost.tsx` | Added `tokenVersion`, bumped on save/remove, used as restart key |
| C8 | Telegram approval message could stay without its "Answered on the computer" edit when the answer came before the send finished | `src/messaging/telegramApprovals.ts` | Entry remembers the settled text; the send `.then` edits it; unit test added |
| C9 | Telegram loop could not stop during pause or error waits (up to 60 seconds) | `src/messaging/telegramLoop.ts` | Wait now resolves at once on abort; test added |
| C10 | `keepInChat` found any chat named "Telegram", including a user's own chat, and wrote into it | `telegramStore.ts`, `telegramLoop.ts` | Tracks `keepChatId`; only reuses the chat this loop made |
| C11 | MCP SSE reader accepted any message with `result` or `error`, even a notification or another response id | `src/mcp/client.ts` | Reply must match the request id; test now includes a notification with no id |
| C12 | MCP client header comment still said local command servers were not supported | `src/mcp/client.ts` | Comment updated |
| C13 | MCP screen showed "Change token" for local command servers whose token is never sent | `src/screens/McpServersScreen.tsx` | Token control hidden for local servers |
| C14 | Fetched-text safety rule refused `coding_task` and `create_web_page`, so "read the docs, then build the page" in one turn always failed | `src/services/tools/toolGate.ts` | Local project-file writers are allowed after a web read; they still ask for approval; `write_file`/`send` rules unchanged; test added |
| C15 | Coding mode from the composer did not pass `conversationId`, so the Windows work folder, git steps and per-chat undo tagging were skipped | `src/screens/ChatScreen/codingModeSend.ts`, `src/coding/bigTaskPlan.ts` | `conversationId` passed in the direct and planned paths; test updated |

### Found, not fixed

| # | Problem | Where | Note |
|---|---------|-------|------|
| C16 | Coding chats with a project take a direct `runCodingTask` path from the composer, which skips the model tool loop (no `step_plan` tool call, no model-driven read/search/test loop); coding chats without a project use the normal tool loop | `codingModeSend.ts`, `bigTaskPlan.ts` | **Fixed:** one rule, `usesDirectCodingSend`. Every coding chat uses the normal tool loop when the model can call tools (the Coder plans, writes, tests and fixes with its tools); the direct runner is only the fallback for a model that cannot call tools. Test: `__tests__/integration/coding/codingModeSend.test.ts`. |
| C17 | `coding_task` asks for approval, then each file write asks again (double approval) | `codingTool.ts`, `deviceTools.ts` | **Fixed:** `codingWriteApproval.ts` marks one approval for the task, and the coding engine writes through `writeApprovedFile` with no second prompt. Test: `__tests__/integration/tools/codingRunApproval.test.ts`, `codingModeSend.test.ts`. On Android, `completeSmallTask` now runs on the active engine (including LiteRT), so coding tasks work with LiteRT models too. |
| C18 | `run_shell` is not in `CODING_ONLY_TOOLS`, so non-Coder chats with the command group or agent mode can still get it | `src/coding/codingChat.ts` | Prompt says only the Coder runs code; changing it affects agent mode |
| C19 | `run_code`, `run_checks`, `check_page` are classified as `write` and ask approval (once per chat) | `toolPolicy.ts` | Deliberately cautious |
| C20 | Default agents in `agentStore.ts` still list legacy ids (`read_file`, `write_file`, ...); `canonicalizeToolIds` maps them at runtime | `src/stores/agentStore.ts` | Works today; seed lists are misleading |

## 3. Feature realism

| # | Question | Result | Status |
|---|----------|--------|--------|
| F1 | "Build me a web page" through the coding agent | The Coder could write files with `coding_task`, check HTML with `check_page`, but had no file-reading tool named in its prompt and no preview tool | Fixed for C2 and C3: Coder now reads with `manage_document`, gets `create_web_page` (saves `Sites/<slug>/index.html` and opens a preview), and the prompt says when to use each. The direct-path gaps in C16 remain |
| F2 | True connector use (account sign-in, OAuth) | No connector or OAuth code exists. MCP supports static Bearer tokens only; GitHub uses a personal token; email and calendar use OS apps or drafts | **Not built** |
| F3 | Skills and plugins channel | File and zip skill packs, preview and `/name` use existed. Added `skillFromUrl` and a "Preview from address" field on the Skills screen for an https `SKILL.md`; unit and rendered tests added | URL skill install built; a full plugin system (versions, updates, registry, executable plugins) is **not built** |
| F4 | Always-on daemon or heartbeat for agent mode | Telegram has an `alwaysOn` flag with a warning while the app process lives. Scheduled tasks and Android headless reminders exist. No OS-level daemon or agent heartbeat keeps agent mode running after the app closes | **Not built** (Telegram always-on from the prior pass still stands) |
| F5 | Offline behaviour and error recovery | Off-grid mode is enforced centrally (now also for remote MCP). `OfflineNote` explains it. Chat has an offline send queue when no model is selected. No network-state banner and no automatic retry when a remote reply fails | Partly; banner/auto-retry **not built** |
| F6 | Settings polish | Settings has 11 categories, search and platform filtering (Telegram is hidden on non-Windows). Removed the duplicate hardcoded style block in Settings and tokenized the name input | Partial |
| F7 | Skills inventory for the model | Unchanged from the earlier audit note: model gets enabled skill matching, not a full inventory listing | Not changed this pass |

## 4. Optional user ideas from the last request

- Built this pass: URL install for skills (plugin channel step), full weight cleanup (design audit), and the code fixes above.
- Not built: OAuth connector sign-in, installable plugin system, OS-level daemon/heartbeat for agent mode, connectivity banner with automatic resend.

## 5. Verification limits

- No real Android phone/tablet and no Windows PC were used. Desktop layout and header changes were not viewed in a running app.
- The full Jest suite and Android/iOS native test suites were not run.
- Skill URL install was tested with a mocked network fetch only.
