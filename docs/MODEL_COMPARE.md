# Manual model comparison (Stage 3, S3-03)

`src/modelCompare/` adds a manual, offline side-by-side check of two installed local text models.

It is **not** automatic model routing. It does not pick a model, change the selected chat model, or
change any generation settings. The run loads each model in turn through the active model service with
`preserveSelection: true`, frees it after the check, and restores the previous selection.

## What it does

- Shows an honest empty state when fewer than two local text models are installed (with an optional
  `onOpenModels` callback; otherwise a plain hint to use the Models hub).
- Lets the person pick two different installed local models (same model cannot be on both sides).
- Runs five fixed fixtures with known checks, one after the other on each model:
  - short fact (Canberra)
  - arithmetic (17 × 23 = 391)
  - simple logic (yes)
  - JSON format (`status` = ok, `count` = 3)
  - structured tool call (`calculator` with `6*7`)
- Lets the person add up to three custom prompts (list cap is 8). A custom prompt with an expected
  phrase checks whole-word containment; without one it stays manual review. Open answers are never
  auto-scored.
- Measures wall time per fixture and tokens/s. Native decode speed from the engine is reported as
  measured. Without native speed, reported completion tokens over wall time are used. Without token
  counts, about 4 characters per token is used and clearly labelled `(estimate)`.
- Estimates memory from file size × the shared backend overhead multiplier (`textOverheadMultiplier`:
  1.5× CPU, 2.2× accelerated), labelled as an estimate. A native peak supplied by a runner is shown
  as measured.
- Runs the existing memory pre-check (`activeModelService.checkMemoryForModel`). A blocked model is
  not loaded at all.
- Gives each model a plain compatibility verdict from what was checked: memory blocked → incompatible;
  tight fit → compatible but tight; unsupported engine → incompatible; load or run errors mapped
  through the shared `classifyModelError` → incompatible with a clear reason (architecture/format,
  missing backend, out of memory, timeout, native crash); stopped run → cancelled; loaded with all
  runs finishing → compatible on this device. A model is never called compatible from its file name
  alone.
- Saves the newest reports on this device (plain AsyncStorage key
  `atlas-model-compare-reports-v1`, last 8, no backup scanner entry) and shows the newest on reopen.
  Reports hold model names, file names, sizes, quantization, engine, fixtures, answers, timings,
  verdicts and redacted error text. They never hold file paths, chat text or credentials.
- Copies a plain-text report through `formatComparisonReport`.

## Main files

| File | Role |
| --- | --- |
| `src/modelCompare/ModelCompareScreen.tsx` | Screen, selection state, run/cancel, saved reports, copy. Props: `{ embedded?: boolean; runner?: CompareRunner; onOpenModels?: () => void }`. |
| `src/modelCompare/CompareSetup.tsx` | Model pickers, fixture list, custom prompt form, run/stop controls. |
| `src/modelCompare/CompareEmpty.tsx` | Fewer-than-two-models empty state. |
| `src/modelCompare/CompareResults.tsx` | Side-by-side columns and paired answer cells. |
| `src/modelCompare/ModelPicker.tsx` | Installed model rows. |
| `src/modelCompare/fixtures.ts` | Built-in fixtures, prompt/token caps, custom fixture builder. |
| `src/modelCompare/scoring.ts` | Deterministic answer checks; JSON reader. |
| `src/modelCompare/metrics.ts` | Token estimate, tokens/s, RAM estimate, formatting. |
| `src/modelCompare/verdict.ts` | Compatibility verdicts, typed/redacted errors, device-only note. |
| `src/modelCompare/engine.ts` | `compareModels`: memory check, load, fixtures, stop, unload, report. |
| `src/modelCompare/runner.ts` | Real local runner wrapping active model service, llama and LiteRT. |
| `src/modelCompare/store.ts` | Save/load reports in AsyncStorage. |
| `src/modelCompare/report.ts` | Plain-text report export. |
| `src/modelCompare/models.ts` | Model facts conversion (no paths) and pair rules. |
| `src/modelCompare/types.ts` | Shared types, including the injectable `CompareRunner`. |

## Wiring still needed by the parent

1. Add `ModelCompare: undefined;` to `RootStackParamList` in `src/navigation/types.ts`.
2. Register the route in `src/extraScreens.ts`:
   `import { ModelCompareScreen } from './modelCompare';`
   `registerScreen({ name: 'ModelCompare', component: ModelCompareScreen });`
3. Add `'ModelCompare'` to `CORE_SCREENS` in `src/platform/screenManifest.ts`.
4. Add a Tools Library entry in `src/toolsLibrary/appUtilities.tsx` (suggested icon `columns`,
   title `Compare models`) so `everyToolReachable` passes.
5. Add a search destination in `src/search/searchIndex.ts` and add `'ModelCompare'` to its
   `RegisteredRoute` union.
6. Optional: from the Models hub, pass `onOpenModels={() => navigation.navigate('ModelHub')}` (or show
   the screen embedded in a tab with `embedded`). No callback is required.
7. Optional: if a settings row is added, regenerate `src/search/settingsIndex.generated.ts` with
   `node scripts/build-settings-index.cjs`.

No existing stores, services, navigation files or shared screens were edited by this work.

## Checks run

- `NODE_OPTIONS=--max-old-space-size=2048 npx jest --runInBand __tests__/unit/modelCompare __tests__/integration/modelCompare __tests__/rntl/modelCompare`
  — 4 suites, 34 tests passed.
- `npx eslint src/modelCompare __tests__/unit/modelCompare __tests__/integration/modelCompare __tests__/rntl/modelCompare`
  — exit 0, 0 errors, 0 warnings.

## Not verified and limits

- Real local models were not run on a phone, Windows PC or emulator in this work. The real runner is
  exercised only through mocks and type checks; speed, RAM and native error text from actual engines
  need a device test.
- RAM is an estimate from file size unless the engine reports a peak. Accelerated overhead is a rough
  multiplier, not a measurement.
- Compatibility verdicts describe this device and this session only. A later thermal, memory or
  backend change can give a different result.
- No live tool-call parser is exercised by the structured tool fixture: it checks the JSON shape that
  the model wrote.
- Model architecture is not read from the GGUF header here; unsupported architecture is reported only
  when the load fails with a typed error.
- Full `tsc --noEmit`, git operations and shared-file wiring were left to the parent agent as
  instructed.
