# Hypothesis Lab (Stage 3, S3-02)

Hypothesis Lab is a local, offline-first research tool for testing one written hypothesis on user-owned data. Trading
results are **paper only**: there is no broker, order placement, leverage, margin or custody of funds anywhere in the
code. A failed hypothesis is saved and shown as a valid result.

## What is in this module

- `src/hypothesis/HypothesisLabScreen.tsx` exports `HypothesisLabScreen: React.FC<{ embedded?: boolean; projectId?: string }>`.
  It has five tabs: Protocol, Data, Test, Report and Paper test. It works standalone (with its own header and back arrow)
  and embedded (no header), with 48dp touch targets, Feather icons and plain English labels.
- `src/hypothesis/templates.ts` has starter protocols for markets/trading, macroeconomics and valuation.
- `src/hypothesis/protocol.ts` requires every protocol field (hypothesis, testable prediction, population/universe, time
  period, data sources, baseline, success criteria) before locking. Editing after a lock makes a new version with a link
  to the previous version (`revisedFrom`); old runs keep their own protocol snapshot.
- `src/hypothesis/dataset.ts` reads pasted or picked CSV files (quotes, embedded commas/newlines, doubled quotes, BOM,
  comma/semicolon/tab, missing tokens, currency, percent, accounting negatives, common date forms). It records source,
  license, as-of date, revision, retrieval time, column types, missing counts and a SHA-256 hash. XLSX is refused with a
  plain message: export as CSV first (no spreadsheet library is added).
- `src/hypothesis/math.ts` implements naive, moving average, OLS, ridge (standardized features, unpenalized intercept)
  and logistic baselines with a small Gaussian solver, residual 80% intervals, MAE/RMSE/MAPE, directional accuracy,
  interval coverage, accuracy, Brier score, calibration error and a long-only paper backtest (net return, buy-and-hold
  benchmark, max drawdown, Sharpe with a short-sample caveat, turnover, trades, costs and slippage).
- `src/hypothesis/forecast.ts` keeps time order only. Validation and holdout rows are predicted with walk-forward
  retraining over blocks using earlier rows only.
- `src/hypothesis/evaluate.ts` prepares a sorted, leak-checked series: rows released after their prediction date,
  missing release dates, future-looking feature names and 0/1 errors are refused. Missing feature/target rows are dropped
  and counted. It writes train/validation/holdout metrics, cost sensitivity, warnings (multiple testing, survivorship,
  split/dividend adjustment, macro vintages) and a reproducible manifest (data hash, config, engine version, app version,
  platform, source metadata, evaluation time). `reproduceEvaluation` re-runs the same inputs and names any difference.
- `src/hypothesis/store.ts` keeps the draft, locked protocol, dataset, saved runs (last 12), editable report drafts,
  frozen paper experiments, append-only ledger and paper schedule in AsyncStorage.
- `src/hypothesis/paperLedger.ts` freezes a model trained on training rows only, appends one forward prediction for each
  new observation whose date and availability date are on or before the run day, and appends a score only when ground
  truth is actually available on or before the scoring day. Existing events are never changed or removed. It also plans
  the once-per-day schedule: opt-in, pause/stop, single run per local day, catch-up once after missed days (even before
  the scheduled time), offline backoff, failed-run retries and DST-safe named time zones.
- `desktop/lib/paperTest.cjs` is the Windows-first scheduled runner for the same rules: fixed Task Scheduler argv with no
  shell, single-instance lock file, JSONL ledger with damaged-line tolerance after a crash mid-write, schedule file with
  backoff, pause/resume/stop task arguments and a CLI (`--config` etc). It reads a local observations/truth file prepared
  by an authorized exporter and makes no network call.
- Android and web can view ledger history, change pause/stop and run manual paper evaluations. Daily background runs are
  labelled as Windows-only.

## Wiring still needed outside this module

1. Register the route `HypothesisLab` in `src/navigation/types.ts`, `src/extraScreens.ts`, `src/platform/screenManifest.ts`,
   `src/toolsLibrary/appUtilities.tsx`, `src/search/searchIndex.ts` and the Market Research starter project quick links.
2. Import the screen: `import { HypothesisLabScreen } from '../hypothesis'`.
3. Optional Windows wiring: add IPC handlers for `paperTest.cjs` (`runPaperFile`, `buildScheduledTaskArgs`,
   `buildTaskControlArgs`) in `desktop/lib/extras.cjs` / `main.cjs` and pass the config file path. Nothing there was edited
   by this module.

## Checks run

- Unit suites: `math`, `dataset`, `protocol`, `evaluate`, `paperLedger` (42 tests).
- Integration: `hypothesisLabFlow` (7 tests) covers lock, revision, import, run, report edit, reproduce, paper freeze,
  duplicate prediction blocking, truth availability gating and append-only ledger.
- Rendered: `HypothesisLabScreen.rendered.test.tsx` (2 tests) covers the tabs and full UI flow.
- Node: `desktop/test/paper-test.cjs` covers task argv, DST, catch-up, backoff, overlap lock, damaged JSONL line and runner.
- `npx eslint src/hypothesis` exits 0 with warnings only (nested template literals).

## Not verified here

- No Android SDK, Windows PC, real model or network source: file picker behavior, real Task Scheduler registration and
  real market/macro data feeds were not run. The Windows helper is tested with Node stubs only.
- The UI was rendered in Jest tests, not viewed on a device, emulator, browser or with TalkBack/keyboard.
