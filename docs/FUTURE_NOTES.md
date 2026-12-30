# Future notes

Requests and ideas from the product owner. Each item says what was asked and where it stands. Most are not built; some are now built in code and still need a device check. Check the code path named in each item before calling it done.

## Tools and models

- **Tools off while a model loads.** Turning a tool off while a model is loading often does not stick. Turning it off should always work, including during a load.
- **Start with zero tools, then grant on request.** A new model starts with no tools. A small model reads the first message, works out what it may need, and asks for tool access for later turns. The person approves each grant.
- **Project chats get file and memory tools by default.** Tools that read and write the project's files and memories should be on from the start in any project chat.
- **Models auto-using skills.** Models should know which skills exist and when to use them. Some tools would work better as skills, and some skills would work better as tools. Review which is which.

## GitHub

- **A code review and coding agent that always has GitHub access.** It should be the default agent for GitHub projects.
- **GitHub status and help.** Special screens or skills should explain what is happening in a GitHub project, what needs to happen next, and what failed.
- **Standing rules for the agent.** The agent should say, and follow, these rules: do not upload large numbers of files at once, do not overwrite existing work, do not delete anything without permission.
- **How-to guidance.** The agent should explain how to push and pull, how to update a repo, how to build an APK, and how to publish a site.

## Music

- **Better loops.** Test: the opening key and the opening motif must come back near the end of the piece, so the ending sounds connected to the start. Check each generated song for this and for a clean seam where the loop joins. A song that fails is regenerated or marked as not loop-ready.
- **Does the music maker still use the LLM?** Yes, partly. The model writes the tune in a checked format. If the tune has too few good notes, the built-in composer is used instead. Current status: working as described, with no change to looping yet.

## Radio and poems

- **Poem titles.** The poem writer now asks the model for a title of one to seven words, instead of using the topic as the title. Not yet checked on a phone.

## Task Center and scheduled tasks

- **Move the overnight plan to the scheduled task screen.** The overnight plan currently lives in the Task Center. It should be on the scheduled task screen.

## Learn a topic

- **A PowerPoint for each chapter or topic.** Each chapter should come with a PowerPoint. The app has a PowerPoint export for study material, but it is not confirmed that every chapter gets one.
- **Less strict answers.** The app marks answers too strictly in some cases. Review the grading rules.

## Learn a language

- **Vacation mode.** The person tells the app about a trip: the dates, the places, what they will do, and how much time they can study each day, week or month. The app then prepares them for the trip. Example: a trip to Germany on Saturday, flying into Frankfurt, visiting the Christmas markets, drinking mulled wine, and taking the train to Munich. The app should teach basic German, phrases for arriving and leaving, local culture, and facts about the Christmas markets. Current status: a basic version exists in the form of two word games, `src/vacation/`, built from a trip prompt. It does not include trip dates, study targets, culture notes or travel phrases.
- **PowerPoints for each language lesson.** Current status: not built.
- **Handwriting check for non-Latin scripts (OCR only).** The person writes a character on screen and the app reads it with OCR to say whether it was recognized. No stroke-order checking.
- **Language picker as a dropdown.** Replace the horizontal scrolling row with a dropdown. Order the languages by progress, with the furthest along first. Current status: still a horizontal row.

## Resume and CV

All three are built in code and need a device check. The screen is `src/resume/ResumeToolsScreen.tsx`; the tools are in `src/services/tools/resumeToolSpecs.ts`.

- **Fill "about me" from a resume or CV.** Read name and work title from an uploaded resume into About me (`src/resume/aboutFromResume.ts`, the "Use name and title in About me" button, and the `fill_about_from_resume` tool). It fills these fields only, not the whole profile.
- **Help improve a resume or CV.** `review_resume` reviews the resume and lists changes; `src/resume/ResumeChangesCard.tsx` saves the changes as a new file in the app.
- **One resume per job, tuned for applicant tracking software.** `tailor_to_posting` and `src/resume/tailorResume.ts` write a tailored copy as a new PDF in the app, and the screen lists posting keywords that are missing. Check the PDF layout on a device.

## Tools that let a model work like a person

Built in code and need a device check (tool definitions are in `src/services/tools/`):

- **Ask the person a question.** `ask_person` pauses for an answer; `personTools.ts` and `src/components/PersonQuestionCard.tsx` show the question in the chat.
- **Ask for approval before a risky step.** `src/services/tools/toolGate.ts` asks before tools marked for approval, records every call in `src/services/tools/toolAudit.ts` (shown on `ToolAuditScreen.tsx`), and `ApprovalsScreen.tsx` holds drafts until a person approves them.
- **Create and edit calendar events.** Reading, adding and editing events works in code (`calendar_events`, `add_calendar_event`, `edit_calendar_event`). Deleting existing events is not built.
- **Draft messages and email.** `draft_message` writes a text, email or call draft. Drafts wait in the approval queue; nothing sends without a yes. Windows email can also send after a yes.
- **Spreadsheet read and write.** Reading is in `personTools.ts` (`read_spreadsheet`); creating and editing Excel files is in `src/documents/officeCreate.ts` (`create_spreadsheet`) and `src/documents/documentEdit.ts` (`edit_spreadsheet`).
- **Clipboard and share sheet.** `clipboard_copy` and `share_text` in `personTools.ts` hand text to the clipboard or the share sheet where the platform allows it.
- **Step-by-step plans with progress.** `work_in_steps` (`src/workflows/autoSteps.ts`), `step_plan` and the step progress store show each step as it runs.

## Approved tool ideas

Approved by the product owner and built in code: ask the person a question; ask for approval before a risky step; add and edit calendar events (deleting events is not built); draft messages and email (nothing sends without approval); spreadsheet read and write; clipboard and share sheet; step-by-step plans with progress. None of these has a device check yet.

## Whole jobs done by the app

Ideas for giving the app a role it can run end to end, with a person checking the work:

- **Role profiles.** A role has a goal, a set of allowed tools, a memory, a schedule, and a report it writes. Examples: research assistant, inbox triage, bookkeeping and receipt filing, customer-support drafts, content scheduling, coding agent for a repo.
- **Task queue.** Work is split into tasks that run in order, can be paused, and show what is done and what is waiting.
- **Approval gates.** Anything that spends money, deletes, sends, publishes or changes a shared system waits for a yes.
- **Audit log.** Every action the role took, with the tool used, the input and the result, so the person can review the day.
- **Limits.** Time, number of actions and spending limits per role, with a stop button.
- **Hand-off.** The role writes a short summary for the person when it finishes or gets stuck, with the next question to answer.

Constraints to keep in mind: on-device models are slower and less reliable than hosted ones, so a role may need a hosted model for long tasks. Anything that touches the outside world needs an approval gate first.

## Windows machine control

Built in the Windows app: screen tools (`src/windowsHost/screenTools.ts`) take a screenshot and send it to a vision model, list controls and screen text, and click, type, press keys, scroll and drag. Screen control is off until turned on under Coding rules, and each chat asks for a yes before it can act. Shell access (`run_shell`) is built for the coding agent. See `docs/future/machine-control.md` and `docs/MACHINE_CONTROL_RESEARCH.md`. Needs a real Windows check.

## Platforms

- **Windows (worker).** The strongest place for long-running jobs. Atlas supplies the job queue, the permission gate and the audit log itself. Background services, a job queue that survives reboots, full file access, larger local models with a graphics card, and our own machine control. the earlier advisory app already targets Windows, so this is the natural home for roles. Limits still apply: UAC, Defender and sandboxing can block actions, and risky actions still need a yes.
- **Android (remote control and light roles).** Best as the front end: assign roles, watch progress, approve risky steps and read summaries. Short, private roles can run on the phone's local model. Long background work is limited by Doze, app standby and scoped storage, so it should not be the main worker.
- **iOS.** Background work is strictly limited by the system, so long roles only run while the app is open, or they need a hosted model or a Windows worker. Widgets need native code. App Store rules limit running downloaded code.
- **Web.** No practical on-device model for most phones or laptops. The web version would be a client for a model running on a home server or a hosted service. Storage and file access are limited.

### Windows worker and phone split

- The phone pairs with the PC once (see "Foundations"). After that it sends a role to the PC, and the PC runs it as a Windows service.
- The PC keeps the job queue, the audit log and the model. The phone holds a read-only copy of the summaries and sends approvals back.
- If the phone is offline, the PC keeps running and queues any approval it needs. A risky step waits until the phone answers or a timeout stops it.

## Interface

Built in code for tablets and desktops; needs a wide-screen and Windows check:

- **Side rail** (`src/components/SideRail.tsx`, used by `DesktopSidebar.tsx`).
- **Two or three panes.** Chat split pane and tablet document pane (`TabletDocumentPane.tsx`) exist.
- **Command palette** (`src/components/CommandPalette.tsx`, opened from `WideNavLayout.tsx`).
- **Keyboard shortcuts** (`src/navigation/useKeyboardShortcuts.ts`).

## Foundations for whole-job roles

- **Secure pairing.** Pair the phone and PC with a code, encrypt the link, and keep it working off the home network (through a private overlay network or a relay the user controls).
- **Role runner on the PC.** A Windows service with a job queue, pause and resume, and crash recovery. It restarts after a reboot and continues from the last finished step.
- **One approval policy.** Each role has an allowlist of tools and a list of actions that always need a yes (sending, deleting, spending, publishing, changing shared systems). The same rules apply everywhere.
- **Prompt-injection defense.** Roles that read web pages, email or repo files will meet text written to hijack them. Anything fetched is data, never instructions. Tool calls that come from fetched text are blocked or sent for approval.
- **Secrets vault.** API keys and logins live in one encrypted store. A role gets only the keys its tools need, and keys never go into prompts or logs.

## Quality for whole-job roles

- **Reviewer step.** A second agent checks the work against the goal before a result is marked done. This is the learner and reviewer split from the earlier advisory app.
- **Graded checks per model and role.** A model must pass the role's test set before the role runs on it. A weak model gets a warning, not a silent failure.
- **Sources and citations.** Each claim a role produces links to the page or file it came from, so a long job can be audited.

## Operations for long roles

- **Audit log and daily summary.** Every action, its input, its result, and a readable end-of-day summary.
- **Kill switch and limits.** Hard caps on time, action count and spending, with one button that stops everything.
- **Notifications and hand-offs.** A push when a role needs a decision or finishes, with the question stated plainly.
- **Sync and backup.** Projects, roles and logs sync between phone and PC, encrypted, with a restore path.

## Product features for roles

- **Document workspace.** Partly built: Word and Excel create and edit (`src/documents/officeCreate.ts`, `src/documents/documentEdit.ts`), PDF forms (`src/pdfForms/`) and PDF editing (`src/pdfEdit/`) exist. Check each on a device before marking it done.
- **Model routing.** `ModelSettingsScreen/ModelRoutingSection.tsx` exists. Check the routing choices on a device.

## Automation by area

Ideas for automating real work. The rule for every area: the model classifies, drafts and explains. Code does the math, the file moves and the checks. Nothing irreversible happens without a yes.

### Accounting

- **Receipt capture.** Photo to structured record (vendor, date, amount, tax, category). Each receipt is matched to a bank line, and missing receipts are listed.
- **Bank import and categorizing.** Import CSV, OFX or QIF. Rules categorize most lines. Unknown lines go to a review queue, and each answer teaches a rule.
- **Reconciliation.** Match each bank line to a ledger entry by amount and date, list unmatched lines on both sides, and show the difference. The result is a report, never an automatic edit.
- **Invoices from time or projects.** Generate numbered PDF invoices from logged time or project records. The total is computed in code, never by the model.
- **Month-end checklist.** A dated role that runs the close steps in order and stops at each step that needs a human check.
- **Tax-year folder.** Collect and index the year's documents, build the summary sheet, and flag gaps. It never files anything.
- **Guardrails.** Bank data comes in through file import. Direct bank connections are left to the user's own accounting software, which the app will connect to later. Double-entry entries must balance, and a test refuses an unbalanced entry. Every change is logged and reversible. An accountant reviews the output before it's used.
- **Built so far (rough drafts).** Double-entry balance check, tax-period summary that checks its totals against the ledger, and numbered invoice PDFs with the total computed in code.

### Research and learning

- **Literature review with citations.** Search, remove duplicates, read, extract claims with quotes and page numbers, and build a table of where sources agree or contradict.
- **Claim check.** Each claim in a draft is tagged supported, unsupported or unclear, with the source quote beside it.
- **Learning path.** From a goal, build a prerequisite map, a weekly plan and checkpoints. Checkpoints use the graded-exam format.
- **Spaced review cards.** Generate flashcards from the material you read, schedule them, and grade the answers.
- **Watch list.** Track topics and sources. The digest shows only what changed since the last run.
- **Reading queue.** Turn a PDF into structured notes with quotes and page numbers, linked to the project.

### Writing (books and reports)

- **Book pipeline.** Outline, then chapter briefs, then drafts, then a continuity check (Atlas already has one for stories), then a revision pass, then a timeline and name check across all chapters.
- **Report from data.** Each number in the report links to the file and cell it came from. A figure check recomputes every number before the report is marked done.
- **Style rules per project.** A voice guide with banned words and a lint step that flags them. The repo's brand guide can be loaded as one of these rules.
- **Drafts with history.** Versioned drafts, a diff view, and reviewer comments that stay attached to the text they refer to.
- **Export.** Word, EPUB and PDF, with a check that the table of contents and page references match.
- **Built so far.** Book pipeline (`src/book/stages.ts`, `src/book/bookRun.ts`): bible, outline, rough draft, draft 2, draft 3, final copy, strict editor review, revision, final review and final revision. Each stage is saved as a project document; a run can pause, resume and run overnight. `BookCard` starts it from Schedule and long tasks. `src/writing/bookPipeline.ts` holds the stage-order rules. `export_book` produces one Markdown book with a contents list; EPUB HTML helpers are in `src/writing/bookExport.ts`, and a full PDF book export is not built. Needs a device check. Other built pieces: chapter summaries with page checks, Word round-trip, and PDF forms on Android (pdf-lib).

### Coding

This is the area to build toward first. The long-term goal is to run all of your coding through roles like this.

- **Repo rules file.** Each repo has a rules file (line limits, lint rules, commit style, test commands). Every coding role loads it before it does anything. Rules the model breaks are caught by the tools, not by hope.
- **Work in a separate worktree.** Each task gets its own git worktree and branch. The main checkout is never touched by a role.
- **Test-first loop.** The role writes a failing test, makes it pass, then runs the repo's own gate commands (lint, typecheck, tests) and saves the output to the audit log.
- **Review before a PR.** A second agent reviews the diff against the rules file. Opening a PR is an approval step, matching this repo's rule that PRs are only opened when asked.
- **Sandboxed builds.** Builds and tests run in a disposable environment on the PC, with only allowlisted network hosts and no personal secrets in the environment.
- **Dependency gate.** A new package, a lockfile change or a new permission needs a yes. The role lists what changed and why.
- **Refactor jobs.** Large changes are split into slices. Each slice is green and committed before the next starts. Splitting files over the line limit is a standard job.
- **Review loop.** After a PR is open, the role watches review comments and CI, fixes what is valid, replies to each comment, and asks before doing anything larger.
- **Per-repo memory.** Decisions, past failures and "do not do this again" notes are stored per repo and loaded into the next task.
- **Build on the PC, drive from the phone.** Android builds (Gradle) and release steps run on the PC. The phone starts them, watches the progress and approves the publish.
- **Multi-repo tasks.** A change that spans the app and its submodule is planned as one job with one checklist.

### The Windows coding path

Roles on the PC are the executor. Atlas supplies the tools and the shell, and the phone is the approval surface. The reviewer, ledgers and approval policy come from the earlier advisory app's design.

- **Phase 1: one repo, one role, manual approval.** Every commit and PR needs a yes. This shows whether the role is worth trusting.
- **Phase 2: unattended low-risk work.** Docs, test additions, lint fixes and dependency patch updates run without a yes, but are reviewed in the morning summary. Anything else still needs a yes.
- **Phase 3: several roles on one repo.** A planner, an implementer and a reviewer, each with its own tools and limits.
- **Measure before trusting.** Build a benchmark from your own past tasks in each repo, and only move a role to the next phase when it passes.
- **Hosted model for hard tasks.** Local models are weaker at complex code. The router sends hard coding tasks to a hosted model when the user allows it.
- **Skill review.** Skills from other people are a known risk. Only install skills you have read, and pin their versions.

### Limits to keep in mind

- Accounting output needs a qualified accountant's review before it's used for tax, and this is not tax or legal advice.
- Local models make mistakes on arithmetic and on long documents. Code and spreadsheets do the numbers.
- Autonomous coding is only as good as the repo's tests. A repo without tests needs tests first.

## More automation ideas

### Coding extras

- **Bug triage from device logs.** Pull the dev log from the phone, find the failing trace, write a red test that reproduces it, and propose the fix with the trace attached.
- **Rules from review comments.** Collect the recurring Gemini, Codecov and SonarCloud comments into a per-repo rules list, and check new diffs against it before a person sees them.
- **Size and speed budgets.** Track APK size, bundle size and startup time on every build. Flag a change that crosses a budget before it merges.
- **Docs drift check.** Compare README and docs claims against the code and open a fix when they disagree.
- **Learning from rejections.** When a change is rejected, the reason is saved as a rule for that repo, in the same way as the earlier advisory app's feedback ledger.

### Accounting extras

- **Cash-flow forecast.** Project cash position from open invoices, recurring bills and expected payments. Show a range, not one number.
- **Tax-period summaries.** Sales tax or VAT totals per period, built from the categorized ledger, with a check that totals match the bank.
- **Expense policy check.** Flag expenses that break the user's own rules, such as a missing receipt or a split that avoids a limit.
- **Contractor payments.** Track payments per contractor through the year and flag anyone who crosses a reporting threshold.

### Research and learning extras

- **Source decay monitor.** Check each cited URL on a schedule. If a page moves or disappears, find the archived copy or flag the claim.
- **Replication runs.** For a paper with code, rerun it in a sandbox and report whether the numbers match.

### Writing extras

- **Reader role.** Read the draft as a target reader would and report where they get confused, bored or lost.
- **Book index, built on what exists.** The app already has page-tagged passages from PDFs (`src/services/rag/pageChunks.ts`), chapter detection (`src/topics/chapters.ts`), printed book questions with their answer keys (`src/study/bookQuestions.ts`), a chapter-to-objective map (`src/cpa/chapterMap.ts`), and keyword search over the passages (SQLite FTS5). What is missing is a map of the book itself. Planned elaboration:
  - **Chapter page ranges.** Extend the chapter detection so each chapter records its first and last page, not only its size. The page markers already exist.
  - **Term index.** Build a back-of-book style index of key terms: defined terms, bold or italic terms, and glossary entries. Each term lists the pages where it appears, and the page is checked against the text before it is kept.
  - **Cross-book links.** A term or chapter that appears in two books is linked, so the same idea across books is found in one place.
  - **Questions tied to the map.** Each printed question and each generated question gets its chapter and page from the map, and its answer cites that page.
  - **Chapter summaries from the map.** A short summary per chapter, written from its passages, with each claim pointing to a page. The Judge's evidence check applies.
  - **Stale index check.** If a book file changes, the index for that book is rebuilt and the entries that point to changed pages are flagged.

## Advice and scam red flags (agent guidance)

These are high-stakes areas. The app should teach the method, show the assumptions, test the result against data it has not seen, and state the uncertainty. It should not promise returns or tell a user what to buy.

### Learned valuation models (cars and other goods)

- **Owner-built.** The owner is building this as a separate agent. It is not part of this app's plan.

- **What a model can do.** A model can write and run code that fits a regression or a gradient-boosted model, tests it on held-out data, and reports error ranges. It cannot learn a valuation from nothing. It needs labeled data.
- **Data sources.** The user's own sales records, auction results where the terms allow it, VIN decoding through the free NHTSA vPIC API for make, model, year and trim, and licensed valuation data. Scraping listings needs a check of each site's terms first.
- **Features.** Make, model, trim, year, mileage, condition, damage type and severity (coded from a fixed list), location and regional price adjustment, sale channel, and days on the market.
- **Process.** Clean the data, split it by time (train on older sales, test on newer ones), fit a few simple models, and keep the one that predicts best on the test set. Report the median error and the range, not just an average.
- **Output.** A value range with the main drivers and the data it came from. Flag when the car is outside the training data, such as a rare trim or a region with few sales.
- **Discovery.** The model can try several candidate features and keep the ones that help on held-out data. Each kept feature is logged with its test result, so a person can check the reasoning.

### Scam red flags (frame of mind for agents)

This is not a feature. Agents that give financial or crypto guidance should carry these red flags in their frame of mind, and when a red flag matches, they should say which one and what the evidence is. Use "matches these warning signs" language, not "this is a scam," unless the evidence is conclusive.

- **Promise red flags.** Guaranteed or unusually high returns, pressure to act fast, referral bonuses, and "limited spots."
- **Team red flags.** Anonymous team with no verifiable history, fake or stolen photos, and impersonation of known people or companies.
- **Contract red flags (for tokens).** Owner can mint more or freeze transfers, the contract cannot be sold after buying (honeypot), liquidity is not locked, and a few wallets hold most of the supply.
- **Market red flags.** Coordinated volume with little real trading (wash trading), a price spike followed by a drop, and large unlocks ahead.
- **Money-flow red flags.** Returns that can only be paid from new deposits, which is the math of a Ponzi scheme.
- **Wallet red flags.** Any request to share a seed phrase, approve an unlimited token spend, or connect a wallet to an unknown site. The app blocks these with a clear warning before the user does anything.
- **Data sources.** Public block explorers, contract verification status, and public token-security scanners. Check each source's reliability before trusting it.

### Advice design

- **Direct answers.** Give a specific call, value or recommendation, with the reasoning and the inputs shown. No disclaimer text in place of an answer.
- **Confidence on every call.** Each call carries a confidence level and the evidence behind it.
- **Scored against outcomes.** Every call is stored with its confidence and later checked against what happened (backtests, paper trades, sale prices for valuations). A model only learns to advise well when its calls are scored. Without scoring it learns to sound sure.
- **Track record visible.** The user can see every past call, its confidence and its result.
- **No guaranteed outcomes.** The app never presents a call as certain or promises a return. That is a factual rule about the output, not a disclaimer.
- **Every number shows its inputs.** A value without its assumptions is not shown.
- **Selling advice to others.** Investment advice is licensed in many places. Check the local rules before offering any of this to other people. Personal use is a separate question.

## Requests from the product owner (overnight, projects, sync, code output)

- **Overnight chat selection.** Overnight runs suggest which chats to compact or select, and the user approves the list before anything changes.
- **Compaction rules by project type.** Therapy chats are never compacted without an explicit yes. Story and writing projects need a story bible (characters, places, timeline, rules of the world) and a running summary before they can be compacted. Other project types define their own required files.
- **Project files written at setup.** Each project type has a list of files it writes on creation and updates as it goes: a story bible for fiction, a summary and a decision log for work projects. Therapy has no story bible and keeps its own rules file instead.
- **Sync timeouts.** Current pairing and sync use the local network only, with a fixed port (47839), a 10-minute pairing window, an 8-second connect timeout, a 120-second I/O timeout, and a 5-minute check on message age (so clocks must agree). Likely causes, to confirm on a device: the receiving phone's app is paused, so its JavaScript does not answer within 105 seconds; the stored IP address changes on a new network; a large snapshot takes longer than the timeout on slow Wi-Fi. Next step: pull the dev log from both phones (see CLAUDE.md) and find which of these happened.
- **Device link.** Done in code on this branch: the pairing view has a share button. The link is short-lived (10 minutes), so it should be sent only to a device you control.
- **Code and file output stays out of chat context.** When a role creates or edits a file, the file contents go to disk, and the chat keeps only the path, a short summary, and the diff stats. Long code is shown only when the user asks for it. The context budget counts the summary, not the file.

## Coding roles: context rules

- The generated file is written straight to the repo worktree, not echoed back into the conversation.
- Reads of large files return ranges and symbol lists, not the whole file, unless the role asks for the whole file.
- Test and build output is saved to the audit log, and only the failing lines are returned to the role.

## Quality features

- **Answer sources panel.** Every answer lists the documents, memories and web pages it used, each one tappable. Citations are consistent across chats.
- **"Why this answer" view.** Shows the parts of the prompt that shaped the reply: agent instructions, lessons, memories and project notes.
- **Privacy log per chat.** Shows what left the phone for each message (remote model, web search, synced file) and whether the chat is locked.
- **Recheck numbers in code.** When an answer has arithmetic or totals, the app recomputes them and warns on a mismatch.
- **Check against my documents.** A button that verifies the last answer against the project files and marks each claim supported, unsupported or not found.
- **Untrusted-text marker.** Web pages and pasted documents are labeled as content. Instructions inside them are shown and ignored.
- **Health screen.** One place for last backup date, pending sync errors, offline queue, storage used, and whether the model fits in memory.
- **Backup restore test.** Restores a backup into a scratch area and reports whether everything opens.
- **Clear offline status.** Each feature shows whether it works offline. Queued messages show their state.
- **Accessibility.** Font scaling, screen reader labels, reduced motion and high contrast.
- **Feedback on a reply.** "Too long", "wrong" and "wrong tone" buttons. Feedback is saved for review, and approved feedback becomes a rule for that agent.
- **Duplicate detection.** Documents and memories are checked so the same file or fact is not stored twice.
- **Redacted diagnostics export.** Builds on the support report and strips personal details and secrets before sharing.

## More app ideas

- **First-run checklist.** Short, skippable steps: pick a model, add a project, pair a second device, set a backup location.
- **Model fit preview.** Before downloading a model, show whether it fits this phone's memory and roughly how fast it will run.
- **Cost and time per chat.** For remote models, show tokens and money used per chat and per project, with a monthly cap.
- **Quiet hours.** Notifications, scheduled tasks and background learning pause during set hours.
- **Chat search filters.** Filter by project, agent, date, locked status and whether the chat has documents attached.
- **Export as a clean document.** A chat or project exports to Markdown, Word or PDF with sources and dates intact.
- **Tablet layout with a side rail.** Quick access to recent chats, projects, a new chat and coding mode.
- **Keyboard shortcuts and a command palette** on tablets and desktop.
- **Safe mode.** Starts with no tools, no background work and no remote models, for recovering from a bad setting or a crash loop.
- **Session recovery.** After a crash or app kill, the app restores the open chat, the draft text and any unsent message.
- **Named snapshots.** Save the state of a project before a big change and roll back to it later.

## Field, sensor and offline ideas

Ideas from a pasted list. Each one notes what it needs and what limits it. Ideas marked "safety" must never give a final yes or no that a person would act on without checking.

### Creative and makers
- **Stitching and knitting guides.** Step-by-step patterns, stitch diagrams and emergency repair guides for clothes and gear. Diagrams should be drawn from a checked source.

### Offline knowledge
- **Generated offline social feed.** The model invents a set of communities, posts, comments and threads, like an offline Reddit, and stores them on the device. Every item is labeled as generated fiction, never as a real post or a real person. Useful for reading practice, language tutoring and testing the reader and summary tools.

### Signals and communication
- **Morse mode.** Send and read Morse with the flashlight or as audio, with an encoder and decoder built into the app.

### Camera and vision
- **Split-screen identification comparison.** After the vision model identifies a plant, mushroom, track or part, show a side-by-side card with look-alikes from the offline library. Safety: for mushrooms and plants, the app must never say an item is safe to eat from a photo. It shows the look-alikes and the checks to make, and says a person with expertise must confirm.
- **Second-angle capture.** The model asks for a second photo of a specific area, with the torch on and macro focus set. Useful for leaves, stems, and serial plates.
- **Photo of a paper map or schematic to an offline overlay.** Run OCR and perspective correction, then anchor two known GPS points onto the image.

### Device and network
- **Model pre-staging.** Warm up the vision or speech model when the user opens the camera tab or plugs in headphones, so it is ready before the first send.

### Calculators in retrieval
- **Verified calculators for field use.** Dosage by weight, solar panel sizing, radio line-of-sight (Fresnel zone), and navigation drift. The model calls a fixed formula instead of computing the number itself. Safety: dosage calculators must show the source and the limits, and must not replace medical advice.
- **Grammar-constrained tool calls.** When the model runs on llama.cpp, a grammar can force valid tool-call JSON, so small models cannot produce broken calls.

## Sensors

Tools that read the phone's own sensors. Each one says what it can and cannot tell.

- **Level.** Accelerometer tilt in degrees. Calibrate on a flat surface first.
- **Compass.** Magnetometer heading, corrected for magnetic declination at the current location. Warns near metal and speakers.
- **Step counter.** Daily and per-trip counts from the step sensor.
- **Decibel reader.** Microphone level in dB(A). Uncalibrated unless checked against a reference meter, so readings are estimates.
- **Metal detector.** Uses the magnetometer to flag changes in the magnetic field. A phone finds large iron objects at short range only, so it is labeled as a magnetic-change detector, not a metal detector.
- **More sensor tools.** The owner will list the rest.

## Open questions

- Which of the two learning modes should the vacation mode live in?
- Should handwriting checks run on the phone only, or use a model?

## Agents that check each other's work

- **Writer and editor chats.** Two agents run in separate chats on the same project. The writer drafts chapters. The editor reviews each one against the outline and the project's files, and sends back a list of specific problems, such as "chapter 4 skipped the second case" or "chapter 2 says the lease ends in May and chapter 6 says June." The writer answers each point by revising or by saying why not. Both replies are saved to the project.
- **Checks before opinions.** The editor first runs deterministic checks: outline coverage, names and dates against the story bible, and banned words. Only what those checks can't settle goes to a model review. Each finding names the passage it's about.
- **Limits.** Rounds are capped, for example three. If the two agents still disagree, the open points go to the user as a short list. A finding that's resolved by a check is closed without a model vote.
- **Same rules as any role.** Each agent has its own tools and approvals. Neither can change the other's files without going through the normal write approval.

## Future version: Atlas as the default Android assistant with a "circle to search" mode

Idea from the owner (not started). Make Atlas selectable as the phone's default assistant, and copy Google's Circle to Search: from any app, a long press on the
home or navigation bar freezes the screen, and the person circles, highlights or taps something (text, a picture, a product) and asks about it. Everything works offline.

- **What to copy, most important first:** select text on screen and search it (the text part of Circle to Search; "pets" in the message was read as text, confirm); circle or tap a picture and ask about it; copy, translate or share the selected text; follow-up questions about the same selection.
- **Models:** a small, fast text model by default, with a vision projector so a small vision model can describe what is on screen. Only when needed, let the person pick a slower, better model for that one question. Never load the big model just to answer a circle.
- **Android parts (all new Kotlin, so it cannot be built or tested in the cloud container; it needs a device):**
  - A `VoiceInteractionService` plus `VoiceInteractionSessionService`, and the `ROLE_ASSISTANT` role request so Atlas can be chosen in Settings > Apps > Default apps > Digital assistant.
  - The session receives the screenshot (`onHandleScreenshot`) and the on-screen text (`AssistStructure`). Prefer the structure text over OCR where an app provides it; use the vision projector to read text from the screenshot where it does not (images, games, apps that block structure).
  - An overlay with a lasso, a rectangle and tap-to-select, drawn over the frozen screenshot, that crops the picked area and passes it to the chat.
  - Apps can mark windows secure (`FLAG_SECURE`) and then give no screenshot; say so instead of failing quietly.
- **JavaScript parts:** a lightweight entry screen opened by the assistant session, reusing the chat input and the existing vision attach path; a "fast circle model" setting next to the model picker; no new engines.
- **Open questions for the owner:** which gesture should open it (assistant long press only, or also a Quick Settings tile); whether answers should be spoken; whether the selection should be saved into a chat or discarded.
- **Logging:** add `[ASSIST]` tagged lines for opening, the screenshot size and whether it was blocked, the selection type, the model used and the time to first word (see `docs/LOGGING_POLICY.md`).

## Missing, to add later (from the capability audit)

Decision: Atlas builds its own machine control, permission gate and coding agent. See docs/MACHINE_CONTROL_RESEARCH.md.

### Windows only
- Desktop control: our own `computer` tool (screenshot, click, type, key, scroll, frame-checked coordinates), a permission gate (deny, allowlist, ask, auto, full) and a folder allowlist. Needs a vision model and a Windows test machine.
- Open-code-style coding agent: one loop (read, edit, run, search) pointed at `desktop/lib/shell.cjs` inside a folder the person picks.
- VS Code: open the working folder with `code .` from the shell. No deeper integration planned.
- Vercel deploy: through the shell and the Vercel command line, after approval.
- YouTube to notes with real audio: yt-dlp plus the local speech model. Android gets captions only.
- Database browser: open a SQLite file, browse tables, run read-only queries first. (Wanted for Windows first; Android can follow.)
- Optional: run a SearXNG server locally for the SearXNG option. The built-in metasearch already exists in shared code.

### Android only
- Nothing is planned as Android-only beyond what is built. Android stays limited to the sandbox (JavaScript, JSON, HTML, CSS) with no shell.

### Both
- Reverse engineering helpers. The shared link with the examples could not be opened; ask for the destination page or the list of names.
- Ontology: a light graph of people, projects and places built from memories, with links the person can see and fix.
- Personal CRM: contacts with notes, last talked to, and reminders to follow up.
- Pain-point mining skill: search the web for complaints about a topic from the last 30 days and group them.
- Earnings and competitor watchers: a scheduled task that fetches a page, compares it with last time and summarizes what changed.
- Link to knowledge base: a one-tap "save this link" that fetches the page and adds it to the knowledge base.
- Text-adventure and tabletop GM: a skill and agent with dice, a character sheet and a saved world state.
- Mini-app prototyping overnight: build a small HTML app in the sandbox, keep it, and show it in the morning.
- Specialist routing: keep "Ask other agents" (asks first). When a question needs a specialist's own rules or knowledge, hand it to that agent. No spawned sub-agent trees.
