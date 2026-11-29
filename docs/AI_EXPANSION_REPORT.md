# AI capability expansion: final report

Branch `ccr-624b2d1c-xts0yk`. Everything below was tested with automated tests (Jest, plus node tests for the Windows shell code). Nothing was tested on a physical phone or on a real Windows PC. Features that need that are listed under "Needs device verification".

## Architecture

- **Sandbox** (`src/sandbox`): a tree-walking interpreter for JavaScript (acorn parser, pure JS, so it runs the same on Android, the PWA and Windows). Step, time, depth, size and output limits; no access to files, network or the app; blocked property keys; a check that refuses regular expressions that can run for ever.
- **Unified tool layer** (`src/aitools`): one contract (`ToolSpec`: inputs, output, permissions, confirm, availability), argument validation with repair of small-model mistakes, one registry (`findTools`, `callTool`) with permission checks, a time limit, a loop guard and compact results. The model sees only four gateway tools (`find_tools`, `use_tool`, `run_code`, `create_tool`), so the prompt stays small however many tools exist. A guard test fixes that.
- **Common artifact store** (`src/artifacts`): documents, sheets, slides, apps, datasets, graphs, reports, story and panel state, and AI-made tools share one store with versions, favourites, recent items, backups.
- **AI-made tools**: saved only when their tests pass, versioned, switchable, editable on the AI tools screen.

## Feature status

| Area | Status | Where |
|---|---|---|
| Shared sandboxed execution + AI-created reusable tools | Done | `src/sandbox`, `src/aitools` |
| AI mini-app creator | Done (form + result template, tests required) | `src/miniapps`, My items screen |
| AI office suite | Documents, spreadsheets (formulas, chains, circle detection), slides: done. Export to Word, HTML, Markdown, CSV, PowerPoint and PDF through `office_export` (the PowerPoint and PDF paths use the existing exporter, which needs the phone's native module and was not run here) | `src/office` |
| Android device assistant | Existing chat tools reused (files, calendar, reminders, message drafts, location, memory). Added `device_status` (battery temperature, thermal status, storage), `device_torch`, `device_share` over the existing native module; no new native code | `src/phone`, `src/atlasTools/deviceTools.ts` |
| AI data analyst | Done: load, clean step by step, computed report, group, chart data, export | `src/analyst` |
| Deep research | Done as a resumable job with numbered sources and cited notes; uses the existing web search and page reader | `src/research` |
| Advanced visual assistant | Partial: receipt and table extraction with arithmetic checks from text read off a picture. Reading the picture itself is the app's existing vision model; no new vision pipeline | `src/visual`, existing `src/photo` |
| AI expert panel | Done as one-expert-at-a-time recording with measured agreement and visible dissent; the existing Roundtable still runs multi-voice sessions | `src/panel` |
| Meeting and lecture assistant | Done for transcripts and saved recordings (minutes, decisions, action items, questions, topics). Recording and transcription are the existing recorder | `src/meetings` |
| Universal translator | Document translation as a resumable job (headings, lists and code kept by code); the existing translator screen is unchanged | `src/translator/docJob.ts`, `tools.ts` |
| Personal knowledge graph | Done | `src/graph` |
| Intelligent file manager | Done inside the Atlas workspace folder: plan, apply, undo; no delete, no overwrite | `src/filemgr` |
| Story and game engine | Done: state, seeded dice, checked changes | `src/story` |
| Unified workspace | "My items" screen lists and edits everything made by the AI; the existing Workspace tab (projects) is unchanged | `src/office/ItemsScreen.tsx` |
| Unified tool-calling architecture | Done | `src/aitools` |
| Local-LLM performance | Fixed prompt cost (four gateway tools), compact results, loop guard, call-rate limit, deterministic code for all arithmetic and state. No benchmark on a real model was run | guard test |
| UI organisation | Settings rows for My items and AI tools; desktop sidebar layout for the PWA and Windows | various |

## Windows and web

- Merged the `claude/wizardly-brown-yik8o4` branch (PWA in `web/`, Electron app in `desktop/`).
- Models can be read in place from any folder or flash drive (`desktop/lib/mounts.cjs`).
- Desktop-sized windows get a wide labelled sidebar and a wider content column.
- PC control (commands, screen, mouse, keys, clipboard, open, browser window) behind a main-process safety gate: off by default, native question with the exact action, one stop shortcut, a log. See `docs/WEB_WINDOWS_PARITY.md`.
- No launch at login.
- Optional AirLLM engine for models too big for memory, built into the Windows installer (private Python, AirLLM and CPU PyTorch; off until enabled; bridge of Atlas's own; see `docs/WEB_WINDOWS_PARITY.md`). Slow by design; verified only with a stand-in model.

## Learn a language: three small activities

Tiny lesson for a moment (describe a situation, get phrases, key words, a short exchange and notes), Casual talk (a friends' chat with notes on informal expressions; code drops any listed expression that is not in the chat), and Word Cam (a photo becomes a few words with sentences, needs a vision model). Ideas only from Google's Little Language Lessons (whose page could not be read from here); all code and text are Atlas's own. Each answer is checked by code (translated, no repeats, sentence length for the level, a Word Cam sentence must contain its word) and retried once; every screen says the AI can be wrong. Tested with the real service and screens over a scripted model; the picture reader is faked because the test harness has no vision engine. Not tried with a real model, a real camera, or in any language but Spanish.

## Later additions

- **Skills menu:** typing `/` in the chat lists every skill that can be called (narrowing as letters are typed) and fills the chosen one in.
- **Steps:** a job done in steps names each step in its label and lists every step with its mark in the Task center.
- **Agent mode (Settings > Agent):** a plan with every step listed; each step can be switched off, reworded or moved; approved steps run one at a time, may use the tool layer (registry rules apply), and a stopped or failed run resumes from the step that was not done. Plans are saved.
- **Ask my notes** also reads saved documents, sheets, slides, research reports and graphs.
- **Review cards (Settings > Review cards):** cards made by code from documents, meeting action items and graphs, scheduled with the language course's boxes; the AI can add cards (`cards_add`).
- **Privacy (Settings > Privacy):** a log of tool calls by kind (names and outcomes only) and a switch per kind, enforced before tools run in the tool layer and in chat.
- **Model advisor (Settings > Model advisor):** which of the models on the phone suits a job and whether it fits in the memory that can be spared, using the app's own load estimate.
- **Voice-first:** the app already has a hands-free voice mode and practice calls (barge-in, end-of-speech detection, streaming speech); nothing new was added for it.

## Audio editor and five more additions

- **Audio editor (Settings > Audio editor, or "Edit the audio" on a recording):** measures the recording (loudness in LUFS, peak, background noise, voice above the noise, mains hum at 50 or 60 Hz, clipping, longest pause), asks the loaded AI to describe what a proper recording for the chosen purpose sounds like and to give target numbers, and edits a copy to match. Code clamps every number the AI gives to a safe range and falls back to a tested preset when the answer cannot be read. Every step is listed with its reason and can be switched off: cut low rumble, remove hum, reduce background noise (spectral subtraction), voice focus, soften "s" sounds, shorten long pauses and trim the ends, even out the volume, match the loudness target, stop peaks, fade. Filler words ("um", "uh", repeated words, optionally "you know") are found from a word-by-word transcript and cut with short cross-fades. The result shows before and after numbers, can be played, and is saved as a new recording; the original is never changed. All signal processing is JavaScript, so it behaves the same on Android, the web app and Windows.
- **Honest limits of the audio editor:** "voice focus" band-limits the sound and turns down the gaps between words; it does not separate one voice from another, and it is not a neural voice isolator. Noise reduction suits steady noise (hiss, fans, hum); it does not remove speech, music or sudden sounds. Filler cutting depends on the speech model returning single words with times; whisper often leaves "um" out of its text, and on a phone where it returns whole sentences the editor says so and cuts nothing. Files are limited to 48 MB (about 25 minutes of speech) because the edit runs in memory. A long step cannot be stopped partway; stopping works between steps.
- **Today card on Home:** reminders due before midnight, review cards due, and jobs that stopped. Made from what Atlas already keeps; no AI, no permission. The phone calendar is not read there.
- **Expenses (Settings > Expenses):** a photographed receipt is read by the vision model, parsed and checked by code (a mismatch between items, subtotal, tax and total is shown), saved with a guessed category the person can change, and totalled by month and category with the change from the month before. CSV share. The AI has `expense_add` and `expense_summary`. Included in backups.
- **Meeting to everything (recording page):** one tap makes the minutes (saved in My items), review cards for the action items, reminders for items with a day still ahead, and a follow-up email (text to edit and share). Made by code from the transcript; running it again does not double anything.
- **Translator Document tab:** translates a document from My items or pasted text a piece at a time (headings and lists kept by code, code and tables copied), can be stopped and resumed, saves a new document, and saves Word (.docx) or HTML. A PDF is not made directly: there is no document-to-PDF writer in the app, so print the HTML page to PDF. The AI's translation tools and this tab share one job service.
- **Skill builder (Skills > Build a skill with the AI):** describe the task, the AI drafts a SKILL.md, code validates it with the same reader that loads any skill, the person tries it on up to three examples (the model gets the same note the chat adds when a skill applies), edits the text, and adds it.

Tested with the real services and screens over scripted models and synthetic audio (noise, hum, pauses, a bad recording turned into one that meets its target). Not tested on a phone, with a real model, with real speech, or with real receipts photos.

## Second batch: PC special access and six more tools

**Windows app (needs "Let the AI control this PC" switched on; every action is checked and asked about by the app's main process):**
- **Organize files (Settings, Windows only; AI tool `pc_organize`):** look at a folder (kinds, sizes, biggest and oldest files), find files by name, type, size or age, find duplicate copies (same size, then same SHA-256), then make a plan: sort by type, by month, by both, move duplicates to `_Duplicates`, or rename in bulk (spaces to dashes, lower case, add the date, number them). The plan is held in the app, so what the person approves is exactly what runs: the question lists every count and the first moves in full. Only the top level of the chosen folder is touched unless asked; nothing is deleted or overwritten (a taken name gets "(2)"); files changed in the last two minutes are skipped; drive roots, Windows and program folders are refused. Every apply is journalled and can be undone.
- **Macros (Settings, Windows only):** a list of steps recorded from what Atlas did (for you or the AI) or built by hand, edited, and played. Only repeatable actions can be in one (no deleting, writing files, stopping programs, sleeping). Each step still asks when it runs, and a refusal stops the rest. It does not watch your own mouse or keyboard.
- **More actions:** zip and unzip (`pc_archive`), arrange a window left, right, top, bottom, maximize, minimize (`pc_windows`), network adapters, startup programs, installed programs, scheduled tasks, sleep (`pc_inspect`).
- Not built: a background watcher that tidies a folder by itself. It would act without asking, which the policy forbids.

**On the phone and in the web app:**
- **Scan to PDF:** photos are put into the PDF as they are (no re-encoding), the model reads each page, the text can be corrected, and the PDF carries the text invisibly so it can be searched. The text layer is spread line by line, not placed under each word, and only Latin letters go in it. No straightening or cleaning of the photos: there is no pixel-level image code in the app, so say that plainly. A photo with a camera rotation flag may show sideways in some viewers (it is reported).
- **Budgets and bills:** a monthly limit per category with what is left, recurring bills added once on their day (deleting an entry does not bring it back), biggest places, and a month-end estimate that is only a straight-line guess and says so.
- **Habits and health log:** yes-or-no and number habits (water, sleep, steps, mood, medication, screen time as a ceiling), streaks, a weekly summary and trend counted from what was logged, daily reminders, AI tools `habit_log` and `habit_summary`. A log, not medical advice.
- **Plan the days (Trip kit):** places put in a nearest-next order and cut into days by the hours available, with times and what did not fit; offline city lookup; positions from an offline map file when one covers the destination; AI place ideas (names only; it never decides the route); packing items from days, month and activities, added to the existing list without repeats. Distances are straight-line plus 30%, not routes.
- **Code helper:** the AI writes a JavaScript program, the safe sandbox runs it on your sample data, a failure is shown to the AI and fixed up to twice, and you see the code, the real result and any error.

Tested with node tests for the organizer and policy (temporary folders, a stand-in Electron) and with jest for the screens over scripted models and synthetic data. **Not run on a real Windows PC:** the PowerShell scripts (zip, arrange, network, startup, installed, tasks, sleep) and the real approval dialogs. Nothing here was tried on a phone.

## Skills from ten open-source packs

48 new built-in skills in five new groups in the Skills screen (Websites, design and documents; Marketing and search; Code quality; Research; Memory). They are short, written in Atlas's own words and use its own tools; no text was copied from the packs. `docs/SKILL_SOURCES.md` lists each pack, its licence and which skills cover its subject. Three of the ten are not skill packs (markitdown is a Python converter, agentmemory is a memory server, awesome-agent-skills is a list of links), and borghei/Claude-Skills carries a Commons Clause, so only its subjects were used. Skills that build a website produce one HTML file in a code block to save; Atlas does not host or preview it. Tested for structure (unique names, grouped, within the phone budget, the no-invented-facts rule present); not tried with a real model, so how well a small model follows them is unknown.

## Reviews

Two automated code reviews were run over the whole change set. The first found ten problems (the approval question showing only part of a command, a stale question still running after the stop shortcut, a 10 second limit on tools that wait for a person, the agent browser having no permission handler, tools claiming to ask when they did not, sandbox constructors, sandbox growth limits, non-Latin names in the graph, unchecked tool edits, a stale editor). The second found nine smaller ones (notifications remembered for the session, wildcard process names, relative file paths, long lists in translation, and others). A third, final pass found thirteen more (translation cutting "3.14" and "example.com" apart and flattening tables and nested lists, phone status passing "cannot read it" numbers to the model, a flashlight that reported success when it did not light, replacement texts that expand to the whole text, and others). All were fixed with tests.

## Other changes made along the way

- Restoring an archived vision file when a picture is attached (warns that the model reloads).
- Review fixes to the sandbox and the calculation tools (regex guard bypasses, shared-object results, quadratic scans, decimal commas).

## Tests run

Full Jest suite on the last commit: all suites passing. `tsc`, `eslint` (no errors), `depcruise` at the baseline of 8 violations. Node tests: `desktop/test/mounts-test.cjs`, `control-policy-test.cjs`, `control-actions-test.cjs`. The web build was built and screenshot in headless Chromium. GitHub Actions test builds of the Windows and web workflows passed on an earlier commit of this branch.

## Known limitations

- The sandbox is an interpreter: slower than native JavaScript. It is meant for small calculations (limits: 1,000,000 steps, 2 seconds).
- Spreadsheet: A to Z by 500 rows; formulas are the functions the existing formula engine has.
- Data analyst: 5,000 rows and 60 columns per dataset.
- The file manager only moves files in the top level of one workspace folder.
- Research quality depends on the search provider and the model; code guarantees that every cited source exists and that missing coverage is stated.
- `knip` reports unlisted-dependency and unused-export warnings from the merged web, desktop and research-library code that are not from this work.

## Needs device verification

- Windows scripts, dialogs and the new actions (system info, processes, files, volume, lock, notifications, skill scripts)
- Everything on a physical Android phone (nothing here was run on one), including the vision-file restore and reload flow.
- Windows: the mouse, keyboard and window scripts, the native dialogs, the browser window, the Models menu with a real flash drive, loading a large model from USB.
- Real-model behaviour of the four gateway tools on 4B to 12B models.
- Audio editor on a phone: speed on a long recording (noise reduction is the slowest step), how it sounds, whether the speech model returns single words, and playback.
- Receipt reading with a real vision model and real receipts.
- Windows: organizer on a real folder (long paths, OneDrive placeholders, files in use), zip and unzip, window arrangement, macros with real clicks.
- Scan to PDF on a phone: how the PDF opens in common viewers, and how well the vision model reads real pages.

## Blockers

- APK signing and publishing needs the repository's signing secrets (GitHub holds them). A draft release was requested through the APK workflow; whether it finished is not recorded here.
- The Windows installer and the web site were test-built only. Publishing them is a separate decision.
