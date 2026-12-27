# Story lessons (visual-novel learning mode) — Stage 3 S3-01

Status: source-complete; not viewed on a device, emulator or browser. Tests below ran on the cloud machine on 2026-12-26. No Android/iOS build was made here.

## What it is

An optional, modest visual-novel layer over real practice questions. It lives in `src/visualNovel/` and is made to be embedded in the Learn hub as a new tab (for example "Story lessons"). It does not replace Tutor and practice: the setup screen says plain questions stay available and accepts an optional `onOpenTutor` callback for hosts that can switch tabs.

The learner picks an original adult guide, subject/lesson, difficulty, session length (3, 5 or 7 questions), romance tone (off by default) and skip-story. A short branching scene introduces the lesson. The learner's educational action choice (work through an example, try it alone, explain the idea back) changes the scene spot, dialogue, working difficulty and mastery points. It never changes whether an answer is right or wrong. Right answers earn mastery; wrong answers show a clear explanation and schedule that concept for spaced review using the same interval rules as `MasteryStore`.

## Characters and art

All four guides are adults:

- **Jake** — adult pal and study partner. Reuses `src/assets/agents/jake.png` and `jake-hero.png`.
- **Maya** — original adult tutor and lab mentor. Uses `src/assets/visualNovel/maya.png` and `maya-hero.png`.
- **Professor Owl** — original adult anthropomorphic owl lecturer. Uses `src/assets/visualNovel/prof-owl.png` and `prof-owl-hero.png`.
- **Shelly** — the app companion, as an adult learning guide. Reuses `learning.png`, `celebrate.png` and `planning.png` under `src/assets/shelly/`.

Portraits swap between the available static original images with a short 180 ms opacity crossfade. There is no lip sync, 3D or procedural animation. Romance tone is off by default. When turned on it only adds one light optional line from the guide; lessons, answers, correctness and mastery never depend on romance, intimacy or spending. No hidden paywall, no in-app purchase and no unavailable download link exists.

## Lessons and grounding

Three complete original offline lessons ship in `src/visualNovel/catalog.ts`, seven questions each (21 questions):

- Mathematics — One-step equations (library)
- Biology — Cells and energy (laboratory)
- History and reading — Reading like a historian (field trip)

Every lesson has a source note saying it was written for Atlas in 2026 and is not copied from a paid or scraped question bank. Each question carries its own short source note, explanation and hint. The built-in lessons work offline with no model and no download. Optional AI story text is not used in this version; the screen says plainly that nothing waits for a model or download. The cafe scene exists in the catalog for future lessons; no built-in lesson uses it yet.

## Session rules

- Answer correctness is decided only by `choiceIndex === question.answer`.
- Working difficulty: `guided` steps down one level (floor easy), `solo` keeps the chosen level, `explain` steps up one level (ceiling challenge).
- Mastery weight: easy 1, standard 1.5, challenge 2, multiplied by the action bonus (guided 0.8, solo 1, explain 1.2). A wrong answer always earns 0. Values are rounded to one decimal.
- Hints show only on easy working difficulty.
- Wrong answers use the existing spaced-repetition rules (`nextProgress` from `src/learning/masteryStore.ts`): a wrong answer returns in 6 hours; correct answers wait 1, 3, 7, 14, 30, 60 days as the streak grows. Review records are stored per subject, character and question.
- Spoken lines are capped at 220 characters (`MAX_DIALOGUE_CHARS`).

## Saved state and resume

`src/visualNovel/store.ts` is a zustand persist store under the AsyncStorage key `atlas-visual-novel-v1`. It saves the chosen guide, lesson, difficulty, length, romance/skip-story flags, progress per subject and character, spaced-review records, an active session and the last summary. The session is saved after every action and answer. After a crash or an app kill, the screen opens straight back on the same scene or feedback. "Save and exit" keeps the session and shows a Resume card on the setup screen. Progress, mastery and reviews stay when a paused session is discarded. "Try this lesson again" restarts the same lesson and guide, clears the old summary and keeps saved progress.

Progress is kept separately for each subject and guide (`characterId` is part of the progress and review keys), so the same subject can be played with another guide.

## Files

- `src/visualNovel/types.ts` — types for characters, scenes, questions, sessions, progress, reviews and summaries.
- `src/visualNovel/catalog.ts` — guides, scenes, action definitions, lessons and difficulty information.
- `src/visualNovel/engine.ts` — pure session, branch, grading, mastery and review functions.
- `src/visualNovel/store.ts` — persisted state and actions.
- `src/visualNovel/VisualNovelScreen.tsx` — screen wrapper with optional header and `embedded` prop.
- `src/visualNovel/VisualNovelSetup.tsx` — guide, lesson, difficulty, length, option and progress panels.
- `src/visualNovel/VisualNovelPlay.tsx` — scene branch, question, answer feedback and next step.
- `src/visualNovel/VisualNovelSummary.tsx` — results, mastery and review schedule.
- `src/visualNovel/VisualNovelPortrait.tsx`, `src/visualNovel/VisualNovelChoice.tsx` — portrait crossfade and 48dp selectable card.
- `src/visualNovel/index.ts` — exports.

## Wiring for the host

```ts
import { VisualNovelScreen } from '../visualNovel';

// Add a Learn hub tab, for example:
{ id: 'story', label: 'Story lessons', icon: 'book-open', render: () => <VisualNovelScreen embedded /> }
```

If a standalone route is wanted, register `VisualNovelScreen` under a route such as `VisualNovel` in `extraScreens.ts`, `navigation/types.ts`, `platform/screenManifest.ts`, `toolsLibrary/appUtilities.tsx`, `search/searchIndex.ts` and phone/settings places, and regenerate the settings search index.

## Checks observed

- `npx eslint src/visualNovel __tests__/unit/visualNovel __tests__/integration/visualNovel __tests__/rntl/visualNovel` — 0 errors.
- `NODE_OPTIONS=--max-old-space-size=2048 npx jest --runInBand __tests__/unit/visualNovel __tests__/integration/visualNovel __tests__/rntl/visualNovel` — 3 suites, 25 tests passed.
- Unit tests cover catalog integrity, adult guides, romance opt-in isolation, branching effects, grading by answer only, mastery weights, hint rules, line caps, spaced intervals and question selection.
- Integration tests use the real zustand persist store with async storage and cover full offline sessions, crash resume across a module relaunch, per subject/character progress, due review listing, pause/resume/discard and restart.
- Rendered tests cover first-run guide choice, disabled Start until a guide is picked, source/offline notes, scene branch, wrong-answer explanation and review note, right-answer mastery, summary, progress after returning, crash and Save-and-exit resume, skip-story, optional romance line, standalone vs embedded header and 48dp touch targets.

## Not verified

- No device, emulator or visual review: layout, contrast, font scaling, TalkBack and keyboard use were not checked by eye.
- Portraits for Maya and Professor Owl must be real generated original art at `src/assets/visualNovel/{maya,maya-hero,prof-owl,prof-owl-hero}.png`; only module resolution and portrait swaps are tested, not the final pictures.
- Optional TTS was not added; offline playback is not part of this screen.
- AI-generated scene expansion is not built; built-in original lessons cover the offline learning flow.
