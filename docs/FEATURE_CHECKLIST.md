# Feature checklist

Statuses: **drafted** (code written, wired to a screen or tool, tests pass), **partly drafted** (some of it built), **not started**. Nothing here has been run on a phone or a Windows window; device checks are listed in `docs/NEXT_VERSION_TODO.md`. This list comes from the work done and the notes in `docs/future/*`, not from a fresh audit of all 76 numbered items in `docs/WORK_ASSIGNMENTS.md`. Do that audit next.

## Android

| Feature | Status |
|---|---|
| Overnight mini-app step | drafted |
| Custom widget designer, offline feed widget, next-up widget | drafted |
| People due on a custom widget (People permission) | drafted |
| Resume coding tile on Home | drafted |
| People editor (CRM) | drafted |
| Game master character sheet tool | drafted |
| Several files in one chat attach | drafted |
| Bank statement to CSV: read by code, saved to Statements/ | drafted |
| Long statement held back from the message (the five-minute read) | drafted |
| `/convert` and short slash aliases call the skill | drafted |
| Coding work folder (read and write files in a chosen folder) | drafted |
| Book writing pipeline in overnight tasks | partly drafted |
| CRM reminder when due, fill a person in from chat | partly drafted |
| Game master editing screen and dice tray | partly drafted |
| Watchers: one "everything watched" list | partly drafted |
| PDF form filling | partly drafted |
| GitHub and calendar widget sources, free placement in the designer | partly drafted |
| Mini-app result in the morning briefing | not started |
| News briefing and music prep speed | partly drafted, needs a device |
| First-use crash in the statement chat | not diagnosed, needs the crash journal |
| Default Android assistant with circle-to-search | not started |
| OpenCode-like coding mode (see below) | not started |

## Windows

| Feature | Status |
|---|---|
| Database browser (read only) and its client | drafted |
| Voice lab and cloner | drafted |
| Shell access | partly drafted |
| Machine control: screenshot and click with coordinate checks, folder limits, command stream with a stop button | partly drafted |
| Resizable panes, right-click menus, chat tabs | not started |
| Desktop Settings, Projects and Coding layouts | not started |

## OpenCode-like coding mode

Goal: small local models get much better at coding and at working as agents. Checked against the code on 2026-12-13: most of the pieces exist.

| Piece | Status |
|---|---|
| Repo map of the work folder (`repoMap.ts`) | drafted, used by the coding tool |
| Plan first for a big job, one task per step (`bigTaskPlan.ts`, `step_plan`) | drafted |
| Exact-text edits that refuse a missing or repeated match (`exactEdit.ts`) | drafted |
| Test-first loop owned by the app, bounded attempts (`testFirstLoop.ts`) | drafted |
| Stop when the same failure comes back twice | drafted this round |
| Held changes shown for review, undo (`heldChangesStore.ts`) | drafted |
| Review loop for refactors (`reviewLoop.ts`) | drafted, used only by refactor review |
| Review loop on ordinary coding tasks | not started |
| Short task list the model updates, shown in the chat | not started |
| Stop on no progress across steps of a big job | not started |
