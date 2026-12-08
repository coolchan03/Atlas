# Future notes

Requests from the product owner that are not built yet. Each item says what was asked and where it stands today. These are notes only: no code has been written for them.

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

- **Better loops.** Every song the composer writes should sound better when it loops.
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
- **Handwriting for non-Latin scripts.** For languages such as Japanese, the person draws the character on screen. The app checks both the shape and the stroke order, and says whether it was written correctly. Current status: not built.
- **Language picker as a dropdown.** Replace the horizontal scrolling row with a dropdown. Order the languages by progress, with the furthest along first. Current status: still a horizontal row.

## Resume and CV

- **Fill "about me" from a resume or CV.** Import a resume or CV, and the app fills the personal profile from it. Current status: not built. A screen called Autofill exists, but it has not been checked against this request.
- **Help improve a resume or CV.** The app reviews an existing resume and suggests specific changes. Current status: not built.
- **One resume per job, tuned for applicant tracking software.** For each job posting, the app writes a resume that matches the posting's wording and keeps the layout simple enough for scanning software. Current status: not built.

## Tools that let a model work like a person

Tools already in the app (partly or fully): read and search the project's documents, web search and page reading, calendar reading, reminders and scheduled tasks, a code sandbox, GitHub reads and pull requests, checklists, weather, maps, camera and photo reading, and CSV conversion.

Ideas not yet built:

- **Ask the person a question.** The model pauses and asks one clear question when it cannot go on without an answer, instead of guessing.
- **Ask for approval before a risky step.** Deleting, sending, paying or publishing waits for a yes from the person.
- **Create and edit calendar events.** Not only read them.
- **Draft messages and email.** The model writes a draft; nothing is sent until the person approves it.
- **Spreadsheet read and write.** Edit real spreadsheet files, not only convert them.
- **Clipboard and share sheet.** Take text from other apps and hand results back to them.
- **Reading a page the person is looking at.** Summarize or answer questions about a web page or document on screen.
- **Step-by-step plans with progress.** The model writes a plan, ticks off steps as it does them, and shows the person where it is.

## Approved tool ideas

Approved by the product owner (not built yet): ask the person a question; ask for approval before a risky step; create and edit calendar events; draft messages and email (nothing sent without approval); spreadsheet read and write; clipboard and share sheet; reading the page or document on screen; step-by-step plans with progress.

## Whole jobs done by the app

Ideas for giving the app a role it can run end to end, with a person checking the work:

- **Role profiles.** A role has a goal, a set of allowed tools, a memory, a schedule, and a report it writes. Examples: research assistant, inbox triage, bookkeeping and receipt filing, customer-support drafts, content scheduling, coding agent for a repo.
- **Task queue.** Work is split into tasks that run in order, can be paused, and show what is done and what is waiting.
- **Approval gates.** Anything that spends money, deletes, sends, publishes or changes a shared system waits for a yes.
- **Audit log.** Every action the role took, with the tool used, the input and the result, so the person can review the day.
- **Limits.** Time, number of actions and spending limits per role, with a stop button.
- **Hand-off.** The role writes a short summary for the person when it finishes or gets stuck, with the next question to answer.

Constraints to keep in mind: on-device models are slower and less reliable than hosted ones, so a role may need a hosted model for long tasks. Anything that touches the outside world needs an approval gate first.

## OpenClaw

OpenClaw is a free, MIT-licensed, self-hosted AI agent. It runs on the person's own machine and connects an LLM to apps and chat services (WhatsApp, Telegram, Slack, Discord). Its code is public, and its skill marketplace is a known risk. Options, in order of risk:

1. **Run OpenClaw on the person's own computer and connect the app to it.** The app sends tasks to it and shows the results. Lowest effort, and no code is copied. This is the first option to try.
2. **Copy the ideas, not the code.** Take the skill format and the chat-gateway idea, and build them in the app's own code.
3. **Use its code directly.** Possible under the MIT license, with attribution. Needs a security review first, because the default setup has known risks.

Recommendation: start with option 1. Check the license and the security notes before any code is copied.

## Platforms

- **Android.** The most complete target. Widgets, notifications and background work are available. This is where the app is tested most.
- **iOS.** Background work is strictly limited by the system, so long roles can only run while the app is open, or need a hosted model. Widgets need native code. App Store rules limit running downloaded code.
- **Web.** No practical on-device model for most phones or laptops. The web version would be a client for a model running on a home server or a hosted service. Storage and file access are limited.
- **Windows.** A desktop app. Larger on-device models are possible with a graphics card. Full file access, system tray, and running OpenClaw on the same machine are possible. This would be new work; no Windows build exists.

## Interface

Ideas for a more professional look on tablets and desktops:

- **Side rail.** A narrow strip of icon buttons on the left: new chat, search, projects, recent chats, and a coding mode switch. Clicking a project opens its chats beside it.
- **Two or three panes.** Chat on the left, the document or code preview on the right. The wide layout currently only centers one column.
- **Command palette.** A keyboard shortcut opens a search box for any action: start a new chat, switch project, change to coding mode.
- **Keyboard shortcuts** for the common actions on desktop.
- **Two looks.** The design guide asks for a terminal style. A quieter, more standard look may suit a professional app better. Decide which one to ship, or offer both as themes.

## Open questions

- Which of the two learning modes should the vacation mode live in?
- Should handwriting checks run on the phone only, or use a model?
