# Next version: to do and to fix

Saved list. Nothing here is built yet unless it says so. Sources: the 0.0.261 work, the device check, and the Windows and web drafts.

## Bugs seen on a phone (screenshot, 0.0.261, Writing Helper project)

- [ ] Project screen: the "+ Add" button under Knowledge Base and the "+ New" button under Chats overlap the rows and each other.
- [ ] "Save chats as Markdown" toggle text overlaps the next line and is cut off.
- [ ] "No documents added" empty state runs under the red "Delete Project" button at the bottom.
- [ ] Project screen overall: spacing between the lower sections is uneven. Fix with the shared section layout, not per-screen offsets.

## Android (primary)

- [ ] Confirm on device, 0.0.261: chat box visible and typing works in every chat.
- [ ] Confirm on device: pairing two phones (the fix waits for background sync to finish).
- [ ] Confirm on device: tablet layouts for Chats, Schedule, Models, Setup, Home, Agent activity.
- [ ] Confirm on device: feedback options in the long-press menu on replies.
- [ ] Confirm on device: voice cloning still works (nothing changed there).
- [ ] PIN pairing: Kotlin change so the native module accepts a PIN-derived key, then a two-phone test. Parked by request.
- [ ] Faster news briefing and music prep (old task #10).
- [x] Gemma vision projector detach: free the vision part from memory when not in use (old task #14). Already in code: releaseIdleVision and attachPendingVision in src/services/llm.ts; needs a device check.
- [ ] Remaining empty and error state sweep: bare messages not yet converted to the shared components.
- [ ] Error states: screens that still show raw error text.
- [ ] Tablet list-and-detail: Workspace, Backup (Models and Schedule are done in 0.0.261 code).
- [ ] Chats split pane: check that the back button closes only the pane, not the tab.
- [ ] Bug audit: the whole app, not just code changed this session.
- [ ] Design tokens: about 495 hard-coded font sizes move to TYPOGRAPHY. Parked by request.

## Windows

- [ ] Voice lab and cloner: run the voicebox backend as a sidecar from Electron main, with an `atlasHost.voice` bridge. See docs/WEB_WINDOWS_PARITY.md.
- [ ] Shell access: full, long-running shell for the coding tools. Current draft is desktop/lib/shell.cjs (30 minute limit, 4 MB output, approval gate).
- [ ] Shell: Settings switch, per-command approval prompt in the coding tools, denylist, and audit log.
- [ ] Shell: run a real PowerShell command on Windows (only refusal paths tested so far).
- [ ] Windows keyboard shortcuts and a desktop layout.
- [ ] Verify the 0.0.261 Windows release installs and runs.

## Web (trimmed down)

- [ ] Recorder: decide whether to show it (currently shown, needs a browser microphone check).
- [ ] Verify the live Pages site loads the 0.0.261 build.
- [ ] Voice cloning needs a WebAssembly engine; hidden until one exists.

## Permanently different (not to-do)

- Android: phone sensors, camera, on-device voices, background work.
- Windows: shell, local model host, our own machine control later. No phone sensors.
- Web: browser only. No native modules, shell or local models.

## Coding chat type (draft, added after 0.0.261)

- [x] Chat kind: `Conversation.kind` is 'chat' (default) or 'coding'. Stored only for coding chats, so existing chats are unchanged.
- [x] "New coding chat" button on the project chats screen (testID `new-coding-chat`).
- [x] In a coding chat the composer sends every message as a coding task, and the separate Coding button is hidden.
- [x] Start a coding chat from the Chats list (code button, testID `new-coding-chat`) as well as inside a project. Home and the side rail do not have one yet.
- [x] Show the chat type in the chat list (code icon, testID `coding-badge`) and in the chat header (testID `coding-chat-indicator`).
- [ ] Choose the chat type when creating a chat (today it is a second button).
- [x] Rendered test: the code button on the Chats list makes a coding chat and the row shows the badge (`ChatsListScreen.test.tsx`). Still no rendered test of the send itself.
- [x] A coding chat with no project sends as a normal chat (the model can still write code); inside a project it runs the coding task on that project's files.

## Writing: book and compaction (draft)

- [x] Writing projects get "Book so far.md" as well as "Story bible.md" and "Running summary.md" (new projects only).
- [x] The Writer agent is told to append each finished chapter to "Book so far.md" and keep the bible and summary current (new agent prompts only; existing saved Writer prompts are not changed).
- [ ] Existing writing projects do not get "Book so far.md" yet: add it by hand, or add a migration.
- [ ] Existing saved Writer prompts do not get the bookkeeping paragraph (the upgrade only replaces the untouched old prompt).
- [x] Nothing checks that the bible or summary has content; compaction only checks that the documents exist by name.
- [x] Compaction rule comment says "story or writing project" but the check is on the writer agent.
- [x] Compact the chat after the bible and summary are filled in, and check the book document is not sent with every message.

## Book writing pipeline (not built)

Stages, each saved as a project document so it can be read and edited before the next one runs:
1. Bible: characters, plot, themes (from the existing Story bible.md).
2. Outline: beginning, middle, end, and a chapter list.
3. Rough draft: one page per chapter: what happens and what must happen.
4. Draft 2: the same chapters, with the must-happens written as scene text.
5. Draft 3: a choppy full draft of the book.
6. Draft 4: the final copy.
7. Strict editor review, then revision from that review (fixed number of rounds).
8. Final editor review, then final revision, then publish (export the book).

Build order: stage runner and documents, then a screen to start, pause and read stages, then the review loop.

## Sync problems (found, not yet fixed; needs a two-phone check)

- **Start time disagrees.** Each phone records its own clock when a sync starts and shows that time. Fix: the sender stamps the start, and each side shows the sender's stamp, or shows elapsed time instead of a clock time.
- **Receiver cannot tell what is coming.** Project files go out as chunks (`docfile`), so the receiver does not know the file count or types until pieces arrive. Fix: send a `docmanifest` first (file names, types, sizes, chunk counts), and show "Receiving 3 files: 2 PDF, 1 TXT" from it.
- Code: `src/services/nearbySync/projectDocs.ts` (`sendMissingDocs`, `receiveDocFile`) and `src/services/nearbySync/index.ts` (message routing around the `docPiece` check).

## Tablet and feed (done in this round)

- Screens no longer sit in a capped, bordered centre column on wide windows. Every screen fills the window, like phone landscape. Screens with their own tablet layout still lay themselves out.
- Offline feed has a Random feed button. It picks one of 50 themes and generates a feed from it. It is not yet a run through many themes in one go.

## Requests received during the reddit widget round (not yet built)

- **Sync can delete files (high priority, data loss).** Documents only ever append during sync. Deletions do spread, though: a remote deletion (tombstone) removes the local chat, project or agent with no copy kept. Fix: an incoming deletion moves the local item to Trash (`src/trash/trash.ts`) instead of dropping it, and the sync screen says what was removed. Check on two phones before calling it fixed.
- **Sync start time disagrees.** See the sync section above.
- **Receiver cannot tell what files are coming.** See the sync section above.
- **Compact in the sync area picks chats by count.** Choose by length or storage instead: total characters or bytes per chat, largest first, with the size shown in the list.
- **Settings:** merge Autofill profile and About you into one section; clean up the layout with one consistent row style; merge similar items.
- **Tools:** group the tool list into named sections (for example Files, Web, Device, Coding) instead of one flat list.
- **Scheduled tasks and Task center:** merge into one screen.
- **Health:** move into Self check.
- **Search:** let the Search button find more kinds of things (chats, projects, documents, settings, tools).
- **Archive folder from visible chats:** let a folder of chats be archived from the chats list. Check how folders are shown first.
- **Offline feed cast widget:** built and pushed (see the cast commit), but that was a cast list inside the feed screen, not what was asked.
- **Offline feed home-screen widget:** drafted. A second widget kind (`AtlasFeedWidgetProvider.kt`, `src/widgets/feedWidget.ts`) shows the newest feed's theme and post titles; a tap opens `atlas://app/feed`. The Kotlin was written without a compiler here, so the CI build is its first compile. Needs a phone check: add the widget from the launcher, generate a feed, confirm the text changes and the tap opens the feed.

## Crash capture (release builds)

- **Done:** a crash journal runs in release builds (`src/utils/crashJournal.ts`, wired by `src/utils/releaseJournal.ts`). It records the state-machine logs, a heartbeat every 15 s, and fatal JS errors. Each launch starts a new journal and keeps the previous one. Settings → Debug logs → "Last launch" shares it.
- **Limit:** a native crash (in llama.cpp, for example) cannot be caught in JS, so the last second before it may be missing, and the crash itself is not in the journal.
- **Next (Kotlin, needs a CI build):** on launch, read `ActivityManager.getHistoricalProcessExitReasons` (Android 11+). For a previous native crash it gives the reason and the native trace. Write that into the journal on launch so "Last launch" shows it.

## Status update (this round)

- Receiver now knows what is coming: the sender announces a `docmanifest` first and the receiving phone shows "3 files: 2 PDF, 1 TXT" with the file number. Both phones must be on this version; an older phone ignores the list and fails that document's transfer.
- Router and NAS login pages no longer show up as model servers in discovery.
- Stopping sync deletes half-received files; a later piece with no start now tells the sender to resend.
- Already in code (checked): removals go to Trash, compact picks by size, tools are grouped, search covers chats, projects, documents, settings and tools, archive-a-folder, Health inside Self check, native exit reasons read at launch.
- Done this round (all need a device or two phones to confirm): both phones now show the same last-sync time (the later of the two snapshot times); the full-screen writing screen wraps its header and box in the keyboard-avoiding view like the chat screen; a restored chat counts as edited now so an old deletion note cannot remove it again; the Home and Settings two-column grid balances its columns by measured height; Windows has a Cloned voices section and the web and Windows builds start (the release journal no longer needs React Native's ErrorUtils).
- Reviewed: the 172 `as any` casts in `src/` are mostly native-library and SQL-row shapes read with optional chaining (llama context metadata, knowledge database rows, stripping api keys). None found harmful; they stay as a type-safety cleanup.
- Still open: cause of the long-message crash (needs a crash log from the new five-launch journal), splitting one long message into several chats (needs a decision on how it should behave), the faster news briefing (new Kotlin, first compile happens in CI), bundling the voice server with the Windows installer.

## Status update (long messages, logs, briefing)

- Long messages: text over 20,000 characters pasted into the box is held outside it behind a "Pasted text, N characters" chip, and anything over 12,000 characters is sent as numbered parts ("Part 2 of 6"). The first part tells the assistant how many parts are coming and to wait for the last. Text over 1,000,000 characters is refused with an alert. Long messages on screen are shown in pages with "Show more". The old cut at 150,000 characters is gone. All of this is checked by tests only; the original crash is still not reproduced.
- Logs: sync and pairing lines carry both devices' short ids so two logs can be matched. The rules are in docs/LOGGING_POLICY.md, with a pointer in CLAUDE.md.
- News briefing: each story's source text is capped to about 20 seconds of reading at the model's measured speed, and the "already covered" list is the last four topics. This cuts the prompt the slow phone has to read for every story.
- Future (not started): Atlas as the Android default assistant with a Circle to Search style screen read (see docs/FUTURE_NOTES.md).

## Reported on 0.0.261 (build 468), for a future version

- Simple coding tasks still fail in a coding chat. Screenshot: a coding chat ("Can you create a satirical news website that looks professional?"), model loaded in 9.5 s, then "Stopped waiting: the model made no progress for 5 minutes". Nothing was written.
  - Likely cause to check first (not confirmed): at about 15 tokens per second reading, a long coding prompt (tool list, project context, rules) takes minutes to read before the first word, and the 5 minute watchdog counts that reading time as "no progress". Check how long the coding prompt is for this model, whether the watchdog should wait for the first token longer than for later ones, and trim the prompt for small and slow models.
  - Also check the real device log for this run (Debug Logs > Last launch): look for the `[GEN-SM]` lines and the prompt size.


## Coding mode (Coder agent, plan first, Test in sandbox)

Built, with tests, not run on a device:

- One agent writes code. The Coder (agent id `coder`) is the only agent that gets `coding_task`, `run_code`, `check_page`, `run_checks`, `plan_worktree`, `pr_checklist`, `build_gate_plan` and `draft_coding_rule`. Every other agent loses them in `toolsForConversation` (`src/coding/codingChat.ts`).
- A chat is a coding chat when it started as one, when its agent is the Coder, or when its project is linked to a GitHub repository. Opening such a chat moves it onto the Coder, whose system prompt (`src/coding/coderPrompt.ts`) says to plan with `step_plan` first and how to test in the sandbox.
- Big jobs are planned first. Typed into coding mode, a big job is split into steps and each step runs as its own task (`src/coding/bigTaskPlan.ts`). From the model, a big `coding_task` is refused until `step_plan` has run in that chat.
- The Test in sandbox button sits above the composer in a coding chat and runs the files the last coding task wrote (`src/coding/sandboxTestRun.ts`). JavaScript, TypeScript, Python and JSON run; HTML loads as a page; CSS and Java are structure checks. Other file types are listed as not testable.

Device checks still open: that a real GitHub-project chat lands on the Coder, and how the plan-first path behaves on a slow model (the 5 minute no-progress stop still applies to each step).

## Tools and therapy scoped to where they belong

- Project chats used to get every project tool, whatever the project. They now get the ones for their kind (`PROJECT_KIND_TOOLS` in `src/services/tools/chatTools.ts`): school gets the maths and science helpers and source lookup, writing gets the continuity check, work gets case and source lookup, general and therapy get only the project's own documents. The Tools screen shows only those.
- The weekly therapy card on Self check shows only when a project of the kind Therapy exists, and the session chat is filed in it.
- Still open: app-wide default tools (web search, read link, knowledge base, step splitting) are on for every chat. Switching more of those off by default is a decision for the next round, because a fresh chat with no tools cannot look anything up.

## Flaky test seen in CI, not reproduced

- `__tests__/integration/recorder/recorderFlashcards.rendered.test.tsx` failed once in the publish gate of build 49147853821 with "Cannot read properties of undefined (reading 'getState')" after 294 ms, and passed in the build before and when run alone here. The stack points at a line that does not exist in the file it names (`sourceCheck.ts:157`), so the real source is not known. Likely an import-order problem (a store read before its module finished loading) under the full-suite load. Next step: run the whole suite with `--runInBand` and a log of module load order, or rerun the gate and see if it repeats. Nothing in the recorder code changed between the two builds.

## Bank statement skill: reading is fixed, the first-use crash is not found

- Reading: the skill told the model to read every line itself, and nothing in the app turned the attached PDF into transactions. A new tool, `statement_to_csv` (`src/accounting/statementTool.ts`), now reads the attached document's text with the existing code (`parseStatement`, `toCsv`, `reconcile`), saves `Statements/<name>.csv` (asks first, like any file write) and returns a short report: transactions read, opening and closing balance, whether the total matches, lines it could not read, and the first 40 rows to categorize. A scan with no text says so and asks for photos. The skill and the Accountant agent now call it first. Tested on text only, not on a real PDF.
- Crash: not diagnosed. Needs the crash journal from the phone (Settings, Debug logs, after the crash). Best guess: a statement is a long document, and the whole text goes to the model with the message, the same class as the long-message crash. Also unchecked: the `/convert` command text may not map to this skill's name, so the skill may not start from `/` at all.

- `/convert bank statements to csv` called no skill at all: a slash command needed the exact skill name. Fixed: `/convert`, `/statement` and `/csv` now mean `bank-statement-to-csv`, and a prefix works when only one skill starts with it.

- The five-minute wait: the whole statement text was pasted into the message, and the phone reads about 18 tokens a second. A statement over 8,000 characters is now held back when the message asks to convert it. The model gets a short note and reads the file through `statement_to_csv`, which uses code. The crash is still unexplained and may have been this long wait; check on the phone.
