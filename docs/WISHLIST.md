# Wishlist: everything asked for, with its status

One list of every feature and fix Alex asked for, gathered from the chats on Dec 13 and 14, 2026 (the paused coding chat, the build chat and this project's chat). Statuses:

- **built**: in the code on `claude/remaining-features`, with tests. "Device" means it still needs a check on a phone or a Windows PC.
- **partial**: some of it is built; the rest is named.
- **open**: not built yet.
- **dropped** or **parked**: agreed not to build, or not now.

## The big list (Dec 13)

| Item | Status |
|---|---|
| Persistent cross-session memory | built earlier (About you, chat memory, ontology below) |
| Subagent spawning and model routing, limited | built as limited specialist consult and measured model routing; real sub-agents dropped |
| Self-improving agent | built earlier (learning cycles, review loops) |
| Proactive agent | partial: suggestions in chat; phone notification open (see below) |
| Ontology (people, projects, places, named links across chats) | open: being rebuilt (the paused chat's copy is not pushed) |
| Vercel and reverse engineering | built (deploy status tool, reverse engineering helpers) |
| GitHub and VS Code | built (GitHub tools, open in VS Code on Windows) |
| Desktop control (Windows) | partial: look, click, type and keys built (device); folder limits and a live command view with Stop open |
| YouTube watcher | built (channel watcher, Watchers screen) |
| Multi-engine search on Windows (SearXNG) | built (local SearXNG provider and setup). Device |
| End-to-end repo and shell execution | built (Windows shell with modes, work folder, repo map). Device |
| Driving coding loops while you sleep | partial: coding tasks can be scheduled; overnight coding step open |
| Overnight mini-app prototyping | built (overnight step, result in the morning briefing) |
| Link-to-RAG knowledge base | partial: links read in chat; saving a link into a project open |
| Automated personal CRM | built (People screen, due reminders as notifications, widget source) |
| Conversational RL training | dropped |
| Pain-point mining (last 30 days skill) | built (skill) |
| AI earnings and competitor watchers | partial: ideas on the Schedule screen; real sources open |
| Local SQLite and GUI bridges | built (database browser, Windows and Android read-only copy) |
| Interactive text adventure and tabletop GM | built (Game Master agent, game sheets screen, dice tray) |

## Coding mode (OpenCode-like)

| Item | Status |
|---|---|
| Repo map, plan first, exact edits, test-first loop, held changes | built earlier |
| Stop when the same failure comes back | built earlier |
| Task list in the chat, review-and-fix pass on ordinary tasks | built Dec 13 |
| Checked step list when a step of a big job fails | built Dec 14 |
| Coding chat stopped at 5 minutes while reading a long prompt | fixed Dec 14 (20 minutes before the first word) |

## Widgets

| Item | Status |
|---|---|
| KWGT-level canvas widget: layers, shapes, gradients, corners, icons, pictures, fonts, progress rings, formulas, data sources | built Dec 13. Device |
| Tap actions: website, ask Atlas, AI task, other apps, torch, music, volume, settings pages | built Dec 13. Device |
| The AI designs a widget from a description | built (canvas widget tool; the older make-widget idea is covered by it) |
| Several canvas widgets at once | open |
| Export and import of widget designs | open |

## Windows

| Item | Status |
|---|---|
| Resizable chat list, chat tabs, right-click menus | built Dec 13. Device |
| Desktop layouts for Settings, Projects and Coding | open |
| Default list of allowed commands includes node, python and npx | question to Alex, unchanged until answered |

## Android

| Item | Status |
|---|---|
| Atlas as the default assistant | built Dec 13. Device |
| Circle-to-search style lookup | open |
| PDF form filling | built Dec 13 |
| Book from a project's chats and files, from the overnight plan | built Dec 14 |
| Book pipeline finish (audit item 22) | open |
| News briefing speed | improved Dec 14 (fewer AI calls). Device |
| Music prep speed (audit item 10) | open, needs a device to measure |

## Bugs Alex reported

| Item | Status |
|---|---|
| 1-bit and ternary models crash before or after loading | fixed Dec 14 in the model engine, checked on every build. Device |
| Bank statement conversion crash and five-minute read | fixed Dec 13 and 14. Device |
| Long message crash | fixed Dec 14. Device |
| Pairing fails while a sync is running | fixed Dec 14. Two-phone check |
| Project screen overlaps | fixed Dec 12 |
| Flaky recorder flashcards test | guarded Dec 14 |
| PIN pairing | parked by request |

## Leads from the 76-item audit

| Item | Status |
|---|---|
| Hand-off notification | open |
| Literature review screen | open |
| One how-to page | open |
| Grades per role | open |
| A card deck per language lesson | open |
| "Built so far" row placement in accounting | open |
| Audit task 18 | open |

## Dropped or parked

Conversational RL training, real sub-agents, OpenClaw itself (Atlas has its own machine control), stock analysis, Google Voice, secrets vault, session recovery, light roles, iOS, PIN pairing, design-token sweep of hard-coded font sizes.
