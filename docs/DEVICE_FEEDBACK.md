# Device feedback

One running list of what to fix or change from testing Atlantis on real devices. Each item says where it was seen and
where it stands: open, in progress, or fixed (with the pull request). A fixed item reaches devices in the next release.

## Atlantis 0.0.269 (Android build 586)

Tested on: Android phone, 2026-12-17.

| # | Where | What to fix or change | Status |
|---|-------|-----------------------|--------|
| 1 | Agents page, and other phone pages under the top bar | An empty gap sits between the Atlantis top bar and the page title. | Fixed in #73 (next release) |
| 2 | Agents page and the top bar | The emergency entry is too prominent: a red Emergency card at the top of Agents, a red lifebuoy in the top bar, and a separate Atlas card right under it. It should be quieter (neutral colours, lower on the page, one entry) while staying easy to reach. | Fixed in #73 (next release): one quiet Atlas card below your agents, neutral shortcut in the top bar and More |
| 3 | Tools page | The bookmark (pin) button seems to do nothing. It pinned the tool to Home, but only changed a grey icon's shade. | Fixed in #73 (next release): it now says where the tool went and shows a filled mark |
