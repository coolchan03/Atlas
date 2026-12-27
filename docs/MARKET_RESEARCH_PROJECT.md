# Market Research starter project (Stage 3, S3-02)

Date: 2026-12-26. Branch: `fix/audit-nbug-updates`.

## What it is

One optional **Market Research** starter project with links to tools the app already has:

- **Hypothesis Lab** (route `HypothesisLab`, added by another Stage 3 worker)
- **Statistics** (route `Statistics`)
- **Data cleaning and CSV editor** (route `DocumentsData`, tab `sheet`)
- **Notebook and code sandbox** (route `CodeSandbox`; Python and TypeScript are Windows-only, JavaScript runs on Android)
- **Reports and slides** (route `Presentations`)
- **Saved research files** (route `Artifacts`, scoped to the project when known)
- **Research notes and sources** (route `KnowledgeBase` for the project, or `KnowledgeLibrary` outside one)

It reuses the existing `research` project kind. No new project kind, engine or store was added, so
`services/tools/chatTools.ts` (`PROJECT_KIND_TOOLS`) does not change. The project's instructions add the S3-02
research protocol on top of the research kind's behaviour: record the hypothesis, testable prediction, population,
period, data sources, simple baseline and success criteria before looking at results; use time-ordered splits and
walk-forward retraining with no future data; keep macro data as it was actually released; use a simple baseline first;
paper only with no broker, real order, margin or custody of funds; report out-of-sample error, directional accuracy,
calibration or interval coverage and paper trading metrics (net returns, drawdown, Sharpe with caveats, turnover and
costs); a failed hypothesis is a valid result; save the research manifest; mark uncertain or AI-written content.

## Files

- `src/marketResearch/template.ts` — pure template, stable id `market-research-starter`, instructions, protocol steps,
  protocol document text, link list and `isMarketResearchProject`.
- `src/marketResearch/starter.ts` — AsyncStorage-backed lifecycle:
  `ensureMarketResearchStarter`, `hideMarketResearchStarter`, `restoreMarketResearchStarter`,
  `isMarketResearchStarterHidden`, `readMarketResearchStarterState`, `resetMarketResearchStarter`.
  Creates the project with the stable id and writes `Research notes.md` (existing research setup file) and
  `Research protocol.md` into the project's knowledge base. Document write failures do not block project creation.
- `src/marketResearch/MarketResearchStartCard.tsx` — protocol reminder, links and a two-step hide confirm with a
  Restore button in the hidden state. Works with or without a `projectId`.
- Tests: `__tests__/unit/marketResearch/template.test.ts`,
  `__tests__/integration/marketResearch/starter.test.ts`,
  `__tests__/rntl/marketResearch/MarketResearchStartCard.rendered.test.tsx` (15 tests).

## Default offer and hide/restore rules

State key: `atlas-market-research-starter` in AsyncStorage, `{ enabled, installed, updatedAt }`. It is a per-device
preference and is not in the backup allowlist. The project itself is in the normal project store and is backed up
like other projects.

- **Never offered before:** `ensureMarketResearchStarter()` creates the project (stable id
  `market-research-starter`), writes the two starter docs, and stores `{ enabled: true, installed: true }`.
- **Already there:** returns it, unarchives it if an earlier hide archived it, and does not duplicate it or rewrite
  docs. A project with this id in a restored backup is adopted without a duplicate.
- **Hidden by the person:** `hideMarketResearchStarter()` sets `isArchived: true` and saves `{ enabled: false }`.
  Nothing is deleted: chats, files and notes stay safe. Later `ensure` calls do nothing.
- **Restore:** `restoreMarketResearchStarter()` unarchives the same project and sets `enabled: true`. If the hidden
  project was deleted, Restore creates a fresh starter because the person asked for it.
- **Deleted by hand while enabled:** `ensure` sees `installed: true` with no project and returns `status: 'deleted'`
  without recreating it. This respects the user's delete.
- `resetMarketResearchStarter()` clears the state only for tests or a full reset.

## Wiring needed in existing files (not edited by the worker)

1. **Startup offer:** call `void ensureMarketResearchStarter().catch(() => undefined)` once after the project store
   has loaded, for example in `App.tsx` after hydration or in the existing startup effect. The function rehydrates the
   project store itself when needed and is safe to call on every start. It makes no network call.
2. **Project page card:** in `src/screens/ProjectDetailScreen.tsx`, import
   `MarketResearchStartCard` and `isMarketResearchProject`, then render
   `{isMarketResearchProject(project) && <MarketResearchStartCard projectId={projectId} />}` near the top of the
   project `ScrollView` (for example after `{project.course === 'language' && <LanguageCourseCard />}`).
3. **Restore entry point:** render `<MarketResearchStartCard />` on a non-project surface such as Settings > Advanced
   (a row or embedded card) or a Learn hub tab, so a hidden starter can be brought back. The card shows the Restore
   button when hidden and quick links otherwise.
4. **Hypothesis Lab route:** register route `HypothesisLab` so the first link opens the lab. No route or menu entry is
   needed for the starter card itself.

## Checks

- `npx jest --runInBand` for the three new suites: 3 suites, 15 tests passed.
- Existing `__tests__/unit/projects/projectTemplates.test.ts` and
  `__tests__/integration/projects/projectTypes.rendered.test.tsx`: passed (7 + 7 tests).
- `npx eslint` on the new source and test files: exit 0, no warnings.
- `__tests__/unit/backupCoverage.test.ts` currently reports another worker's new store (`atlas-exam-materials-saved-v1`);
  the Market Research AsyncStorage key does not match the persisted-store guard and adds no missing entry.

## Not verified

- No device or emulator UI review: card layout, contrast, fonts, themes and TalkBack were not viewed.
- Windows-only notebook and sandbox behaviour was not run here.
- The Hypothesis Lab screen and its route were built by another worker; this worker checked the route string only.
