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

## Open questions

- Which of the two learning modes should the vacation mode live in?
- Should handwriting checks run on the phone only, or use a model?
