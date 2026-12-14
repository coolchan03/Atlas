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
| Several canvas widgets at once | built Dec 14: each placed widget keeps its own design, chosen in the maker. Device |
| Alex's four widgets as starters: UV pills 7am to 7pm, two YouTube Music playlists on shuffle, latest news | built Dec 14. Device |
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

## Ideas from Alex, Dec 14 (built Dec 14 unless marked not needed)

The linked projects were read only as inspiration. Several carry licences that bar copying (CC BY-NC, ELv2), so anything added is written fresh.

| Idea | In Atlas today | Verdict |
|---|---|---|
| Answer-first replies with numbered steps (like i-have-adhd) | No reply-style setting | Worth adding: a "Straight to the point" switch in chat settings that works with any model. Built: Straight to the point, in Appearance |
| Prompt improver on the pencil icon | Only for picture prompts | Worth adding: an Improve button in the message box that rewrites what you typed, shown before sending. Built: Better prompt for the AI, first item under the pencil in the message box |
| Marketing and copywriting skills | Writing coach, tone rewrite and email reply skills; SKILL.md import exists | Worth adding: a small built-in set (copywriting, SEO basics, ads, pricing). Built: copywriting, SEO basics, ad copy, pricing page and social posts skills |
| Plans saved to files on long tasks | Big coding jobs show a checked step list; big requests run in steps | Worth adding: the plan is written to the project folder and read again when the chat runs long. Built: work_plan tool, kept in the project's Plan document and added to the prompt |
| Memory search across every chat | Remember tool, ontology, and a chat search screen for the person | Worth adding: a tool the model uses to search old chats itself. Built: search_chats tool (private chats skipped) |
| Business helper with CEO, CFO and others | Roundtable roles (debate, writers' room, red team), accounting, scenarios, people reminders | Worth adding: a "Business team" Roundtable (CEO, CFO, marketing, compliance, sales) plus business skills. Compliance answers say they are not legal advice. Built: Business team Roundtable |
| Proper code debugging | Test-first loop, review-and-fix pass, coding loops | Worth adding: a debug mode that reproduces the bug, reads the error, tests one cause at a time and proves the fix. Built: debug_code tool for the Coder (reproduce, diagnose, fix one cause, rerun) |
| Local file organizer and asking about files on the computer, any model | Work-folder organizer, documents folder for courses, knowledge base from links, Windows shell with folder limits | Worth adding: pick a folder on Windows or the phone, Atlas indexes it, answers questions and suggests a tidy-up for your yes. Text works with any model; pictures need one that can see. Built: Folder helper screen (ask with any model, tidy by kind or topic, undo) |
| openclaude (coding agent for many model providers) | Atlas already has its coding agent, tools and providers | Not needed |
| OpenMAIC (AI classroom from a topic or document) | Tutor, student and quiz Roundtable, lessons, course screens | Partly there. Optional: "make a class from this document" with slides and a quiz. Built: Class from a document Roundtable |
| academic-research-skills (research, paper writing, peer review) | Literature review screen, APA, rubric and matrix tools | Partly there. Worth adding: a simulated peer review Roundtable. Built: Peer review Roundtable |
| Budibase (low-code internal apps) | Overnight mini-apps, multi-step helpers, database browser | Not needed |
| promptflow (LLM flow builder) | Multi-step helpers and workflows | Not needed |
| context-mode (keep big tool output out of the chat) | Tool results are cut at 24,000 characters | Worth adding: big results are saved aside and the model gets a summary it can search, so long jobs keep their memory. Built: long results kept aside, read_tool_output pages through them |

## Job search, Roundtable roles and everyday use (Alex, Dec 14; built Dec 14)

Alex is applying to jobs now and uses Claude and ChatGPT mainly to build apps, think through ideas and look things up, so those come first. Linked projects (agency-agents, ai-job-search, Smart-AI-Resume-Analyzer) were read only for ideas.

### Job search

| Idea | In Atlas today | Verdict |
|---|---|---|
| Application kit from a job posting: research the company, rewrite the resume for the role, write a cover letter, kept together per job | Resume review and a keyword check against a posting | Worth adding, first. The rewrite is shown before saving and every claim comes from the person's own resume. Built: Jobs screen and job tool |
| Mock interview from the role description (hiring manager, future teammate, HR screener, CEO), with feedback on each answer | Roundtable has an Interview format, but it writes life stories | Worth adding, second. Works by voice too. Built: Mock interview Roundtable |
| Resume roast: hiring manager, a recruiter skimming for six seconds, a rival applicant, CEO and an ATS checker critique it, then it is edited over rounds until they approve | Critique and revise format, review step on turns | Worth adding, third. Built: Resume roast Roundtable |
| Application tracker: each job's stage, dates and a follow-up reminder | People reminders and the CRM | Worth adding, using the same reminders. Built: Jobs screen stages and follow-up reminders |
| Salary negotiation practice with a recruiter | Nothing | Worth adding as a Roundtable format. Built: Salary talk Roundtable |
| ATS score and skills gap (from Smart-AI-Resume-Analyzer) | Keyword check | Partly there, folds into the application kit. Built: part of the job kit |
| Many specialist agent personas (agency-agents) | Twelve built-in agents | Partly there. A few could be added: product manager, frontend developer, security reviewer, growth marketer. Built: product manager, security reviewer, frontend developer, growth marketer |

### New Roundtable role sets

| Format | Roles | For |
|---|---|---|
| Resume roast | Hiring manager, recruiter, rival applicant, CEO, ATS checker | Job search |
| Mock interview | Hiring manager, teammate, HR screener, CEO | Job search |
| Salary talk | Recruiter, coach | Job search |
| App planning room | Product manager, engineer, designer, first user | Turns an app idea into a spec and task list the coding tool can start from |
| Idea stress test | Investor, customer, competitor, engineer | Thinking an idea through before building |
| Code review panel | Security, speed, readability reviewers | Before shipping code |
| Business team | CEO, CFO, marketing, compliance, sales | From the earlier list |

### Gaps for everyday use instead of Claude and ChatGPT

| Gap | In Atlas today | Verdict |
|---|---|---|
| Quick answers that search first and show sources, with one tap to go deeper | Web search tool, deep research report | Worth adding: a quick-answer mode for "what is" questions. Built: Quick answer screen |
| Ask a stronger model for one hard question | A remote server can be set up | Worth adding: a button on a reply that asks the remote model the same thing. Built: Ask a stronger model in a reply's menu |
| From idea to app in one path | Coding agent, previews, overnight mini-apps | Worth adding: App planning room hands its spec to the coding tool, with the plan kept in a file. Built: App planning room has Start building |
| Answer-first replies, prompt improver, search of old chats, debug mode | See the earlier list | Already on the list above |

## Alex's consulting and bookkeeping/tax business (Dec 14; built Dec 14 as My practice)

Already in Atlas: several companies' books (accounts, journal entries, bank import and reconciliation, receivables, budgets, cash forecast, invoices as PDF, contractor payment totals, tax-period summary, month-end checklist), the Accountant agent, the CPA course, people reminders and company watchers. Legal and tax answers say they are not professional advice and point to the source.

| Idea | In Atlas today | Verdict |
|---|---|---|
| Client list for the practice: each client's books, documents, deadlines and notes in one place | Several companies' books, separate from contacts | Worth adding, first. Built: My practice |
| Deadline calendar per client (filing and payment dates the person enters or confirms), with reminders | Scheduled tasks and reminders | Worth adding. Built: My practice deadlines with reminders |
| Client intake: a questionnaire and a list of documents to gather, sent by the person | Nothing | Worth adding. Built: My practice intake list (the person sends it) |
| Proposals and engagement letters from the person's own templates, shown for review; signing stays with them and the client | Nothing | Worth adding. Built: My practice letters from the person's templates, drafts only |
| Time and billable hours per client, turned into an invoice | Invoices as PDF, no time tracking | Worth adding. Built: My practice time and invoice text |
| Business setup checklist (registration, licences, insurance, bank account, software) the person confirms for their own state | Nothing | Worth adding, as a checklist with sources, not advice. Built: My practice setup checklist (not legal advice) |
| Finding clients: an ideal-client profile, outreach drafts the person sends, a simple pipeline | CRM and people reminders | Worth adding, using the CRM. Built: My practice ideal client, outreach drafts and pipeline |
| Pricing: hourly, fixed or monthly packages, with a break-even check | Scenarios workflow (break-even) | Partly there; a pricing helper is worth adding. Built: My practice pricing with break-even |
| Business team Roundtable (CEO, CFO, marketing, compliance, sales) | Not yet | Worth adding, from the earlier list. Built: Business team Roundtable |
| Website and marketing copy | Writing skills | Covered by the marketing skills on the earlier list |

## Widget maker compared with KWGT (Dec 14; built Dec 14 unless marked)

Built Dec 14, all still to be tried on a phone:

1. Each home-screen widget keeps its own design, with a list of placed widgets and a button to place a new one.
2. Drag to move and pinch to resize on the canvas, undo and redo, duplicate, and groups that hold layers in rows, columns or free.
3. Phone data: now playing with cover color and progress, notifications, Wi-Fi, mobile and Bluetooth state, ringer, dark mode,
   brightness, next alarm, memory, battery temperature and voltage, sun and moon, calendar, hourly and daily weather incl. UV, web pages.
4. Global values with taps that flip, cycle or set them, for pages, expanding panels and themes.
5. Shapes: triangle, polygon, star, arc, crescent and SVG paths; blur, blend modes, color tints, rotation and scale; a formula on any property.
6. Taps: apps, links, deep links and intent addresses, settings pages, media and volume, torch, broadcasts for Tasker, force update, block taps.
7. Starter widgets to begin from, plus share and paste as text.
8. Your own font file, typed in as its path on the phone. There is no file picker for fonts yet.

Not built, and why:

- Steps and other fitness data: needs Health Connect, not built yet.
- Unread texts, missed calls and email counts: Android limits these to the default texting and phone apps.
- CPU usage and data usage: Android hides CPU use from apps, and data usage needs a special access setting.
- Other apps' home-screen shortcuts: only the phone's launcher can start them; Atlas can open apps, links and settings pages instead.

## Is Atlas professional and fully functional? (Dec 14; not built, Alex picks first)

Atlas does far more than most apps and has 12,000+ automated tests, but most of it has never been tried on a real phone or PC,
and a few things make it look unfinished. Top gaps, most important first:

1. Device testing: a written check of the main flows on a phone and a PC before each release, and fixes for what it finds.
2. The main branch: releases are built from claude/remaining-features while main is months behind, so the GitHub front page,
   README and code people see are out of date. Merge it to main and release from main.
3. First run: one short guided start (pick a model, try a chat, turn on what you want) instead of every feature at once.
4. Settings: group the many switches into a few clear sections with search, and hide the rarely used ones under Advanced.
5. Crash and error reports: the app keeps a local crash journal; add a one-tap way to send it with a bug report.
6. Accessibility: about half the screens label their buttons for screen readers; cover the rest and check text sizes.
7. Speed and size: measure start time, memory and APK size on a mid-range phone and set limits for each release.
8. Look: finish moving every screen to the Quiet look's spacing and type, and check each theme on every main screen.

## Compared with OpenClaw, OpenCode, Claude, Gemini and ChatGPT (Dec 14)

Looked at each one's public docs and feature lists, for ideas only. Items already above are left out.

### Coding agent (built Dec 14 on claude/coding-agent-review; Device)

| Item | Status |
|---|---|
| The coding tool reads and writes the chosen project folder on Windows, not the app's own storage | built |
| Up to 24 tool rounds in a coding chat, so it can write, test, fix and test again | built |
| search_code finds where a name is defined or used before a change | built |
| Test-first and debug mode run the project's own test command (npm test, pytest) in the shell, behind the chat's yes for commands | built |
| A declined save stops the run and says so; long files are edited whole; the model sees the files it changes | built |
| Overnight and scheduled coding runs hold their files for approval instead of saving with nobody there | built |
| A saved work plan counts as the plan a big job needs, also after a restart | built |

### The ten ideas (Alex: "You can add all of them"; built Dec 14 on claude/coding-agent-review unless marked; Device)

| Item | Status |
|---|---|
| 1. Each coding change shown line by line in Agent activity, with one tap to undo | built |
| 2. Type and lint errors fed back right after each edit | built |
| 3. Git steps: a branch per coding chat, a commit per saved step, a pull request the person approves (never merged by Atlas) | built, Windows |
| 4. Telegram: pair your own bot, message Atlas from the phone, answers kept in a chat called Telegram; no tools run from Telegram | built |
| 4. WhatsApp and Signal | not possible: WhatsApp offers bots only to registered businesses, Signal has no bot accounts; the Telegram screen says so |
| 5. Approve the PC's commands and file writes from the phone with Telegram buttons; the first answer counts, the other side is told | built |
| 6. Talk while showing the camera or the screen: phone camera (built earlier) and, on Windows, the webcam or the screen | built |
| 7. Mail and calendar: the phone's calendar already feeds the daily brief | partial: mail is not built |
| 8. Your own commands and checks (/review, /test, a check after every edit) | built |
| 9. LiteRT tool limit: coding chats get 8 tool calls per answer on LiteRT, other chats 3 | built |
| 10. One yes approves a whole held overnight change | built |

### Also built Dec 14 (Alex's later asks)

- Live progress lines and a live step checklist while Atlas works, and a summary at the end.
- Databases of any size: 500 rows is one page on screen, with Load more; the AI's own queries read the whole database.
- More graphs (line charts, several series, any table of numbers as a chart) and pictures fetched live online with credit, never stored.
- A "Forget everything about me" button with a confirm step; the GitHub how-to moved into the GitHub screen.
- SQL on Windows only (removed from Android): read only by default, an edit mode with a backup first, the query shown before it runs, and a toggle between writing SQL yourself and asking in plain English (Ctrl+Shift+A, Ctrl+Enter runs).
- Office files: Word edits keep fonts, pictures and layout; the AI creates new Word, Excel and PowerPoint files.
- PDFs: rotate, remove, move and add pages, add text, change text, join files. Changed text is covered with a white box and new text, so the old words are still inside the file.
- Windows keyboard shortcuts with a list on Ctrl+/; Enter sends in the chat box and Shift+Enter adds a line.
- Home search finds every page, every setting (it opens the page and points at the setting) and words inside chats (it opens the chat at the match).
- Fixed the canvas widget code that broke the Android build.
