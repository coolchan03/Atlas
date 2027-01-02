# 300 interconnected user cases — 1 January 2027

## How to read this document

This is the 300-case interconnected review of the local Atlas/Atlantis working copy. Each case uses more than one feature, skill, page, tool or store. The expectation comes from the name and description the person sees: a tool or page must do what its own name, description and labels say it does, with the other features it connects to.

There are 12 groups of 25 cases, numbered 1 to 300.

Status words:

- **Fixed + test** — a concrete mismatch was found and fixed in this turn, and the named test passed here.
- **Checked + test** — the code path was inspected and the named existing test passed here. A passed test is not a real device or live-service run.
- **Code checked** — the code path was inspected in source and matches the description; no real device, browser/WebView, live service or full UI run was available for this case.
- **Gap** — a real limitation or follow-up remains; it is also listed in the gaps section.
- **(earlier audit)** beside a result means the evidence comes from the earlier 100-case review, not a new test written in this turn.

Environment limits: Linux cloud workspace, Jest with faked device/browser/model/host boundaries, and Node tests. Real Windows, Android, iOS, Electron, real Chromium/WebView, live IMAP/SMTP, live model, live web search and real job sites were not available. No commit, push, release or deploy was made. The dependency-cruiser orphan warning for `src/integrations/hub/openapi.ts` is pre-existing and untouched.

## 1. Projects, chats, documents, search, backup and protection (1–25)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 1 | Business project + Business Profile + `practice_clients` + MyPractice | A tool run in a Business project uses that project's Business Profile and practice workspace, and another project keeps its own records. | Code checked |
| 2 | Project delete + Undo toast + project documents + chats | Delete with Undo keeps the project's records until the Undo window ends; Undo restores the project and its chats. | Checked + test: `projectStore.test.ts`, `undoProjectDelete.rendered.test.tsx` |
| 3 | Bulk project delete + leads + outreach + schedule + book pipeline + Business Profile | Permanent delete removes the project's Business Profile, leads, lead search state, outreach prospects, scheduled lead checks, book pipeline, book runs and indexed documents. | Fixed + test: `projectCleanup.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 4 | Project switch + chat tools + `save_link` + `update_project_document` | A chat in a project saves links and project document changes to that project, not to another project or the device root. | Code checked |
| 5 | PIN-locked project + `practice_clients` + `sales_outreach` + `find_leads` + `business_desk` | Business tools refuse to read or change a PIN-locked Business project until it is unlocked. | Fixed + test: `practiceTool.test.ts`; lock checks in `sales_outreach`, `find_leads` and `business_desk` audited in source |
| 6 | PIN-locked project + backup/export | Backup and text export leave out the protected project's Business Profile, leads, outreach entries, lead search runs and scheduled lead checks. | Fixed + test: `protectedDerivatives.test.ts` |
| 7 | Locked project + unlock + backup | After unlocking, the protected blob is backed up as sealed data and ordinary stores still do not show the protected content. | Code checked |
| 8 | Project documents + project search + chat search | Search inside a project finds its documents/chats and does not return another project's or locked chat's content. | Code checked |
| 9 | Project instructions + new chat + system prompt | A new chat in a project receives that project's instructions and selected model settings. | Code checked |
| 10 | Project folder collapse/expand + chat list + bulk select | Collapsing a project folder hides only its chats; bulk selection still acts on the selected chats in the right folders. | Code checked |
| 11 | Move chat to project + Undo + project folder counts | Moving a chat to another project updates folder counts; Undo returns it to the previous project. | Code checked |
| 12 | Archive chat inside project + project filter + archive filter | Archiving a project chat keeps it under the project and hides it from the active list until the archive filter is chosen. | Code checked |
| 13 | Delete project while its chat is queued to send | Deleting the project stops or clears queued sends for its chats; other projects' queued sends stay. | Code checked |
| 14 | Backup + all persisted stores + restore | Backup includes every registered store that the backup screen claims to save; restore returns each store to its saved state. | Fixed + test (earlier audit): `backupCoverage.test.ts` |
| 15 | Text export + protected projects + PIN chats | Export never contains a protected project's sealed content or a PIN-locked chat in readable form. | Fixed + test: `protectedDerivatives.test.ts` |
| 16 | ChatGPT/Claude import + project assignment + chat search | Imported chats can be placed in a project and are found by chat search under that project. | Code checked |
| 17 | Chat duplicate + project + messages | Duplicating a chat keeps its project and copies its messages; editing the copy does not change the original. | Code checked |
| 18 | Chat delete with Undo + pinned messages + project counts | Deleting a chat removes it from pinned/folder counts; Undo restores those links. | Checked + test (earlier audit): `trash.test.ts`, `bulkChats.test.ts` |
| 19 | "Forget everything about me" + About you + helper memories + auto-memory + counselor notes | The wipe clears saved facts, helper memories, pending facts, About you answers, standing instructions, saved name, counselor notes and autofill details, while chats/documents/journal stay. | Fixed + test (earlier audit): `forgetMe.rendered.test.tsx` |
| 20 | Locked chat + shared/protected blob + chat search + filters | A protected-blob chat counts as locked in search and filters; its content is never shown in normal search results. | Fixed + test (earlier audit): `protectedBlobSearch.test.ts` |
| 21 | Project instructions + backup + restore | After restoring a backup on a fresh state, a new chat in the restored project uses the restored project instructions. | Code checked |
| 22 | Project document edit + chat Undo history | Editing a project document from a chat records enough information for the document Undo screen to show the change. | Code checked |
| 23 | PIN-locked project + search screen + Ask notes | `read_screen_records` and project search do not read a locked project's private records until unlocked. | Code checked |
| 24 | Project delete + trash + restore deleted chat | Restoring a trashed chat does not recreate a deleted project or its removed business records. | Code checked |
| 25 | Project copy/duplicate + new project id + leads/outreach scope | A duplicated project gets a new id; its Business Profile, leads and outreach start independent from the original rather than sharing mutable records. | Code checked |

## 2. Practice, Business Profile, leads, outreach and business desk (26–50)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 26 | `practice_clients` plan + required `what` | Action `plan` names what the plan is for; missing `what` is refused with a clear message and saves nothing. | Fixed + test: `practiceTool.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 27 | `practice_clients` plan + kind default + calendar entry | `kind` accepts only `post` or `task`; a task plan appears on the business calendar as a task, not as a post. | Fixed + test: `practiceTool.test.ts` |
| 28 | `practice_clients` plan + impossible date + due list | A plan date must be a real `YYYY-MM-DD` day; `2026-02-30` is refused and nothing is added to the calendar or due list. | Fixed + test: `practiceTool.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 29 | `practice_clients` deadline + real date + due screen | Setting a deadline requires the work item's name, stores a real date, and the due query lists it on that date. | Fixed + test: `practiceTool.test.ts` |
| 30 | `practice_clients` time + minutes + what | Logging time requires positive minutes and what was worked on; zero or negative minutes and missing work are refused. | Fixed + test: `practiceTool.test.ts` |
| 31 | Practice client add + MyPractice page + chat summarization | Adding a client from chat makes the client appear in MyPractice with its name, role, status and next step. | Code checked |
| 32 | Practice client contact log + due date + `crm` list | A client's next step/date and logged contacts use the same fields across `practice_clients` and the CRM screen. | Code checked |
| 33 | Practice invoice + saved business details + PDF export | An invoice created for a practice client uses the saved business name/details and an invoice number that does not repeat. | Code checked |
| 34 | Invoice status change + paid total + report | Marking an invoice paid updates the outstanding and paid totals shown by the business report. | Code checked |
| 35 | `business_desk` + saved Business Profile + business report | The desk reads the Business Profile and gives a report based on saved numbers, not invented ones. | Code checked |
| 36 | `sales_outreach` + Business Profile brand voice + review-only output | An outreach draft uses the project's brand voice and is saved for review, never sent without approval. | Code checked |
| 37 | `sales_outreach` + saved prospect + CRM/lead link | Saving a prospect from outreach keeps the contact details and the next follow-up in the project's own outreach store. | Code checked |
| 38 | `find_leads` search + practice `save_as_practice` | Saving a business lead as a practice client creates a client the practice page can use, while keeping the lead's source. | Code checked |
| 39 | `find_leads` search + Business Profile + scoring | In a Business project, lead results are scored against that Business Profile's services and area; a non-business project does not claim profile scoring. | Code checked |
| 40 | `find_leads` list + project delete + cleanup | A lead saved in a project is listed only in that project and is removed when the project is permanently deleted. | Fixed + test: `projectCleanup.test.ts` |
| 41 | `find_leads` search + backup + protected project | Lead search results are not exported from a protected project, even if the sealed project itself is backed up. | Fixed + test: `protectedDerivatives.test.ts` |
| 42 | `social_calendar` + profile claim rules + do-not-claim | Calendar posts show the profile's claim rules and do-not-claim limits; they do not promise results that the profile forbids. | Checked + test: `socialCalendar.test.ts` |
| 43 | `social_calendar` + CSV + impossible date | A CSV calendar with an impossible date is refused or skipped with a clear message; no fake 30 February entry is created. | Fixed + test: `socialCalendar.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 44 | `social_calendar` + visual direction + exclusions | The calendar output follows the profile's visual direction and exclusions, and shows a note when no profile exists. | Checked + test: `socialCalendar.test.ts` |
| 45 | After-campaign review + real numbers + profile promises | The review uses only numbers the person supplies and does not claim results the profile does not allow. | Checked + test: `socialCalendar.test.ts` |
| 46 | Business Profile editor + validation + project scope | Saving a Business Profile changes only the current project's profile; another project's profile remains unchanged. | Code checked |
| 47 | Business Profile + backup + restore | A saved Business Profile survives backup and restore for its own project, with the same project id. | Code checked |
| 48 | `crm` add/update + real next date + due | Adding or updating a contact accepts only a real `YYYY-MM-DD` next date; an impossible date is refused. | Fixed + test: `crm.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 49 | `crm` repeat + `every_days` + due | Setting repeat requires non-negative whole days; negative or non-numeric values are refused and do not create a bad schedule. | Fixed + test: `crm.test.ts` |
| 50 | `crm` log/next/remove + note + next step | Logging requires a non-empty note; `next` requires the next step; removing a missing person reports that clearly instead of pretending success. | Fixed + test: `crm.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |

## 3. Jobs, resumes, applications and interviews (51–75)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 51 | `find_jobs` + saved job + jobs screen | Saving a found job adds the company, title, posting, link and source once, with no duplicate for the same posting. | Code checked |
| 52 | `job_tracker` add + application pipeline + jobs page | Adding a job from chat shows the same job in the tracker and application pipeline with one id and one stage. | Code checked |
| 53 | `job_tracker` stage + follow-up date + due list | Moving a job to applied sets the applied day and a follow-up date; the due list uses that date. | Code checked |
| 54 | `job_tracker` follow_up + real date | A follow-up date must be a real `YYYY-MM-DD` day; `2026-02-31` is refused and the job is unchanged. | Fixed + test: `jobTool.test.ts` |
| 55 | `job_tracker` interview + real date/time + stage | An interview date/time must be a real local date and time (hours 00–23, minutes 00–59); bad values are refused and only a valid one sets the interview stage. | Fixed + test: `jobTool.test.ts` |
| 56 | `job_tracker` auto_apply explanation + pipeline capability | Asking to apply explains the real `auto_apply` path with standing authorization, site rules and the readiness check; it no longer says Atlantis never submits while offering auto-apply elsewhere. | Fixed + test: `jobTool.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 57 | Resume file + job application + documents page | A resume saved for job applications appears in the project's resume list and can be selected for an application. | Code checked |
| 58 | Tailored resume + job posting + original resume | Tailoring a resume for a job creates a new version tied to that job and leaves the original file unchanged. | Code checked |
| 59 | Cover letter + job posting + saved job | A cover letter generated for a saved job names the right company/title and is kept with that job. | Code checked |
| 60 | Application answers + preferences + submission checklist | Filling an application uses saved job preferences and answers, and asks for missing facts instead of inventing them. | Code checked |
| 61 | `auto_apply` + standing authorization + approval preview | `auto_apply` runs only when the person has given standing authorization for that site and the confirmation check passes; it stops for manual steps. | Code checked |
| 62 | `auto_apply` + site rules + protected project | Auto-apply does not run from a locked protected project and does not use a protected project's saved personal answers. | Code checked |
| 63 | Application pipeline + status email + jobs chat | A status change or rejection recorded in chat updates the pipeline stage and the jobs page together. | Code checked |
| 64 | Interview prep + saved resume + interview date | Interview practice uses the job and resume details and schedules reminders around the saved interview time. | Code checked |
| 65 | Job search + saved search + lead watch/reminder | Saving a job search creates a reminder that runs under its project and reports new matches without duplicates. | Code checked |
| 66 | `job_tracker` list + company filter + stage labels | Listing jobs shows each job once with the same stage label the jobs page uses. | Code checked |
| 67 | Job delete + pipeline + undo/history | Deleting a job removes it from the tracker and pipeline; the confirmation reflects that it is removed. | Code checked |
| 68 | Job notes + posting text + follow-up message | Notes added to a job stay with that job and the follow-up draft quotes the right company and role. | Code checked |
| 69 | Application confirmation + email tool + jobs page | Reading a confirmation email and recording its reference updates the matching application's confirmation reference and stage. | Code checked |
| 70 | Job source link + browser preview + save | Opening a job's link in the in-app browser keeps the saved job's link and lets the person return to the job record. | Code checked |
| 71 | Practice interview + counselor/practice notes + jobs | Practising an interview from a job links the session to that job and does not overwrite another job's notes. | Code checked |
| 72 | Job application export + backup | Saved jobs, preferences, resume metadata and pipeline entries survive a backup and restore. | Code checked |
| 73 | Job site session/cookies + clear data | Clearing browser/site data removes saved site sign-in and cookies for job sites without deleting the saved job records. | Code checked |
| 74 | Job application in locked project + auto-fill | A locked project does not expose saved application answers or resume data to the browser autofill helper. | Code checked |
| 75 | Live job site + real resume upload + real email confirmation | A real live job site, file upload and confirmation email round trip is not run in this workspace. | Gap: hardware/live-site boundary only; logic is covered by faked tests |

## 4. CRM, calendar, scheduling, watchers and reminders (76–100)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 76 | `crm` due query + calendar task + today view | A CRM next step due today appears in the due output and in today's agenda at the start of its local day. | Code checked |
| 77 | `crm` repeat + next date + future due | Setting a repeat interval moves the next due date forward by that many days after a contact log, without losing the contact history. | Code checked |
| 78 | `schedule_task` + daily lead check + Business project | A daily lead-check task is saved with its kind, area and Business project, and appears on the Tasks/Agenda screen. | Checked + test: `createFromTool.test.ts`, `toolDispatch.test.ts` |
| 79 | `schedule_task` + chat project context | Scheduling a lead check from chat uses the current Business project when no project id is named, and refuses to guess from a non-business project. | Fixed + test: `createFromTool.test.ts` |
| 80 | `schedule_task` + explicit `project_id` + validation | An explicit project id for a lead check must name an existing, unlocked Business project; wrong ids and non-business projects save nothing and say why. | Fixed + test: `createFromTool.test.ts` |
| 81 | Lead watch + locked protected project + schedule | A lead check does not run while the target project is PIN-locked; it reports "unlock this project first" and saves no lead data. | Fixed + test: `crossFeatureUserExpectations.integration.test.ts` |
| 82 | `schedule_task` + repeating time + one-time time | A repeating task saves its days/times; a one-time task is set for the next time that clock reading comes round. | Checked + test: `createFromTool.test.ts` |
| 83 | `schedule_task` + missing fields + daily briefing | Creating a daily briefing needs no prompt; creating a custom task asks for the missing what/time instead of saving half a task. | Checked + test: `createFromTool.test.ts` |
| 84 | Scheduled task + disable/enable + runner | Disabling a task stops the runner from firing it; enabling it again lets the next due time run. | Code checked |
| 85 | Scheduled task + delete + runner | Deleting a task removes it from the store and prevents a later run from firing it. | Code checked |
| 86 | Schedule + project delete + cleanup | Permanently deleting a project removes that project's scheduled lead checks; other projects' tasks remain. | Fixed + test: `projectCleanup.test.ts` |
| 87 | Schedule + backup + protected derivatives | Backup and text export drop scheduled lead checks that belong to a protected project. | Fixed + test: `protectedDerivatives.test.ts` |
| 88 | Lead watch + new leads + business lead store | Running a lead check adds genuinely new leads once, keeps earlier leads, and reports how many were added. | Code checked |
| 89 | Lead watch + area/query + duplicate check | Scheduling the same watch twice reports the existing watch instead of creating a duplicate; a different area creates a second watch. | Checked + test (earlier audit): `leadFlow.test.ts` |
| 90 | Calendar helper + month view + holidays | `calendar_helper` month view shows the correct weekday layout and labels holidays with the selected country/region. | Code checked |
| 91 | Calendar helper + date_info + weekday | Asking about a date returns the correct weekday, week number and any matching holiday for that date. | Code checked |
| 92 | Calendar helper + `add_to_calendar` + schedule | Adding a calendar event writes it once to the schedule/agenda with its title, date and time. | Code checked |
| 93 | Calendar helper + time zone/date validation | An invalid or impossible date is refused; the helper does not silently move it to another day. | Code checked |
| 94 | Daily briefing + due jobs + due CRM + tasks | The briefing gathers due follow-ups, due tasks and lead results for the right day without duplicate lines. | Code checked |
| 95 | Reminders + app notification + done action | A reminder notification opens the right task/chat, and marking done removes it from the due list. | Code checked |
| 96 | Tasks + project filter + Agenda | A task assigned to a project appears under that project and in the full agenda view with the same status. | Code checked |
| 97 | Watchers + `keep_watch`/watch skill + pause/resume | Pausing a watcher stops checks and resuming continues from the saved watch without losing its condition. | Code checked |
| 98 | Watcher + price/web page + offline state | An off-grid or failed web check reports that it could not check, keeps the watch, and does not claim the condition changed. | Code checked |
| 99 | Schedule + vacation pause + due tasks | Tasks due during a vacation pause are not presented as overdue; the pause state is shown clearly. | Code checked |
| 100 | Real background scheduler + real OS notifications | Real background execution after the app is closed and real Windows/Android/iOS notifications are not verified here. | Gap: device/runtime boundary only |

## 5. Research, web reading, sources, hypothesis and standards (101–125)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 101 | `deep_research` + project documents + citations | A research run saves cited notes to the chosen project with source links, and does not invent citations. | Code checked |
| 102 | `deep_research` + off-grid + tool classification | When the network is off, `deep_research` says it needs network; it does not pretend a live web run happened. | Code checked |
| 103 | Research chat mode + project files + offline reading | Offline Research mode answers from the chosen project's documents and labels them as local sources. | Code checked |
| 104 | Web search + `read_url` + summarise + save | Search results can be opened, summarised and saved to a document or project link with their real URL. | Code checked |
| 105 | `save_link` + project + research page | Saving a link adds it to the current project's knowledge base and the research/links page shows the same title and URL. | Code checked |
| 106 | Research library + tags + search | Tagging a saved source and searching by that tag finds it under the same project. | Code checked |
| 107 | Standards update + saved standard + project docs | Updating a standard creates a new version, keeps the old one, and marks affected project notes as needing review. | Code checked |
| 108 | `ontology` add/link/about + project chat | A person, project or place noted in one chat is found with its links in a later chat, and `about` shows the relations. | Code checked |
| 109 | `ontology` remove link + remove thing | Removing one relation leaves the things in place; removing a thing removes its links and `about` no longer finds it. | Code checked |
| 110 | `ontology` + backup + restore | Things and links survive backup and restore, and a protected project's ontology is not leaked in text export. | Code checked |
| 111 | Hypothesis lab + evidence + project research | Adding evidence for and against a hypothesis updates its confidence and keeps the source of each piece of evidence. | Code checked |
| 112 | Hypothesis lab + status change + export | Changing a hypothesis to supported/rejected keeps the history and exports the stated confidence and evidence. | Code checked |
| 113 | Reading list + paper queue + project | Adding a paper to a project's reading queue shows it once with its status; marking it read updates the queue. | Code checked |
| 114 | PDF reader + highlight + Ask notes | A highlight in a project PDF can be found by Ask notes with the correct page/document reference. | Code checked |
| 115 | Citation style + bibliography + document | Choosing a citation style updates the bibliography and in-text citation format together. | Code checked |
| 116 | Standards/claim check + profile do-not-claim + draft | Checking a draft against saved rules flags a forbidden claim and points to the exact sentence. | Code checked |
| 117 | Web page reader + paywall/blocked page + error | A blocked or empty page is reported as unreadable; the tool does not present made-up page content. | Code checked |
| 118 | Search cache + offline mode + stale result label | In offline mode, cached research results are labelled as saved/stale rather than live. | Code checked |
| 119 | `read_screen_records` + Research screen + project filter | Screen records for research return the selected project's saved items and do not mix in another project's data. | Code checked |
| 120 | Standards comparison + two versions + diff | Comparing two saved standards shows additions and removals without changing either version. | Code checked |
| 121 | Research export + Markdown + citations | Exporting research notes produces Markdown that keeps headings, links and citation keys. | Code checked |
| 122 | Hypothesis closure + linked task + due | Closing a hypothesis with a follow-up task creates the task in the right project and links back to the hypothesis. | Code checked |
| 123 | `ontology` invalid relation + missing thing | Linking with a missing relation or missing target replies with a clear correction and leaves the graph unchanged. | Code checked |
| 124 | Research project deletion + saved sources + documents | Deleting a research project removes its project links/documents from project search and leaves unrelated device research alone. | Code checked |
| 125 | Live search engines, publisher pages, YouTube captions and real model research | Live web, publisher and video-transcript retrieval is not verified in this workspace. | Gap: live-network boundary only |

## 6. Files, PDF forms, Office, spreadsheets, code sandbox and previews (126–150)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 126 | `pdf_form_fields` + exact field names + `pdf_form_fill` | Reading a form lists each field's exact name, kind, value and options; filling with those names fills only matching fields. | Code checked |
| 127 | `pdf_form_fill` + original copy + output path | Filling saves a copy (default `-filled.pdf`) and leaves the original PDF unchanged. | Code checked |
| 128 | `pdf_form_fill` + same path + error | Choosing the original path as output is refused with a message that the original must stay unchanged. | Code checked |
| 129 | `pdf_form_fill` + signature fields + flatten | Signature fields are never filled; the reply names how many remain for the person to sign; flatten makes the copy non-editable. | Code checked |
| 130 | `pdf_form_fill` + invalid JSON + wrong types | Invalid JSON, a non-object, or no usable values returns a clear explanation and writes no file. | Code checked |
| 131 | `pdf_form_fill` + approval preview + phone confirm | The confirmation preview shows the field values and asks before writing; declining saves nothing. | Code checked |
| 132 | PDF create/merge + project documents + share | A created or merged PDF is saved to the chosen project/document folder and the reply names the saved path. | Code checked |
| 133 | PDF extract text + Ask notes + search | Text extracted from a project PDF is searchable by project search and Ask notes with its source file. | Code checked |
| 134 | Word create + Markdown headings/styles + open preview | Creating a Word file from Markdown keeps headings, lists and bold text, and the preview opens the generated file. | Code checked |
| 135 | Excel create + `=` formulas + numbers + sheet name | Creating a workbook with numbers and `=` formulas keeps formula text and numbers in the right cells and sheets. | Code checked |
| 136 | PowerPoint create + slides + notes | Creating slides keeps slide order, titles, bullets and speaker notes. | Code checked |
| 137 | Office edit + approval preview + undo checkpoint | An Office edit shows what will change before approval; replacing a binary Office file does not create a broken UTF-8 text checkpoint. | Code checked |
| 138 | Spreadsheet edit + cells/rows preview + approval | Spreadsheet cell/row edits show a readable change preview before approval, and approved edits keep other rows. | Code checked |
| 139 | Word/PowerPoint edit + approval + original preserved | An approved Office edit changes only the requested part and keeps an undo copy where supported; declining leaves the file unchanged. | Code checked |
| 140 | CSV read + workbook read + project file picker | A CSV opened through the workspace resolves to the chosen project file and returns its header and rows. | Code checked |
| 141 | Project code sandbox + network access + preview | A project HTML/CSS/JS sandbox preview can fetch network resources under the preview CSP and still blocks top-level navigation. | Code checked |
| 142 | Python/JS/TS sandbox + network + stdout | Running code in the sandbox sends the script to the right engine, returns stdout/stderr, and the engine page allows network connections. | Code checked |
| 143 | Generated website preview + iframe + interactive forms | A generated site with scripts/forms runs in the preview iframe with scripts and forms allowed; network resources load under the CSP. | Code checked |
| 144 | Browser preview + http/https/data/blob URLs + back | Opening a preview URL in the in-app browser loads allowed URLs and the back action returns to the previous preview. | Code checked |
| 145 | Download manager + progress + cancel + resume | A download shows progress and cancel stops it; an interrupted download does not appear completed. | Code checked |
| 146 | File share + unavailable share target + saved path | When no share target exists, the reply names the saved file path and does not claim the share sheet opened. | Code checked |
| 147 | Writable folders + save outside allowed folders + error | A file tool cannot write outside the allowed folders; it says which permission/folder is needed. | Code checked |
| 148 | Document edit conflict + concurrent writes | Two edits to the same project file are not protected by a real concurrency lock; last write can win. | Gap: no file-level lock; workflow is not verified for concurrent editors |
| 149 | Real Word/Excel/PowerPoint apps + real Office rendering | Opening and rendering the generated Office files in real desktop/mobile Office apps is not verified here. | Gap: external app boundary only |
| 150 | Undo after binary Office/PDF replacement | Text undo works, but a true binary-safe undo checkpoint for replaced Office/PDF files is not provided. | Gap: binary undo snapshot not implemented |

## 7. Study, topics, exercises, exams, language and review (151–175)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 151 | Study plan + project topic + schedule | Creating a study plan for a topic schedules its sessions on the study calendar under the selected project. | Code checked |
| 152 | Study session + timer + progress | Starting and finishing a study session records its duration and updates the topic's progress once. | Code checked |
| 153 | Topic add + note + project documents | Adding a topic creates it once; adding a note links the topic to the right project notes and search finds it. | Code checked |
| 154 | Exercise generate + topic + saved answer | Generating an exercise for a topic saves it under that topic, and a submitted answer is kept with the exercise. | Code checked |
| 155 | Study helper + review cards + due list | Marking a study item reviewed updates its next review date and removes it from the due list until that date. | Code checked |
| 156 | Review cards + backups + protected project | Review cards from a protected project are not leaked into text export; backing up the sealed project keeps them sealed. | Code checked |
| 157 | Exam materials + topic + study plan | Saving exam materials for a topic shows them in the topic's material list and they can be selected for a study plan. | Code checked |
| 158 | CPA prep + exam date + daily plan | Setting a CPA exam date creates a plan counting down to that date and names the remaining days correctly. | Code checked |
| 159 | CPA question bank + answer + explanation | Answering a CPA question records correct/incorrect, shows the explanation and schedules a review. | Code checked |
| 160 | Language lesson + phrase book + trip | A language trip's phrases and lessons appear under the right language and can be opened from the trip's language section. | Code checked |
| 161 | Language conversation practice + progress + review | Finishing a conversation lesson advances progress and adds weak items to review without duplicating cards. | Code checked |
| 162 | Teach/explain tool + topic + saved explanation | Asking to be taught a topic produces an explanation saved under that topic and available to Ask notes if saved. | Code checked |
| 163 | Ask notes + project documents + study topics | Ask notes searches the current project's documents and study notes and cites the document/page used. | Code checked |
| 164 | Study timer + app background + return | Returning to the app after backgrounding restores the running timer and session; it does not reset silently. | Code checked |
| 165 | Study streak + local date + missed day | The streak uses local calendar days and breaks only when a full day is missed, not because of a time-zone conversion. | Code checked |
| 166 | Topic delete + linked exercises + project cleanup | Deleting a topic removes or unlinks its exercises and plan entries; permanently deleting the project cleans up its topic records. | Code checked |
| 167 | Exercise grading + wrong answer + explanation | A wrong answer is marked wrong, shows the correct answer/explanation and does not increase mastery. | Code checked |
| 168 | Study settings + reminders + vacation pause | Study reminders respect the vacation pause and do not fire as overdue during paused days. | Code checked |
| 169 | Exam countdown + home live widget + calendar | The home widget and calendar show the same days-left countdown for a saved exam date. | Code checked |
| 170 | Reading notes + PDF highlight + review card | Turning a PDF highlight into a review card keeps the source page link on the card. | Code checked |
| 171 | Study export + Markdown + backup | Exporting study notes produces Markdown with headings, and a backup keeps topics, cards and progress aligned. | Code checked |
| 172 | Shared file (study notes) + share intake + Workflows | Sharing a text file of study notes opens the share screen with the file preserved, and handing it to Workflows keeps the file text. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 173 | Study reminders + off-grid + schedule runner | An off-grid study reminder still fires from saved local data and does not require a network call. | Code checked |
| 174 | Live AI tutor grading + real speech for language practice | Live model grading and real speech recognition/pronunciation scoring are not verified here. | Gap: live model/audio boundary only |
| 175 | Real device review notifications + sync across devices | Cross-device study progress sync and real OS review notifications are not verified here. | Gap: external sync/device boundary only |

## 8. Writing, books, stories, artifacts and translation (176–200)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 176 | Story bible + project + `save_story_bible` | Saving the story bible writes it into the current project, and reopening the project shows the same people, places and rules. | Code checked |
| 177 | `check_continuity` + story bible + draft document | Checking a draft against the story bible flags a real contradiction with the rule/person named, and passes when the draft agrees. | Code checked |
| 178 | `check_continuity` + missing story bible | Checking continuity with no story bible says a story bible is needed instead of inventing facts. | Code checked |
| 179 | Book pipeline + chapters + project documents | Adding chapters to a book pipeline writes them under the book's project and the writing page shows the same chapter order. | Code checked |
| 180 | Book pipeline + outline + word target | Setting a word target for a book updates the progress total and each chapter's remaining words. | Code checked |
| 181 | Book run + chapter drafting + pause/resume | A book run drafts the next unfinished chapter, stops on pause, and resumes from the next unfinished chapter without overwriting finished prose. | Code checked |
| 182 | Book run + project delete + cleanup | Permanently deleting the book's project stops its book run state and removes its book pipeline and runs. | Fixed + test: `projectCleanup.test.ts` |
| 183 | Book pipeline + backup + restore | A book's chapters, target and progress survive backup and restore under the same project. | Code checked |
| 184 | Story bible + protected project + export | A protected project's story bible is not included in readable text export. | Fixed + test: `protectedDerivatives.test.ts` |
| 185 | Literature review + saved sources + citations | A literature review built from project sources cites the saved papers with author/title/year and does not list unsaved sources. | Code checked |
| 186 | Literature review + citation style + export | Changing the citation style updates the literature review's reference list and exported document together. | Code checked |
| 187 | Letter/formal letter + saved details + PDF | Generating a formal letter uses the saved name/address details and exports a PDF with matching text. | Code checked |
| 188 | Letter + project + sharing | A letter saved in a project appears in project documents and the share action offers the saved file. | Code checked |
| 189 | Draft history + document edit + restore version | Editing a document keeps an earlier draft version, and restoring it brings back that text. | Code checked |
| 190 | Draft history + delete project + cleanup | Draft history for a permanently deleted project's documents is cleaned or unreachable from the deleted project. | Code checked |
| 191 | Translation + selected text + language pair | Translating selected text detects or uses the chosen source/target languages and keeps the translation separate from the original. | Code checked |
| 192 | Translation + document export + formatting | Translating a whole document preserves headings/paragraphs in the exported file. | Code checked |
| 193 | Artifact document + preview + export | An artifact document previews its formatted content and exports to a real file with the same content. | Code checked |
| 194 | Artifact slides + presentation preview + export | A slide artifact previews each slide in order and exports slides with titles and bullets intact. | Code checked |
| 195 | Artifact edit + undo + save | Editing an artifact updates its saved version, and Undo restores the previous content before the next preview. | Code checked |
| 196 | Shared text + inserted image + captions | A share containing both text and an image keeps both in the preview; picking a caption action does not drop the other part. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 197 | Shared file + shared text + Workflows handoff | When a share carries both text and a file, `flushShare` and the Workflows handoff keep the file text combined with the caption. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 198 | Shared file from native Android mixed intent | One Android `ACTION_SEND` intent that carries both `EXTRA_TEXT` and `EXTRA_STREAM` can still lose one part in the native Kotlin bridge before JS sees it. | Gap: native ShareBridge ordering for one mixed intent; JS side preserves both when both arrive |
| 199 | Character/plot generator + story bible + project | A generated character saved to a project appears in the story bible with its description, and deleting it does not remove other characters. | Code checked |
| 200 | Live long-form book generation + real publisher/EPUB validation | Live long-form model generation and third-party EPUB/Word validation are not verified here. | Gap: live model/external validator boundary only |

## 9. Teams, roundtable, skills, workflows, approvals, goals and delegation (201–225)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 201 | Teams + team members + project scope | A team created in a project lists its own members, and another project does not see them. | Code checked |
| 202 | Teams + member delegate + long task + result | Delegating a task to a team member creates a job with the member's instructions and returns the result to the team's task list. | Code checked |
| 203 | Team roundtable + shared context + summarise | A roundtable sends the same question/context to the chosen members and sums up their replies without attributing a reply to the wrong member. | Code checked |
| 204 | Team delete + tasks + members | Deleting a team removes its membership and pending delegations without deleting unrelated chats or projects. | Code checked |
| 205 | Team + shared file + Workflows | A team handoff from a shared file keeps the file's text in the delegated brief. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 206 | Skill install + skill files + sandbox | Installing a skill saves its files and its script runs in the sandbox with the allowed network setting. | Code checked |
| 207 | Skill enable/disable + chat tool list | Disabling a skill removes its tools/script offers from a new chat; enabling it offers them again. | Code checked |
| 208 | Skill delete + files + backup | Deleting a skill removes it from the installed list, and backup/restore keeps only the skills that existed when backed up. | Code checked |
| 209 | Skill + project + protected export | A protected project's skill notes or custom helper data are not exposed in readable text export. | Code checked |
| 210 | Workflow create + steps + run | A workflow runs its steps in order, passes the output of one step to the next, and stops with a clear error on a failed step. | Code checked |
| 211 | Workflow + approval step + Approvals screen | A workflow step that needs approval appears in Approvals with enough preview to decide, and approving resumes the workflow. | Code checked |
| 212 | Approvals + `read_screen_records` + screen name | The Approvals screen can be read by `read_screen_records` under the screen name `Approvals` and shows the queued drafts. | Fixed + test: `appTools.rendered.test.tsx`, `crossFeatureUserExpectations.integration.test.ts` |
| 213 | Approval draft + approve action + shared/intended tool | Approving a queued draft runs the intended action once, records it as handled, and does not leave the same item queued. | Code checked |
| 214 | Approval draft + reject action + queue | Rejecting a draft removes it from the queue without running the action; the original data is unchanged. | Code checked |
| 215 | Approval preview + PDF form/office edit + person confirm | An approval for a document edit shows the change summary, not just a bare tool name. | Checked + test (earlier audit): `writableRoots.test.ts` |
| 216 | Goals + milestones + daily view | Adding a goal with milestones shows progress as completed milestones/total and today's view shows only goals due or active today. | Code checked |
| 217 | Goals + project delete + cleanup/backup | A goal linked to a project stays out of another project's view, and backup/restore keeps its progress. | Code checked |
| 218 | Long task + cancellation + partial result | Cancelling a running long task stops further steps, labels it cancelled, and preserves any partial result already produced. | Code checked |
| 219 | Delegate job + pause/resume + copy | A delegated job can be paused/resumed, and copying its brief copies the instructions without starting a duplicate run. | Checked + test (earlier audit): `delegate` job copy tests |
| 220 | Custom helper + memory + chat | A custom helper remembers only its own saved facts, and another helper/chat does not see those facts unless shared. | Code checked |
| 221 | Helper delete + memories + backup | Deleting a helper removes its saved memories from the helpers list and backup excludes the deleted helper. | Code checked |
| 222 | Workflow + schedule trigger + project | A scheduled workflow runs under its saved project and does not inherit another project's Business Profile or folders. | Code checked |
| 223 | Workflow run history + failure + retry | A failed run is kept in history with the failing step, and retry starts from that workflow rather than duplicating the first steps. | Code checked |
| 224 | Approvals + backup + restore | Queued approval drafts survive backup/restore and do not auto-run during restore. | Code checked |
| 225 | Real multi-model helpers + live workflow tools | Live multi-provider helper replies and real external workflow actions are not verified here. | Gap: live model/external boundary only |

## 10. Trip, maps, pins, time capsule, survival, checklists, games and widgets (226–250)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 226 | Trip planner + home currency + budget | Changing the trip's home currency recalculates displayed totals in the new home currency without changing the original expense amounts. | Fixed + test (earlier audit): trip currency fix and tests |
| 227 | Trip + itinerary + calendar | Adding a trip day/item with a date shows it on the trip itinerary and on the calendar for that date. | Code checked |
| 228 | Trip + packing checklist + progress | Checking packing items updates the packed count, and adding a new item does not reset already packed items. | Code checked |
| 229 | Trip + language phrases + language trip store | A trip's language phrases appear under the matching language and are available offline from the trip screen. | Code checked |
| 230 | Trip + documents + PDF export | Saving a trip plan as PDF includes dates, destinations and budget lines that match the trip screen. | Code checked |
| 231 | Trip delete + project + documents | Deleting a trip removes its itinerary/budget from the trip list and does not delete unrelated project documents. | Code checked |
| 232 | Map + saved pin + project | Dropping a pin with a name/note saves it once and shows it on the map and in the project's places list. | Code checked |
| 233 | Map pin + `ontology` place + link | Saving a map place as an ontology thing keeps its coordinates/note and `about` shows the place and its links. | Code checked |
| 234 | Map + trail/route + offline state | A saved route/trail is still readable off-grid and the screen labels map tiles as unavailable instead of showing blank fake data. | Code checked |
| 235 | Pins + share text + intake | Sharing a text with a place/address opens share intake with the text preserved; saving it creates one note/link. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 236 | Pins + backup + restore | Saved pins with names/notes survive backup/restore, and text export does not include protected project pins. | Code checked |
| 237 | Time capsule + future date + notification | A time capsule set for a future date stays sealed until that date and notifies once when it opens. | Code checked |
| 238 | Time capsule + project + delete | Deleting a project removes its time capsules, and deleting one capsule does not affect others. | Code checked |
| 239 | Emergency checklist + steps + reset | Checking emergency steps tracks progress; reset clears only that checklist's checks. | Code checked |
| 240 | Survival manual + offline + search | The survival manual opens offline and searching within it finds the titled section without network access. | Code checked |
| 241 | Checklists + project + backup | A custom checklist assigned to a project stays in that project's view and survives backup/restore. | Code checked |
| 242 | Checklists + schedule + due | A checklist item with a due date appears in the due/today view on that local day. | Code checked |
| 243 | Games + score + storage | A game score updates the saved high score only when higher, and reopening the game shows that score. | Code checked |
| 244 | Games + project + delete/reset | Clearing a game's data resets only that game, not other games or project data. | Code checked |
| 245 | Visual novel + save/load + scene choice | Choosing a scene branch advances the story once and loading a saved slot restores the matching branch/state. | Code checked |
| 246 | Visual novel + reset + undo lock | Resetting the story clears its saved progress and does not erase other story/artifact data. | Code checked |
| 247 | Widgets list + `open_widget` + chat placement | `open_widget` list shows only available tools; opening the calculator with a starting sum places it inline in that chat with the sum filled in. | Code checked |
| 248 | Widget + locked/private chat + storage | A widget opened in a private or PIN-locked chat/project is marked ephemeral and does not save the agent's starting value to disk. | Code checked |
| 249 | Widget + backup/restore + project delete | Two limits remain: widget instances are stored per device under a key outside the backup allowlist, and project cleanup does not remove widgets placed in a deleted project (`removePlace` is not called). | Gap: widget instances are not backed up and project-placed widgets are not cleaned on project delete |
| 250 | Real GPS, maps tiles, compass and offline speech | Real device GPS/compass, live map tiles and offline speech are not verified in this workspace. | Gap: hardware/maps boundary only |

## 11. Email, phone, messaging, Windows host, browser, SSH/MCP and connected tools (251–275)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 251 | Email `list` + query + unreadOnly | Listing the inbox filters by sender/subject words and unread-only when asked, and displays from, subject, date and unread state without marking messages read. | Checked + test: `mailTool.test.ts` |
| 252 | Email `list` + `limit` 1–25 + default | The list limit stays inside the advertised 1 to 25 range; a larger value is capped at 25 and no value leaves the host default. | Fixed + test: `mailTool.test.ts` |
| 253 | Email `read` + `replyToUid` + `draft` | Reading a message then drafting a reply fills the sender address, `Re:` subject and thread links, and saves a draft without sending. | Checked + test: `mailTool.test.ts` |
| 254 | Email `drafts` + `send` + `discard` | Sending a saved draft sends it once and removes it; failing to send keeps the draft; discarding removes it without sending. | Checked + test: `mailTool.test.ts` |
| 255 | Email `send` + approval policy + classification | Sending is classified as a send action and always asks the person first; reading/drafting does not trigger a send approval. | Checked + test: `mailTool.test.ts` |
| 256 | Email + non-Windows device + guidance | On a non-Windows device email returns the Windows-only message and points to `draft_message`; no fake send happens. | Checked + test: `mailTool.test.ts` |
| 257 | Email + Windows mail account settings + test | Status/test name the connected address and inbox counts, and the account/password stay in the desktop store rather than the JS file. | Checked + test: `mailTool.test.ts`, `desktop/mailAccountSection.rendered.test.tsx` |
| 258 | Phone/SMS tool + contact + draft/send confirmation | Sending a text asks for confirmation and names the recipient/number; cancelling sends nothing. | Code checked |
| 259 | Phone call tool + contact + confirmation | Placing a call asks first and opens the dialer with the right number; declining opens nothing. | Code checked |
| 260 | Telegram/channel + approval + message send | A connected channel message uses the configured chat and asks before sending; a failed send reports the error and does not claim delivery. | Code checked |
| 261 | Windows host + screen look + screen_control off | Screen tools report that screen control is off/unavailable when not allowed, and do not capture or click. | Code checked |
| 262 | Screen look + click + stale look (>10s) | A click/scroll/drag/window move after a look older than 10 seconds is refused and asks for a fresh look. | Code checked |
| 263 | Screen look + window list + bring to front | Choosing a window number from the last look brings the matching window forward only when the look is fresh. | Code checked |
| 264 | Clipboard get/set + protected window + limit | Clipboard set refuses text over 20,000 characters; clipboard tools refuse a protected Windows window. | Code checked |
| 265 | Screen plan/edit + unknown control vs saved note | Applying a screen plan that is a generic edit is not fully verified against a live Windows UI; the plan is checked for a fresh look and known controls. | Gap: live Windows UI/screenPlan generic edit path not verified |
| 266 | Windows project folder + file write grant + doc tool | A document saved in a granted Windows project folder resolves inside the grant; a path outside the grant is refused. | Checked + test (earlier audit): `host-grants-test.cjs` |
| 267 | Windows VSCode open + project path + grant | `open_in_vscode` opens the project/file in VSCode only for an existing path and reports failure when VSCode is absent. | Code checked |
| 268 | Windows file open/save + document undo + screen record | A file saved from chat is found by `read_screen_records` for files/documents under its project and can be opened in preview. | Code checked |
| 269 | SSH hosts + key/password storage + test | Adding an SSH host stores no plaintext password in JS, `test` reports success/failure honestly, and a failed connection does not claim a session. | Code checked |
| 270 | SSH command + approval + output | Running an SSH command asks for approval, shows the host/command, and returns real stdout/stderr or a clear error. | Code checked |
| 271 | SSH transfer + list/upload/download + approval | Listing remote files is read-only; upload/download asks for approval and reports the transferred path. | Code checked |
| 272 | Browser automation + confirm + new window | A browser action that needs a person's yes shows a confirmation and cancelling stops it; a new-window request is handled without navigating the original tab. | Checked + test (earlier audit) |
| 273 | MCP server + token + tool list | Adding an MCP server with a token connects, lists its tools, and keeps the token out of logs and backup text. | Checked + test (earlier audit) |
| 274 | MCP tool call + approval + error | Calling an MCP tool asks according to risk, times out/fails with a clear error, and does not invent a tool result. | Code checked |
| 275 | Real IMAP/SMTP, Telegram, SSH host and Windows screen automation | Live email accounts, real Telegram delivery, a real SSH server and real Windows screen/UI automation are not verified here. | Gap: live-service/device boundary only |

## 12. Cross-cutting: privacy, network, backup, sharing, approvals and error honesty (276–300)

| # | Connected features | User expectation | Result |
| --- | --- | --- | --- |
| 276 | Off-grid mode + any network tool + message | Off-grid mode blocks network tools with a clear off-grid message and does not claim a successful live fetch. | Code checked |
| 277 | Off-grid mode + local tools + project docs | Local tools (notes, practice, CRM, study, schedule, files) still work off-grid from saved data. | Code checked |
| 278 | Sandbox network change + preview CSP + iframe scripts | Previews now allow network resources and scripts/forms where intended while top-level navigation stays blocked. | Checked + test (earlier audit): preview/site/isolation tests |
| 279 | Backup + protected project + text export + restore | Backup keeps the sealed blob for a protected project; text export excludes its derivatives; restore does not unlock or display them without the PIN. | Fixed + test: `protectedDerivatives.test.ts` |
| 280 | Backup key loss + restore error | Restoring with a wrong or missing backup password should fail clearly and should not leave stores half-restored. | Gap: wrong/missing password failure is handled, but all-or-nothing restore across every store on a mid-restore failure is not verified |
| 281 | Shared text + shared file + preview + `flushShare` | When a share has both text and a file, the preview and `flushShare` keep both; the file's text and caption are combined for Workflows. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 282 | Share destination picker + no destination + error | A share action with no configured destination says so and does not silently discard the shared content. | Code checked |
| 283 | Approvals + read_screen_records + queue persistence | Approvals appear in `read_screen_records` and persist in the approval queue store under backup, not only in the open screen's memory. | Fixed + test: `appTools.rendered.test.tsx`, `crossFeatureUserExpectations.integration.test.ts` |
| 284 | Tool validation + impossible dates across practice/CRM/business/jobs | All four date-taking tools refuse impossible calendar days with their own clear error and save nothing. | Fixed + test: `practiceTool.test.ts`, `crm.test.ts`, `socialCalendar.test.ts`, `jobTool.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 285 | Schedule lead task + project lock + removal | A scheduled lead check for a protected project is blocked while locked and removed when the project is permanently deleted. | Fixed + test: `crossFeatureUserExpectations.integration.test.ts`, `projectCleanup.test.ts` |
| 286 | Project permanent delete + all scoped stores + undo | Direct delete with no Undo cleans every scoped business/book/lead/schedule record; delete with Undo keeps them until the window closes. | Fixed + test: `projectCleanup.test.ts`, `projectStore.test.ts`, `undoProjectDelete.rendered.test.tsx` |
| 287 | Approval previews + Office/PDF/spreadsheet edits | Approving a document change shows the actual cells/rows/fields/text preview before the write; cancelling writes nothing. | Checked + test (earlier audit): `writableRoots.test.ts` |
| 288 | Bulk chat delete + queued sends + draft + generated images | Bulk permanent delete clears queued sends, draft text and generated images for the selected chats only. | Checked + test (earlier audit): `bulkChats.test.ts`, `deletedChatDropsQueuedSends.test.ts` |
| 289 | Forget me + backup + settings | "Forget everything about me" clears personal facts/settings as described but leaves chats, documents, journal and files; a later backup reflects the cleared state. | Fixed + test (earlier audit): `forgetMe.rendered.test.tsx` |
| 290 | Error honesty + failed tool + UI state | A failed tool returns the real failure and leaves the UI's stored state unchanged; repeated clicks do not duplicate records. | Code checked |
| 291 | Screen records + every RECORDS route + store key | Every screen name offered by `read_screen_records` maps to a real persisted store key and returns that screen's data. | Checked + test: `appTools.rendered.test.tsx` |
| 292 | Project cleanup + another project's records | Deleting one project never removes another project's profile, leads, outreach, schedule tasks, book state or documents. | Fixed + test: `projectCleanup.test.ts` |
| 293 | Locked project + business tools + scheduled runner + backup | All four paths agree on one lock rule: locked blocks reading/running/derivative export, unlocking restores normal use. | Fixed + test: `protectedDerivatives.test.ts`, `crossFeatureUserExpectations.integration.test.ts` |
| 294 | Bulk project delete + confirm text + documents | The confirmation names that project documents go too, and only confirmed deletion removes them. | Checked + test (earlier audit) |
| 295 | Shared intake from Workflows + caption + file + project | Handing a shared text+file to Workflows keeps the combined text and the destination project context. | Fixed + test: `shareScreen.rendered.test.tsx` |
| 296 | Tests + typecheck + dependency rules | Focused unit/integration tests and `npx tsc --noEmit` pass; `npm run depcruise` still reports only the pre-existing orphan `src/integrations/hub/openapi.ts`. | Gap: depcruise orphan untouched |
| 297 | Windows/Android/iOS hardware + Electron + real Chromium | Real installs, window controls, file grants, safe areas and WebView behavior are not verified here. | Gap: real-device boundary only |
| 298 | Live IMAP/SMTP + live models + live web/job sites | Live services, live job applications and live model reasoning are not verified here. | Gap: live-service boundary only |
| 299 | Complete UI click-through of all 300 flows | The flows were checked through code and focused Jest tests; a full real-browser/device click-through of every page was not done. | Gap: full UI walkthrough not run |
| 300 | No hidden test site, no commit, working tree preserved | No test news website was added to app code; all work stays uncommitted on the working branch for review. | Checked: working tree only, no commit/push/release |

## Gaps that remain

1. **Windows screen planning (`screenPlan` generic edit)** — the live Windows UI path for a generic edit plan is not verified. It still needs the fresh-look and known-control checks against a real desktop app.
2. **Binary-safe undo** — text checkpoints and previews exist, but replacing a binary Office/PDF file does not have a true binary undo snapshot.
3. **Real hardware and live services** — Windows, Android, iOS, Electron, real Chromium/WebView, live IMAP/SMTP, live model providers, live web/job sites and real OS background notifications were not available here.
4. **Dependency-cruiser orphan** — `src/integrations/hub/openapi.ts` is a pre-existing orphan reported by `npm run depcruise`; it was not touched.
5. **Full UI click-through** — no real-browser or device click-through of every page was done. Verified cases are code inspection plus focused Jest suites.

### Resolved after this 300-case pass (2 January 2027)

- **Android mixed share intent (gap 3)** — `ShareText.kt` now reads `EXTRA_TEXT` captions for any `ACTION_SEND`, and `AtlasShareModule.kt` clears the intent only when both text and a supported stream are drained. `ShareTextTest.kt` was updated; Kotlin/Gradle tests were not run in this workspace.
- **Widget instances (gap 7)** — `atlantis-widget-instances` is listed in `NOT_BACKED_UP` with its reason (per-device layout), and project cleanup removes widgets placed or pinned to the deleted project while keeping other widgets.

## Automated evidence in this turn

- Fixed input validation and cross-feature guards: `practiceTool.test.ts`, `crm.test.ts`, `socialCalendar.test.ts`, `jobTool.test.ts`, `mailTool.test.ts`, `protectedDerivatives.test.ts`, `shareScreen.rendered.test.tsx`, `appTools.rendered.test.tsx`, `projectCleanup.test.ts`, `crossFeatureUserExpectations.integration.test.ts`, `projectStore.test.ts`, `undoProjectDelete.rendered.test.tsx`, `createFromTool.test.ts`, `toolDispatch.test.ts`.
- `npx tsc --noEmit` passed after the edits.
- No commit, push, release or deploy was made.
