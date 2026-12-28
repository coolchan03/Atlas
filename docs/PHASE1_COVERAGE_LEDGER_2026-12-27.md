# Phase 1 coverage ledger (2026-12-27)

Static inventory of the Atlas working tree for Phase 1 section 1.2. It does not open screens, press controls, run tools or prove a result.

## Source and command

- Branch: `feat/phase-1-reliability` (HEAD `c0fca44ea3d9993b38e988717b73ae4ccc0861f9`, plus the uncommitted Phase 1 working tree).
- Generated at: `2026-12-27T21:21:53.287Z` with:
  `node scripts/audit/runtime-inventory.cjs --out docs/release-evidence/acceptance-ledger-2026-12-27-phase1.json --csv docs/release-evidence/acceptance-ledger-2026-12-27-phase1.csv --check`
- Result: `CHECK PASS` (0 errors). Warnings are listed below.
- Files: `docs/release-evidence/acceptance-ledger-2026-12-27-phase1.csv` (4,843 rows, 41 columns) and `.json` (same data plus gaps and inventory details). The older `acceptance-ledger-2026-12-26.csv` was not changed.

The script is split into `runtime-inventory.cjs` (command and summary), `runtime-inventory-scan.cjs` (source scanners) and `runtime-inventory-csv.cjs` (ledger rows) to stay inside the repository line limit; the command and JSON/CSV output are unchanged.

## What the inventory includes

| Source | Rows / count |
|---|---|
| Route definitions (stack, registered screens, hidden settings routes) | 165 routes (185 declared manifest entries) |
| Actions inside React Native screens/components (JSX handlers + gestures) | 3,530 (3,504 JSX, 26 PanResponder) |
| Tool executors | 183 tools (75 direct handler cases, 183 declared requirements) |
| Built-in skills | 58 |
| Skill packs | 14 packs, 589 pack skills (199 reference script files); each pack skill now has its own row |
| Agent defaults (`src/stores/agentStore.ts`) | 10 (6 hidden) |
| Widgets | 23 (1 workspace host widget, 22 Home widget actions) |
| Menus, context menus and long-press shortcuts | 138 (41 Windows application-menu items, 6 main-tab long-press actions, 91 context-menu items) |
| Desktop IPC handlers | 101 (81 exposed channels) |
| Keyboard shortcuts | 32 |
| **Ledger rows** | **4,843** |

## Columns added for Phase 1

Existing 32 columns are kept in place. Nine columns are appended:

`platform_restrictions`, `entry_point`, `prerequisites`, `test_id`, `responsible_module`, `implementation`, `verification`, `last_run`, `runtime_reached`.

- `implementation` is a static check: `implemented`, `partial` (tool without a direct handler case / placeholder) or `missing` (empty or unresolved handler, unresolved screen mapping, pack skill without a body).
- `verification` is kept separate and starts as `untested` for every row; `last_run` is `NEVER`; evidence remains `NONE`; Windows, Android, web and Q1–Q3 cells remain `UNVERIFIED`.
- `platform_restrictions` is filled only where the source states it (for example Windows desktop menu items and desktop IPC channels). Everything else stays `UNVERIFIED`.
- `test_id` uses the control's `testID` when present; otherwise `UNVERIFIED`.
- `entry_point` names the route, menu path, keyboard shortcut, IPC channel or chat/tool executor.

## Implementation vs verification

| Measure | Count |
|---|---|
| Implemented (static) | 4,837 |
| Partial (static) | 0 |
| Missing (static) | 0 |
| Untested (evidence) | 4,851 |
| Passed / failed / blocked (evidence) | 0 / 0 / 0 |

An implemented row is **not** verified. No row can become `passed` from generation; a real Android, Windows or browser run must add the evidence.

## Flags raised by the ledger

- **Duplicate route mappings / missing route mappings / unresolved mappings:** 0.
- **Duplicate action IDs after the extractor fix:** 0.
- **Routes not named outside the navigator or route types (text heuristic):** 0.
- **Tools with no direct handler case:** 0. The scanner now follows `call.name.startsWith(...)` routes and imported `*_TOOL_IDS` / `*_TOOL_NAMES` sets to their spec modules, so every one of the 183 tools matches a real dispatch branch (`src/services/tools/handlers.ts`).
- **Manifest entries that are tab/alias names, not navigator routes:** 20 (existing warning, not a failure).
- **Controls wired to empty or unresolved handlers:** 0. All 9 intentional backdrop-stop handlers now call the named `keepPress` helper in `src/utils/pressGuard.ts`, with a unit test and a rendered dialog test.
- **Duplicate test IDs in one file:** 0. Each alternate layout or paired control now has its own ID (for example `artifact-save-compact`, `modal-text-advanced-toggle-litert`, `tablet-document-toggle-panes`, `call-captions-header`, `crossword-skip-empty`, `culture-finish-empty`, `home-review-dismiss-banner`, `widget-read-resume`, `image-model-item`, `litert-text-advanced-toggle`, `project-doc-preview-fullscreen`, `project-doc-text-fullscreen`), and the tests that target those branches were updated.

These flags were review targets for Phase 2 (see `docs/PHASE1_REMAINING_GAPS_TO_PHASE2_2026-12-27.md`) and are closed in the follow-up. They are not device findings.

## Runtime comparison

No runtime screen-reach trace exists for this working tree: no Android device, Windows app or browser end-to-end run was done in this environment. The JSON therefore records `runtimeReach.compared: false`, and every route has `runtime_reached: UNVERIFIED`.

The tool supports a comparison when a trace exists:

`node scripts/audit/runtime-inventory.cjs --runtime trace.json --out out.json --csv out.csv`

`trace.json` is a route-name array or `{ "visited": ["Chat", "Home"] }`. Routes in the trace get `runtime_reached: YES`; the rest get `NO`. Even then Q1–Q3, platform cells and `verification` stay `UNVERIFIED`/`untested` until evidence is recorded.

## Extractor fixes made with the ledger

- Nested JSX handlers inside an attribute (for example `FlatList renderItem`) were also attributed to the outer element; they now belong only to their own element.
- JSX handler text stopped at the first `}`, which made real arrow blocks look empty; handler text now balances braces and quotes.
- PanResponder handlers were cut at the line end and looked empty; they now read the balanced block.
- Windows menu sections were all labelled `Application`; top-level sections now come from the menu template.
- Action IDs include the column, so two controls on one line no longer collide.
- `runtimeInventory.test.ts` covers these rules, the new metadata, pack-skill rows and the runtime-trace path (9 tests).
