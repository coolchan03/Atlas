# Runtime inventory snapshot (2026-12-26)

This is a static source snapshot for audit sections D–G. It is not acceptance evidence and does not prove that any screen, action, tool or skill works.

- Generated: 2026-12-27T00:03Z (UTC) snapshot
- Base commit observed: `5ad72c652c6001bfae374b768b89868079db26cb` with follow-up audit-fix commits on `fix/audit-nbug-updates` (snapshot generated before the last follow-up; `--check` on the final tree still passes)
- Tool: `node scripts/audit/runtime-inventory.cjs [--json] [--out file] [--csv file] [--check]`
- Full row ledger: `docs/release-evidence/acceptance-ledger-2026-12-26.csv` (32 columns; every platform and contract cell is `UNVERIFIED` or `NONE`).

## Counts

| Kind | Count | Notes |
| --- | --- | --- |
| Navigator routes | 165 | Stack and registered routes from `scripts/audit-screen-navigation.cjs`. |
| Declared screen names | 185 | `CORE_SCREENS` plus `SPECIAL` in `src/platform/screenManifest.ts`, including tab names. |
| Extracted JSX / gesture actions | 3,514 | `onPress`, `onLongPress`, `onChangeText`, `onValueChange`, `onSubmitEditing`, `onSwipe`, focus/blur and PanResponder/responder handlers. Handler text is static source, not a runtime trace. |
| Executable tool specs | 181 | `ToolDefinition`-style `id`/`name` pairs across `src`. |
| Tool dependency requirements declared | 181 | All 181 executable tool specs are declared in `src/platform/toolManifest.ts` (read through `toolAvailability.ts`). At an earlier snapshot only 29 were declared; the platform-closure change added the rest. The static `--check` now passes for tool and manifest coverage. |
| Direct tool handler cases found | 75 | Other tools dispatch through modules; the static counter is a warning, not proof of dispatch. |
| Built-in curated skills | 58 | Original thinking, writing and teaching guidance; powers the Skills screen. |
| Bundled pack skills | 589 across 14 packs | Data in `src/skills/packs/`; audited by license/security scripts and not selectable in the app. 199 pack skills reference script paths. |
| Desktop IPC handlers | 99 | Extracted from `desktop/lib/extras.cjs` and `ipcMain.handle`. Windows only. |
| Exposed desktop channels | 81 | Extracted from `desktop/preload.cjs` `inv(...)` and `ipcRenderer` calls. |
| Keyboard shortcuts | 32 | `SHORTCUTS` in `src/navigation/keyboardShortcuts.ts`. |

## Gap check at this snapshot

`node scripts/audit/runtime-inventory.cjs --check` exits 0 at the 2026-12-27T00:03Z snapshot. Earlier in this pass the same check exited 1 because 152 of 181 tools had no declared dependency requirement; the platform-closure change added `src/platform/toolManifest.ts` for every executable tool. Passing this static check still does not prove any tool works.

Warnings (reported, not counted as failures because tabs/aliases are valid screen names and some tools dispatch in their own modules):

- 20 manifest names are tabs or aliases rather than navigator routes (`AgentsTab`, `ArtifactsTab`, `BriefTab`, `ChatsTab`, `CompassTab`, `EmergencyTab`, `Home`, `HomeTab`, `LanguageTab`, `LibraryTab`, `ModelsTab`, `MoreTab`, `PhrasesTab`, `ProjectsTab`, `RecorderTab`, `Settings`, `SettingsTab`, `SurvivalTab`, `TasksTab`, `ToolsTab`).
- 106 tool ids have no direct `switch` case or top-level `call.name ===` check in `handlers.ts`; several dispatch through sibling modules. Do not read this as a handler pass.

## What the ledger marks

Every row in `docs/release-evidence/acceptance-ledger-2026-12-26.csv` carries:

- Contract cells: `q1_user_expectation`, `q2_source_and_function`, `q3_dependency_closure` = `UNVERIFIED`.
- Platform cells: `windows`, `android`, `web` = `UNVERIFIED` (Q3 must later be set to `NOT APPLICABLE` per unsupported platform during a real run, never inferred here).
- Run cells: `actual_result`, `error_result`, `cancellation`, `persistence`, `repeat_test`, `error_result`, `model_or_os`, `dependencies`, `before_state`, `after_state`, `verified_outcome` = `UNVERIFIED`; `logs`, `screenshots`, `evidence` = `NONE`.
- For source-extracted actions the row keeps the route, displayed label/testID, prop, file:line and source handler expression. State mutation, downstream tool, host capability, permissions, expected result, error, cancel, persistence and repeat test stay `UNVERIFIED` until exercised.

## Limitations

- Static extraction only. It does not open screens, press controls, run tools, render charts, invoke IPC or observe files or databases.
- Feature screenshots, real Android and Windows builds, real models, real Task Scheduler jobs, real MCP servers and browser checks were not run in this environment. No screenshot, log or visual receipt was invented.
- `docs/release-evidence/visual-evidence.json` remains empty of real receipts: 165 routes, 0 of 4,950 required platform/viewport/theme cells, 14 routes missing from the manifest. `node scripts/visual-evidence.cjs --strict` exits 1.
- Regenerate the inventory and CSV after the platform closure changes land. A passing static `--check` still does not replace the unverified runtime rows.
