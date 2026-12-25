# Device feedback

One running list of what to fix or change from testing Atlantis on real devices. Each item says where it was seen and
where it stands: open, in progress, or fixed (with the pull request). A fixed item reaches devices in the next release.

Status was checked against the code on 22 December 2026. A code fix still needs a phone or PC check before the item is closed.

## Atlantis 0.0.269 (Android build 586)

Tested on: Android phone, 2026-12-17.

| # | Where | What to fix or change | Status |
|---|-------|-----------------------|--------|
| 1 | Agents page, and other phone pages under the top bar | An empty gap sits between the Atlantis top bar and the page title. | In progress |
| 2 | Agents page and the top bar | The emergency entry is too prominent: a red Emergency card at the top of Agents, a red lifebuoy in the top bar, and a separate Atlas card right under it. It should be quieter (neutral colours, lower on the page, one entry) while staying easy to reach. | In progress |

## Round 2: Windows, Android and web (2026-12-18)

Tested on: Windows PC, Android phone, and the web app. Items are open unless noted. "Windows" means the desktop app, "Android" the phone app, "Both" both, and "Web" the browser build.

| # | Where | What to fix or change | Status |
|---|-------|-----------------------|--------|
| 3 | Windows | The icons at the top of the chat header (code, incognito, new chat) are misaligned. | Fixed in code; needs a device check |
| 4 | Windows | Real SearXNG and voice cloner servers need to be added to the desktop app. | Built in code; not tested on a PC |
| 5 | Both | Let the user save a resume and CV in the app so it can be uploaded to a job application. | Built in code (Resume tools, save to Downloads); needs a device check |
| 6 | Both | "Convert bank statement to CSV" does not work: the AI only describes the steps instead of doing them. | Part fixed: statement_to_csv reads the file; tested on text only, needs a real PDF check |
| 7 | Both | When the user asks the AI explicitly to look something up, it refuses to use the web tool. | Fixed in code (research routing and prompt directive); needs a live model check |
| 8 | Both | Typing while the AI is replying stops the user from typing again until they tap the text box. | Fixed in code (stable composer key); needs a device check |
| 9 | Both | A Pause AI button is needed. | Fixed in code (Pause keeps the partial reply and resumes; Stop cancels); needs a device check |
| 10 | Both | Long-press (phone) and right-click (Windows) on a chat need more options. | Open |
| 11 | Both | Agent mode, where the AI takes control of the computer, is missing. | Partly built: Windows screen tools; needs a Windows check. Android control is not built |
| 12 | Both | Syncing with a new device flags the default folders as a conflict, even though they are empty on one device. | Open |
| 13 | Android | The home screen on large screens has two columns, one very long and one very short. | Open |
| 14 | Windows | The Chats screen needs a more modern, sleeker look. | Open |
| 15 | Both | Sub-folders inside projects cannot be seen. | Built in code (nested folder drilldown); needs a device check |
| 16 | Both | Job Applications needs to be rebuilt. (1) Read an uploaded resume, cover letter or CV automatically, say what should change, and offer to make the change, without showing the text in a box. (2) Combine with an automatic job search and a short quiz on positions, pay type and similar, with suggested job titles. (3) Auto-apply and tailor the resume to each job, asking the user questions when needed. (4) Its own business folder type to track each company and position applied for. (5) Research a company and find someone senior to send a polite email to about the job. | Open |
| 17 | Both | Each client needs a sub-folder inside the business project. | Built in code (nested folder drilldown and project layout); needs a device check |
| 18 | Both | Project folder: the name shows one character per line, and the top has two cluttered headers. | Open |
| 19 | Both | Coding agent is blocked by the remove/pause-all-tools control, so the user cannot code while it is on. | Part fixed; needs a phone check |
| 20 | Windows | Android home-screen widgets appear in the Windows version. They should not. | Open |
| 21 | Windows | Enter on the keyboard does not send the message. | Fixed in code (detects the Windows shell and browser); needs a Windows check |
| 22 | Windows | The Windows version mentions NPU and phone. | Built: build swaps "phone" for "device" or "computer"; check on Windows |
| 23 | Both | The user is never asked to approve or deny a tool before it runs. | Built in code: the tool gate asks before gated tools; needs a device check |
| 24 | Windows | GPU test for image generation is inconclusive: "probe exit 3221225781", Vulkan backend unverified. Android reports Vulkan as not advertised. | Explained in code: exit means no usable GPU runtime (driver update or CPU engine); needs a real Windows GPU check |
| 25 | Windows | The back button in the top-left of the Chats screen should go. | Open |
| 26 | Both | The fake-Reddit mode shows fake users with only two posts, and the names are odd. | Partly fixed in code: labels the feed and people as invented; post count and names unchanged; needs a device check |
| 27 | Windows | Parts of the app that cannot work on this device (for example the compass) should be hidden, not shown. | Built: featureSupport hides screens that do not work; check on Windows |
| 28 | Windows | Remove Atlas / emergency mode from the Windows version. | Built: Emergency and AtlasHub are hidden on Windows |
| 29 | Both | Blank conversations and calls should be deleted automatically. | Open |
| 30 | Both | The People and the People, places and things tools are not liked. | Open |
| 31 | Both | The spreadsheet and document-editing tool appears as an app inside the chat. It should appear only when the AI edits or creates things, so the user can start a file and have the AI finish it, or have the AI make one and then edit it. | Open |
| 32 | Both | Make it easier for models to know which tools they have. | Open |
| 33 | Windows | The Windows version should be able to control the device, see the screen and interact with things. Users expected this. | Built in code this round: screen tools with vision screenshot; needs a Windows check |
| 34 | Both | "About me" does not sync at all. | Open |
| 35 | Windows | Why does Atlas ship as many files, not one .exe? | Partly answered: Setup exe, portable exe and zip are built; updater checks the build number. A one-file-only release is a packaging decision |
| 36 | Both | When the user talks about a study Bible, the model should save a story bible. | Open |
| 37 | Web | Add WebLLM (https://github.com/mlc-ai/web-llm) to the web version. | Built: WebGPU models (WebLLM) in web/src/engines/llm/webgpuBackend.ts; needs a real GPU check |
