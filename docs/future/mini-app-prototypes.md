# Mini-app prototypes overnight

Platform: Both

Plugs in at: src/miniapp (builder and the build_mini_app chat tool), Overnight tasks, the code sandbox

## Done

- `build_mini_app` takes a short brief, has the model write one self-contained HTML page, checks it (structure check, then loaded in the code sandbox with no network), gives the model one chance to fix any problems, and saves it as a page. The reply says whether the checks passed. A page that still fails is saved but is not called working.
- Overnight step `miniapp` (src/overnight): add it in the plan builder or as `miniapp: name | brief` in the text form. It builds, checks and saves the page like the chat tool, and the step fails with the reason when no page was written.

## Still to do

- Leave the overnight mini-app result in the morning briefing (the step builds and saves the page; the briefing does not mention it yet)
- Keep versions of a prototype and let the person ask for a change to the last one
- Run the page's own button clicks in the sandbox, not only load it
