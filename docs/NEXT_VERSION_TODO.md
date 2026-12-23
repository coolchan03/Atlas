# Next version: open items and notes

Last checked in code: 22 December 2026. This file lists what is still open and what is already built. It does not claim a device, Windows or browser test. See `docs/KNOWN_ISSUES.md` and `docs/RELEASE_AUDIT_2026-12-22.md`.

## Open bugs and decisions

- Phone project screen (0.0.261 screenshot): check that the Add and New buttons do not overlap rows, the "Save chats as Markdown" label fits, the empty state clears the Delete Project button, and section spacing is even. Needs a phone check.
- Home screen two-column balance needs a large-screen screenshot. See `docs/KNOWN_ISSUES.md`.
- Pause the AI reply: Stop exists. Decide whether Pause keeps the partial reply and resumes, or Stop keeps what streamed.
- More options on long-press and right-click on a chat: not built.
- Sub-folders in projects and client folders in business projects: needs a screenshot of the project list; `FolderContents` exists.
- PIN pairing: Kotlin change so the native module accepts a PIN-derived key, then a two-phone test. Parked by request.
- Sync checks on two phones: incoming deletions go to Trash and the sync screen lists what moved, docmanifest shows what is arriving, both phones show the same last-sync time, and half-received files are cleared. All are in code and need two-phone checks.
- Long-message crash: cause not found. Needs a crash journal from the phone. Splitting one long message into several chats needs a decision.
- Coding timeout reported on 0.0.261: a small coding job stopped after 5 minutes with no progress. Needs the device log (`[GEN-SM]` lines) and a slow-model check.
- Bank statement first-use crash: not diagnosed. `statement_to_csv` is tested on text only, not on a real PDF or phone.
- Flaky recorder CI test seen once (`recorderFlashcards.rendered.test.tsx`); not reproduced.
- App-wide default tools (web search, read link, knowledge base, step splitting) are on for every chat. Whether to switch some off by default needs a decision.
- Empty and error state sweep and raw error text: still in progress in screens outside this round's changes; check `docs/RELEASE_AUDIT_2026-12-22.md` for what this release fixed.
- Choose the chat type when creating a chat (today it is a second button). There is no rendered test of the send itself in a coding chat yet.
- Offline feed home-screen widget (`AtlasFeedWidgetProvider.kt`, `src/widgets/feedWidget.ts`): needs a phone check.
- Android default assistant with a Circle to Search style screen read: not started (see `docs/FUTURE_NOTES.md`).
- Web: check the Recorder with a browser microphone; voice cloning stays hidden until a WebAssembly engine exists; check that Pages loads the new build after publish. Windows: real PowerShell command, voicebox and local SearXNG checks; the GPU probe row 24; no restricted job object for shell; no remembered shell approval. A one-file-only Windows release is a packaging decision.
- Open `docs/OPEN_ITEMS.md` items: per-chip QNN libraries, R8 shrinking trial, lint and type cleanup, emulator screen-flow tests in CI, Metro patch, older CPU builds of llama.rn.

## Built and verified in code (not device-tested)

- Theme decorations for all 28 palettes (`ac9d2181f`). Typography uses shared styles: only the `TYPOGRAPHY` / `FONT_SIZE` definitions in `src/constants/index.ts` use raw numbers.
- Screen vision: `screen_look` and `screen_wait` attach a screenshot to the tool result when the model supports vision, and both local and remote message builders include it. Attachments stay in the live loop and are not saved to the chat (`987baeddc`). Browser tools that need a WebView are hidden on the web build, and copy and quality checks match the build.
- Coding chats: `Conversation.kind`, project and Chats list buttons, composer sends as a coding task, badge and header indicator, Coder-only tool set, plan-first for big tasks, and Test in sandbox.
- Tools: `ask_person`, `clipboard_copy`, `share_text`, `read_spreadsheet`, `create_spreadsheet`, `edit_spreadsheet`, `add_calendar_event`, `edit_calendar_event`, `draft_message`, `work_in_steps`, `step_plan`. The approval gate, tool audit log and Approvals screen are in code.
- Resume tools: review, tailor to a posting, fill About me from a resume, apply changes and Save to Downloads.
- Book pipeline: 10 stages saved as project documents, pause and resume, `BookCard` on Schedule, overnight step support, and a Markdown export with a contents list.
- Windows: screen control with a vision screenshot; `run_shell` with four modes, folder limits, approval, denylist, streaming, stop and audit; Settings > Backup > Cloned voices (voicebox); local SearXNG setup; portable updater that compares the build number; Setup exe, portable exe and zip builds; side rail, command palette and keyboard shortcuts.
- Sync: docmanifest and receiving progress; tombstones saved to Trash; compact long chats by size; half-received files cleared; manifest summary.
- Crash journal in release builds and native exit reasons read at launch (`DeviceMemoryModule.kt`).
- Long messages: paste chip, numbered parts, refusal above 1,000,000 characters and paging. Tests only.
- News briefing source cap and last four covered topics.
- Bank statement tool `statement_to_csv` and `/convert`, `/statement`, `/csv` slash command mapping. Tested on text only.
- Existing writing projects get the empty "Book so far.md" once at startup (`migrateWritingProjects` in `projectSetupWriter.ts`). Earlier shipped Writer prompts get the book bookkeeping rules without changing custom prompts (`agentStore.ts` migration).
- Bug fixes in code for the next device check: chat header icon alignment; stable composer key so typing does not stop during a reply; Enter and Ctrl+Enter send on Windows and web; offline feed labels invented people and posts as fiction; Windows GPU probe explains exit 3221225781 (no usable GPU runtime).
- Tools grouped by section; search covers chats, projects, documents, settings and tools; archive a folder from visible chats; Health inside Self check; offline feed Random feed button; wide screens fill the window; Home and Settings two-column grids balance by height.

## Permanently different

- Android: phone sensors, camera, on-device voices, background work.
- Windows: shell, local model host, screen control; no phone sensors.
- Web: browser only; no native modules, shell or local models.
