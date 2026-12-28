# Phase 3 finalization report (2026-12-27)

This report records the Phase 3 source work done in this VM and the checks observed here. No Android device, Windows desktop host, real browser, visual review or release build was available. Nothing here is device, visual or release evidence.

## What changed

### 3.0 and 3.1 Windows desktop contract and shell behaviour

- `src/design/shell.ts`: desktop windows now use these rules:
  - 1440×900: 240px sidebar, flexible main pane and an optional 300px inspector.
  - 1024×768: the inspector hides first; the sidebar stays expanded.
  - 800×600: the sidebar collapses to an 80px icon rail and secondary actions move to overflow menus.
  - Added `overflowMenus` to the shell plan and `DESKTOP_INSPECTOR_MIN_WIDTH` / `DESKTOP_OVERFLOW_MENU_BELOW`.
- `src/design/tokens.ts`: the shared inspector default is now 300px. `src/windowsHost/savedLayouts.ts` re-exports the same constants instead of keeping its own 340px copy.
- `src/design/windowsScreenContract.ts` (new): defines the seven Windows screen contracts (Home, Chats, Projects, Agents, Artifacts, Tools, Settings) and `desktopViewport` for the 1440, 1024 and 800 viewport rules. Exported from the design barrel.
- `src/windowsHost/desktopLayout.ts`, `src/windowsHost/LayoutsSheet.tsx`: added **Reset workspace layout**. It restores pane widths, dock side, split pane and inspector, and keeps open tabs, the active tab and saved layouts.
- `src/windowsHost/workspaceTabs.ts`, `src/windowsHost/workspaceActions.ts`: **Reopen last closed tab** now skips private chats, PIN-protected chats, encrypted chats, deleted chats and missing chats, and opens the next older valid closed tab.
- `desktop/lib/windowBounds.cjs` (new), `desktop/lib/windowState.cjs`: saved window bounds are fitted to the displays that exist at launch. Removed monitors, shifted multi-monitor layouts, oversized windows and tiny windows are handled.

### 3.2 and 3.4 Styles beyond colour

- `src/theme/appearance.ts`: added four skins:
  - **Modern Windows** (Fluent): compact density, calm blue layers, light rounding and soft depth.
  - **OLED black**: true black palette, thin lines, low rounding and no shadow.
  - **Paper**: serif font, warm paper palette, spacious density and thin borders.
  - **Professional**: compact density, neutral graphite palette, subtle selection and no shadow.
- `src/theme/styleDirections.ts` (new): maps all eleven planned directions (Atlantis, 80s Terminal, Win95, Modern Windows, Material You, iMessage, Minimalist / OLED, Paper, Glass, Cyberpunk, Professional) to a real skin and records shape, type and effect traits. Exported from the theme barrel.

### 3.5 Small features and Diagnostics

- **Undo archive and move**: `src/chats/undoBulkChats.ts` (new), `src/chats/useChatSelection.ts` and `src/chats/UndoBar.tsx`. Bulk archive, unarchive and move offer an Undo bar for a few seconds. Undo restores archive state and previous project, skips deleted chats, skips private or protected chats, and never makes duplicates.
- **Settings → Diagnostics**: `src/diagnostics/diagnosticsCenter.ts`, `src/diagnostics/DiagnosticsPanel.tsx` (new), shown inside the existing Self-check screen. The Settings row is now **Diagnostics & self-check** under **Advanced & Diagnostics**.
  - Sections: model engines, tool dependencies, storage, database integrity, current memory, export checks and recent failures.
  - Shows the last successful check and a redacted preview before the Copy button.
  - Copy details include build provenance, step (`Settings > Diagnostics`), an error code based on the first problem section, and the redacted preview.
  - The preview removes tokens, API keys, emails, private paths and long numbers through the existing redaction utility.
  - A fact that cannot be read is shown as **Not checked**, never as ready.
- **Jump to source from a chat citation** already opens the cited document at its quoted passage (`CitationChips.tsx` → `DocumentPreview`). Book findings are still not wired (see gaps).
- **Reset workspace layout** is listed under 3.0 above.

### Follow-up: edit-and-resend undo and Phase 1 ledger warnings

- **Edit-and-resend warning removed:** editing a message and resending no longer shows the blocking `Alert.alert('Message changed', ...)`. `src/screens/ChatScreen/chatUndoActions.ts` snapshots the whole message tail before the edit and, after the edit succeeds, shows the existing non-blocking `UndoBar` ("Message edited"). Undo restores the old text and replies and removes any reply generated after the edit. The logic lives in `src/services/undo/chatUndo.ts`.
- **Empty backdrop handlers (GAP-04):** the 9 `onPress={() => undefined}` backdrop-stop handlers now call `keepPress` in `src/utils/pressGuard.ts`. A unit test and a rendered dialog test check that a press inside a dialog does not close it and a scrim press does.
- **Duplicate test IDs (GAP-05):** the 12 duplicate pairs now have unique IDs per layout or branch, and the tests that target those branches were updated.
- **Tool handler routes (GAP-06):** `scripts/audit/runtime-inventory-scan.cjs` now follows `call.name.startsWith(...)` routes and imported `*_TOOL_IDS` / `*_TOOL_NAMES` sets to their spec modules. All 183 tools match a real dispatch branch, so the ledger has 0 partial and 0 missing rows.

### Phase 2 items that did not change

No live UI migration was done for shared skill execution, contract status on every tool screen, API connector setup, Windows agent mode, book turns or the book editor. The PDF embedded-font block is unchanged. These remain listed in the Phase 3 gaps file and the Phase 2 gap file.

## New and changed tests

- New unit tests: `__tests__/unit/design/windowsScreenContract.test.ts`, `__tests__/unit/desktop/windowBounds.test.ts`, `__tests__/unit/theme/styleDirections.test.ts`, `__tests__/unit/chats/undoBulkChats.test.ts`, `__tests__/unit/diagnostics/diagnosticsCenter.test.ts`, `__tests__/unit/chat/chatUndoResend.test.ts`, `__tests__/unit/utils/pressGuard.test.ts`.
- New integration tests: `__tests__/integration/phase3/bulkUndo.rendered.test.tsx`, `__tests__/integration/phase3/diagnosticsPanel.test.tsx`, `__tests__/integration/phase3/reopenClosedTab.test.ts`, `__tests__/integration/chat/editAndResendUndoBar.rendered.test.tsx`, `__tests__/integration/ui/dialogInsidePress.rendered.test.tsx`.
- New desktop script check: `desktop/test/window-bounds-test.cjs`, run by `__tests__/unit/desktop/desktopScripts.test.ts`.
- Updated tests: `__tests__/unit/design/shell.test.ts`, `__tests__/unit/workspace/windowLayout.test.ts`, `__tests__/unit/windowsHost/desktopLayout.test.ts`, `__tests__/rntl/desktop/windowLayoutWire.rendered.test.tsx`.

## Checks observed in this VM

- Focused Phase 3 and touched-file Jest run: **14 suites passed, 83 tests passed**.
- Wider regression run (design, window layout, desktop scripts, windowsHost, RNTL desktop, theme, chats units, diagnostics, settings categories, capability registry, Phase 2 integration, Phase 3 integration, Self-check and duplicate-chat undo): **70 suites passed, 369 tests passed**.
- Follow-up focused run after the edit-and-resend fix, 9 handler changes, 12 test ID changes and scanner update: **20 suites passed, 261 tests passed**.
- `./node_modules/.bin/tsc --noEmit`: exit 0.
- `npx eslint .`: exit 0, **0 errors, 360 warnings**. Warnings remain and are not claimed as fixed.
- `npm run depcruise`: exit 0, no dependency violations (3128 modules, 16447 dependencies). The baseline still lists 122 stale known violations.
- `node scripts/audit/runtime-inventory.cjs --check`: exit 0. Reports 183 of 183 tools with a handler branch, 0 partial or missing ledger rows, 0 empty handlers and 0 duplicate test IDs. It still warns about 20 manifest tab/alias names, and runtime reach is not compared (no runtime trace).
- `git diff --check`: exit 0.
- `git diff --name-only -- docs/release-evidence/web.json docs/release-evidence/windows.json`: no output; both release evidence files still match HEAD.

## Platform outcomes

| Platform | Automated logic and contract result in this VM | Real platform verification |
|---|---|---|
| Android | Shared design, theme, chat undo and diagnostics logic pass in Jest. | **BLOCKED.** No Android SDK build, emulator or phone. |
| Windows | Shell plan, screen contract, window bounds, workspace reset and tabs pass with unit and rendered tests. | **BLOCKED.** No Electron build, Windows host, multiple monitors, scaled display, installer or Windows visual review. |
| Web | Shared logic and rendered panel tests pass. | **BLOCKED.** No production web build, real browser or visual review. |

## Visible limits kept open

- No real visual review, screenshots, device run, Windows desktop run, real browser run, performance measurement or release receipt.
- No commit or push was made.
