# Atlas visual QA checklist (audit F21 and F28)

This checklist covers visual validation of every routable screen and the platform flow and touch-target polish from audit
F21 and F28. It is a process and evidence record. **No route is marked pass here.** The committed visual evidence
manifest starts with 0 of 151 routes complete and 0 receipts. Check items on real devices and record receipts before
calling a route done.

## What is already true in source (regression guards only)

These are code and test facts. They are not device proof:

- New chat FAB on Chats and the global FAB are 56 x 56 dp with a 48 dp minimum (rendered tests check they exist on the
  chat list and main tabs).
- All Shelly and agent portrait PNGs under `src/assets/shelly` and `src/assets/agents` are 8-bit RGBA with transparent
  corners and no white background rectangle. A unit test decodes them and fails if an opaque corner returns.
- Android text and custom widgets get size-aware padding (8 dp for 1x1, 12 dp for 2x1 or 1x2, 16 dp for 2x2 or
  larger) and declare 40 dp minimum resize sizes. The canvas widget applies the same padding around its drawing.
- Home sections can be reordered, hidden, restored, undone and reset from Customize Home. Hidden cards have Restore
  buttons.
- Onboarding, model manager, model picker and message action sheets scroll when their content is taller than the
  sheet. The last onboarding row and model sheet row are rendered inside a ScrollView.
- Storage, Chats header, chat folder and modal controls use 48 dp touch targets. Statistics chips, inputs and buttons
  use the shared 48 dp target.
- Web screenshot diff tooling exists (`scripts/visual-diff.cjs` and `web/scripts/visual-diff.mjs`). It is labeled web
  regression only and cannot prove installed Android or Windows behavior.

## Evidence receipts (F21)

Manifest: `docs/release-evidence/visual-evidence.json`
Validator: `node scripts/visual-evidence.cjs` (add `--strict` to fail on missing coverage; add `--json` for machine output).

Each route has receipts. A receipt has:

| Field | Meaning |
| --- | --- |
| `platform` | `android`, `windows` or `web` |
| `viewport` | `portrait`, `landscape`, `fold`, `desktop-narrow`, `desktop-wide` |
| `theme` | `light` or `dark` |
| `result` | `pass`, `fail` or `blocked` |
| `commit` | Short or full SHA of the build that was checked |
| `date` | ISO date of the check |
| `tester` | Person or device farm that did the check |
| `screenshotId` | Stable id of the screenshot or recording |
| `screenshotPath` | File path under the repository (required for pass) |
| `screenshotSha256` | SHA-256 of that file (required for pass) |
| `checks` | Result for every check below |

Required checks for every pass receipt:

`scroll`, `horizontal`, `keyboard`, `back`, `close`, `search`, `loading`, `empty`, `error`, `disabled`, `talkback`,
`keyboard-nav`. Use `not-applicable` only with a note in `comments` (optional string field).

A route is complete only when it has a passing receipt for all 30 combinations: 3 platforms x 5 viewports x 2 themes.
`node scripts/route-matrix.cjs` writes the same status into `docs/ATLAS_ROUTE_MATRIX.md`.

A pass receipt with a missing check, a missing screenshot file, a SHA-256 mismatch or a stale commit fails validation.
The strict validator must stay red until real device work is done. Do not edit the manifest by hand to invent receipts.

## Per-route checks (repeat for every route)

1. **Reachable and Back/close**: open the route from its real entry point (menu, Search, Tools, Settings, deep link).
   Back, close and deep link return to the expected place. No duplicate route.
2. **Vertical scroll**: scroll to the last item on a long list. Nothing is clipped under the keyboard, bars or FAB.
3. **Horizontal rows**: horizontal chips, tabs and sheets scroll; a sideways drag does not swallow a vertical drag.
4. **Keyboard**: open every text field, confirm the focused field and primary action stay visible above the keyboard,
   and the last option in a sheet is reachable while the keyboard is open or after it closes.
5. **States**: loading, empty, error and disabled controls are visible, readable and explain what to do next.
6. **Search**: search and clear inside the route where present; filters reset cleanly.
7. **Light and dark**: normal text contrast is at least 4.5:1; muted text is still readable; no dark-on-dark or
   white-on-white controls.
8. **Accessibility**: TalkBack or Narrator reads each control with a useful label; keyboard focus order is visible and
   sensible on Windows and web; targets are at least 48 dp.
9. **Viewports**: portrait, landscape and fold on Android; desktop narrow and wide on Windows and web. Check embedded
   sheets and overlays, nested pan/zoom, tab bars and home widgets at each size.

## F28 platform flow checks

### Chats and New Chat
- [ ] New Chat is reachable from the Chats list when empty, populated, filtered/searching, archiving and with the
      keyboard open. The FAB and header action both open a new chat.
- [ ] The FAB does not cover the last conversation row or bulk action bar.
- [ ] Chat header buttons (New chat, Search, More) are at least 48 dp and show labels to screen readers.
- [ ] Project folder expand/archive/select controls are easy to hit; the vault PIN dialog buttons are at least 48 dp.

### Home
- [ ] Customize Home reorders sections with up/down/top/bottom, hides and restores sections, undoes and resets.
- [ ] Hidden cards (Study card, Continue learning) can be restored; the one-time layout notice can be dismissed.
- [ ] Cards do not clip text at narrow widths; art has no white rectangle behind it.
- [ ] Tap targets for header search, Customize, section actions and chips are at least 48 dp.

### Storage and Statistics
- [ ] Storage back button, Clear all, delete buttons and sync-conflict actions are at least 48 dp.
- [ ] Sync conflict section keeps counts and last-resolution text readable in light and dark.
- [ ] Statistics choice chips, switches, number inputs, Run and export buttons are at least 48 dp; the last section
      scrolls above the navigation bar.

### Sheets and modals
- [ ] Onboarding checklist sheet scrolls to its last step; every row is at least 48 dp.
- [ ] Models manager sheet scrolls and its eject control is at least 48 dp; the sheet stays above the keyboard.
- [ ] Model picker, message action menu and phone action sheets reach their last option on a phone in landscape and
      on a small tablet.
- [ ] No nested modal is clipped; closing a sheet returns focus to a sensible control.

### Android home-screen widgets
- [ ] 1x1, 2x1 and 2x2 placements of each text widget show 8/12/16 dp padding without clipped text.
- [ ] Custom widget padding setting stays within 0-24 dp but never drops below the size minimum.
- [ ] Canvas widget picture and tap grid stay aligned at 1x1, 2x1 and 2x2. The empty state is readable.
- [ ] Widget previews and launcher labels are correct; resizing updates padding.

### Art assets
- [ ] Shelly states and agent portraits show no white box on light or dark surfaces after the alpha conversion.
- [ ] Check the converted PNGs on an installed build, not only in the test harness.

### Web screenshot regression (regression label only)
1. Build the web app and capture screenshots at the shell sizes (`web/scripts/shell-sizes.mjs`).
2. Compare against a baseline folder:
   `node scripts/visual-diff.cjs --baseline <baseline-dir> --current web/shots --out web/shots/report.json`
   (or from `web/`: `node scripts/visual-diff.mjs --baseline <baseline-dir> --current shots`).
3. A missing image, changed image size or more than 0.2% differing pixels fails the check. Review the report.
   This is web-only regression evidence. It does not replace installed Android, Windows or physical-device receipts.

## Current status (honest)

- Real Android, Windows and web device visual validation was **not** run for this change.
- No physical screenshots exist in the repository. The evidence manifest is pending for all 151 routes.
- The alpha-channel conversion, sheet scrolling, touch targets and widget sizing are covered by source tests only.
  Installed builds must be checked before claiming F21 or F28 as visually verified.
