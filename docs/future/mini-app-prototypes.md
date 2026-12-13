# Mini-app prototypes overnight

Platform: Both

Plugs in at: src/miniapp (builder and the build_mini_app chat tool), Overnight tasks, the code sandbox

## Done

- `build_mini_app` takes a short brief, has the model write one self-contained HTML page, checks it (structure check, then loaded in the code sandbox with no network), gives the model one chance to fix any problems, and saves it as a page. The reply says whether the checks passed. A page that still fails is saved but is not called working.

## Still to do

- An overnight step: build a mini-app from a brief while the phone charges, then leave the result in the morning briefing
- Keep versions of a prototype and let the person ask for a change to the last one
- Run the page's own button clicks in the sandbox, not only load it
