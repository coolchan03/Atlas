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
| Proactive agent | built Dec 14: suggestions in chat, plus a phone notice when a scheduled result or a role hand-off needs you |
| Ontology (people, projects, places, named links across chats) | built Dec 14: tool to add and query, with a screen |
| Vercel and reverse engineering | built (deploy status tool, reverse engineering helpers) |
| GitHub and VS Code | built (GitHub tools, open in VS Code on Windows) |
| Desktop control (Windows) | built: look, click, type and keys; folder limits and a live command view with Stop (Dec 14). Needs a Windows PC to try |
| YouTube watcher | built (channel watcher, Watchers screen) |
| Multi-engine search on Windows (SearXNG) | built (local SearXNG provider and setup). Device |
| End-to-end repo and shell execution | built (Windows shell with modes, work folder, repo map). Device |
| Driving coding loops while you sleep | built Dec 14: overnight plans have a coding step; loops stop when they make no progress |
| Overnight mini-app prototyping | built (overnight step, result in the morning briefing) |
| Link-to-RAG knowledge base | built Dec 14: save_link reads a page and files it in a project's knowledge |
| Automated personal CRM | built (People screen, due reminders as notifications, widget source) |
| Conversational RL training | dropped |
| Pain-point mining (last 30 days skill) | built (skill) |
| AI earnings and competitor watchers | built Dec 14: company filings (SEC EDGAR) and news feeds, on the Watchers screen |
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
| Several canvas widgets at once | partial Dec 14: save up to 30 designs and switch between them; every placed widget shows the active design |
| Export and import of widget designs | built Dec 14: share a design as text, paste one in |

## Windows

| Item | Status |
|---|---|
| Resizable chat list, chat tabs, right-click menus | built Dec 13. Device |
| Desktop layouts for Settings, Projects and Coding | built Dec 14: two-column Settings, Projects list beside a preview, coding chats with a task and command side panel |
| Chat-first layout (Alex, Dec 14: chat focused, other features shown more quietly) | built Dec 14: opens on a chat, the chat list holds folded Tools, a line on what is running and a row of the other pages, the tab bar hides, and an empty chat suggests things to try. Switch in Appearance. Device |
| Default list of allowed commands includes node, python and npx | question to Alex, unchanged until answered |

## Android

| Item | Status |
|---|---|
| Atlas as the default assistant | built Dec 13. Device |
| Circle-to-search style lookup | built Dec 14: share a screenshot or photo to Atlas (or open Look up in Settings), draw a box to ask what it is, or switch to Select text to tap lines, copy them or search them. Words are read on the phone, offline. Android only lets an app see the screen through a share, so it starts from a screenshot. Device |
| PDF form filling | built Dec 13 |
| Book from a project's chats and files, from the overnight plan | built Dec 14 |
| Book pipeline finish (audit item 22) | built Dec 14: summarise, expand or write a book from a single chat or draft, and from a project folder in overnight tasks |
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
| Hand-off notification | built Dec 14 |
| Literature review screen | built Dec 14: papers matrix, gaps, APA references, share |
| One how-to page | built Dec 14: how_to tool and screen (push, update, build APK and Windows, publish site) |
| Grades per role | built Dec 14: grades kept per model; a role warns when the model is unmeasured or under 60% |
| A card deck per language lesson | built Dec 14: Practise as cards at the end of a lesson |
| "Built so far" row placement in accounting | settled: it stays a notes row at the end of the section (docs/FUTURE_NOTES.md), not a screen |
| Audit task 18 | unknown until the paused chat pushes docs/AUDIT_76.md; graded checks per role, the likely match, is built |

## Dropped or parked

Conversational RL training, real sub-agents, OpenClaw itself (Atlas has its own machine control), stock analysis, Google Voice, secrets vault, session recovery, light roles, iOS, PIN pairing, design-token sweep of hard-coded font sizes.

## Ideas from Alex, Dec 14 (not built; Alex picks first)

The linked projects were read only as inspiration. Several carry licences that bar copying (CC BY-NC, ELv2), so anything added is written fresh.

| Idea | In Atlas today | Verdict |
|---|---|---|
| Answer-first replies with numbered steps (like i-have-adhd) | No reply-style setting | Worth adding: a "Straight to the point" switch in chat settings that works with any model |
| Prompt improver on the pencil icon | Only for picture prompts | Worth adding: an Improve button in the message box that rewrites what you typed, shown before sending |
| Marketing and copywriting skills | Writing coach, tone rewrite and email reply skills; SKILL.md import exists | Worth adding: a small built-in set (copywriting, SEO basics, ads, pricing) |
| Plans saved to files on long tasks | Big coding jobs show a checked step list; big requests run in steps | Worth adding: the plan is written to the project folder and read again when the chat runs long |
| Memory search across every chat | Remember tool, ontology, and a chat search screen for the person | Worth adding: a tool the model uses to search old chats itself |
| Business helper with CEO, CFO and others | Roundtable roles (debate, writers' room, red team), accounting, scenarios, people reminders | Worth adding: a "Business team" Roundtable (CEO, CFO, marketing, compliance, sales) plus business skills. Compliance answers say they are not legal advice |
| Proper code debugging | Test-first loop, review-and-fix pass, coding loops | Worth adding: a debug mode that reproduces the bug, reads the error, tests one cause at a time and proves the fix |
| Local file organizer and asking about files on the computer, any model | Work-folder organizer, documents folder for courses, knowledge base from links, Windows shell with folder limits | Worth adding: pick a folder on Windows or the phone, Atlas indexes it, answers questions and suggests a tidy-up for your yes. Text works with any model; pictures need one that can see |
| openclaude (coding agent for many model providers) | Atlas already has its coding agent, tools and providers | Not needed |
| OpenMAIC (AI classroom from a topic or document) | Tutor, student and quiz Roundtable, lessons, course screens | Partly there. Optional: "make a class from this document" with slides and a quiz |
| academic-research-skills (research, paper writing, peer review) | Literature review screen, APA, rubric and matrix tools | Partly there. Worth adding: a simulated peer review Roundtable |
| Budibase (low-code internal apps) | Overnight mini-apps, multi-step helpers, database browser | Not needed |
| promptflow (LLM flow builder) | Multi-step helpers and workflows | Not needed |
| context-mode (keep big tool output out of the chat) | Tool results are cut at 24,000 characters | Worth adding: big results are saved aside and the model gets a summary it can search, so long jobs keep their memory |
