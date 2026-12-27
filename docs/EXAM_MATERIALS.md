# Exam materials under Learn (Stage 3, S3-03)

`src/learning/examMaterials/` adds one simple screen under the Learn hub. It does not copy the planner, exam prep,
practice, teach or document engines. It links to them and helps the person find study material they may legally use.

## What it does

- **Your study right now**: a short summary from the existing stores (exams set up and topics ticked, practice bank
  size and answered count, projects on the device).
- **Open study tools**: links to existing screens only: `Planner`, `CpaPrep`, `Practice`, `TeachList`, `TeachBack`,
  `AskNotes`, `DocumentsWorkspace`, `KnowledgeLibrary` and `FilesFolders`.
- **Find sources for a topic**: the person types an exam or topic and picks a level. Matching imported documents from
  their own projects come first. If an active local text model is loaded, the model may pick from the hand-checked
  catalog below and name matching user documents. Every URL the model returns is checked against the catalog; any
  link that is not in the catalog is refused and reported, never shown as a source. When no local model is present,
  or the model fails or returns nothing usable, the screen says so plainly and falls back to catalog matches and the
  person's own documents.
- **Open and public sources**: a hand-checked offline catalog (`catalog.ts`) with real titles, organizations, links,
  licenses, credit lines and terms notes. `openLicense` is true only for open licenses or public domain. Khan Academy
  is listed as free to view, **not** openly licensed. Every link opens the source's own page; the screen never
  downloads, scrapes or copies a textbook.
- **Save for this topic**: saved suggestions keep the topic, citation, license and credit on the device only
  (`atlas-exam-materials-saved-v1`), with remove and clear-topic actions.
- **Use your own documents**: shows how many imported documents were found and explains how to link documents to a
  project and make original practice questions from them. It never suggests copying textbooks without permission.

## Catalog entries

OpenStax, MIT OpenCourseWare, LibreTexts, Project Gutenberg, Wikipedia, PhET Interactive Simulations, NASA, the
U.S. Bureau of Labor Statistics, and Khan Academy (free to view, not open). Licenses and terms can change; the screen
always tells the person to read the license on the source page before copying or sharing.

## Files

- `catalog.ts`: source data, URL normalization, license warning.
- `search.ts`: offline filter/search and topic ranking (with subject aliases such as calculus -> math).
- `suggestions.ts`: model prompt, strict validation against the catalog, user-document matching, honest fallbacks.
- `savedSources.ts`: persisted saved sources (AsyncStorage, device only).
- `destinations.ts`: links to existing routes and user-document project link data.
- `ExamMaterialsScreen.tsx`: the screen (`ExamMaterialsScreen`, prop `embedded?: boolean`).
- `index.ts`: public exports.

## Tests

- `__tests__/unit/learning/examMaterials/catalog.test.ts`: license accuracy, real https URLs, filters, ranking.
- `__tests__/unit/learning/examMaterials/suggestions.test.ts`: no-model fallback, valid model picks, fabricated URL
  refusal, unknown ids, bad JSON, model errors, user-document matching.
- `__tests__/integration/learning/examMaterials/suggestionFlow.test.ts`: topic -> suggestions -> saved sources with
  citations; existing routes exist; user-document route data; empty topics are not saved.
- `__tests__/rntl/learning/examMaterials/ExamMaterialsScreen.rendered.test.tsx`: links, catalog filters, open/copy,
  no-model label, user documents, model picks, invented links refused, model failure fallback, embedded header, 48dp
  controls.

The screen has not been viewed on a device or emulator. UI, visual contrast, TalkBack and keyboard checks remain open.
Real model calls were not run here; model behavior is tested with an injected caller.

## Wiring the parent must add

- Register route `ExamMaterials` in `src/navigation/types.ts` (`ExamMaterials: undefined;`) and in
  `src/extraScreens.ts` with `ExamMaterialsScreen`.
- Add the screen to `src/platform/screenManifest.ts`, `src/toolsLibrary/appUtilities.tsx` (or `OPENED_ELSEWHERE`), and
  `src/search/searchIndex.ts` with the route type.
- Add a Learn hub tab, for example `{ id: 'materials', label: 'Exam materials', icon: 'file-text', render: () => <ExamMaterialsScreen embedded /> }`
  in `src/hubs/LearnHubScreen.tsx` (after the existing tabs so saved tab indexes stay stable), and regenerate the
  settings search index if settings rows change.
