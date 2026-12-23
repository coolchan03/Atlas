# Release audit, 22 December 2026

This round audits open bugs, built features, status docs, UI states and the Windows package before the next Android, Windows and web release. This file records code state only. It does not claim a phone, Windows or browser test.

## Included in this release

- Version 0.0.601 on Android, iOS, web and Windows.
- Theme decorations for all 28 palettes, using named design colours (`ac9d2181f`).
- Screen tools send a screenshot to vision models, and tools that need a Windows WebView are hidden on the web build (`987baeddc`).
- Audit fixes and doc corrections from this round are in the commits on this branch.
- The per-release check list is in `docs/RELEASE_SMOKE_TEST.md`.

## Verified built in code

- Approved person tools: `ask_person`, approval gate, tool audit log, `draft_message`, `add_calendar_event`, `edit_calendar_event`, `read_spreadsheet`, `create_spreadsheet`, `edit_spreadsheet`, `clipboard_copy`, `share_text`, `work_in_steps` and `step_plan`.
- Resume tools: `review_resume`, `tailor_to_posting`, `fill_about_from_resume`, apply changes and Save to Downloads.
- Book pipeline: `src/book/stages.ts` and `src/book/bookRun.ts` with 10 stages saved as project documents, pause and resume, started from `BookCard` on Schedule.
- Sync: docmanifest progress, tombstones saved to Trash, the sync screen lists removed items, shared last-sync time, compact by size, and staged files cleared.
- Windows: screen control with vision screenshots, voicebox Cloned voices panel, local SearXNG setup, shell with modes, approval, denylist, folder limits, stop and audit, portable updater with build number, side rail, command palette and keyboard shortcuts.
- Writing project migration adds "Book so far.md" to old writing projects at startup, and old Writer prompts get the book rules without changing custom prompts.
- Bug fixes in code: chat header alignment, stable composer key for typing during a reply, Windows and web Enter-to-send, plain browser detection in `currentTarget()`, phone calendar tools hidden in Agent mode and Agent settings on web and Windows, hidden permission groups and agent tool choices that match offered tools, a calendar group hint that fits each build, invented-feed labels and fiction banner, and a clear Windows message for GPU probe exit 3221225781.
- Resume save uses the browser download or Windows save dialog on web and Windows; browser/Windows feature detection in build capabilities, nearby sync transport and font choices no longer depends on the Android-reporting web shim; sync deletions move chats, projects and agents to Recently deleted; saved trash keeps projects and agents after a reload; existing writing projects and saved Writer prompts get the book rules.
- Crash journal, native exit reasons, long-message handling (tests only) and `statement_to_csv` (text only).
- Typography tokens are complete outside `src/constants/index.ts` (10 raw number definitions there).

## Docs corrected

- `docs/NEXT_VERSION_TODO.md`
- `docs/WEB_WINDOWS_PARITY.md`
- `docs/FUTURE_NOTES.md`
- `docs/KNOWN_ISSUES.md`
- `docs/DEVICE_FEEDBACK.md`
- `docs/OPEN_ITEMS.md`

## Still needs a real check

- Run `docs/RELEASE_SMOKE_TEST.md` on a phone, a Windows PC and a browser for the changed screens, themes, tool cards and editors, including the bug fixes above.
- Two-phone sync checks for deletion to Trash, docmanifest and last-sync time.
- Real vision model on Windows screen control, a real PowerShell command, voicebox and local SearXNG on Windows.
- Long-message crash, bank statement PDF crash, coding timeout log and flaky recorder test.
- The single-file Windows package decision.
