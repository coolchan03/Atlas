# Plans: what the phone can run for you

A **plan** is an ordered list of steps. Each step has its own start rule. The plan has stop rules for the whole run.
The model is `src/plans/planModel.ts`; it is pure, and the runner calls `dueStep` to decide what runs now.

## Start rules (per step)
- **At a time**: e.g. 5:00 every morning.
- **After the step above**: the default, so the list runs top to bottom.
- **On an activity event**: when the phone is charging, on Wi-Fi, or when Atlas is opened.

## Stop rules (per plan, whichever comes first)
- **Until a time**: e.g. stop at 6:00.
- **After N steps**: e.g. stop after the first 3 steps.
- **Battery below a level**: e.g. stop below 20%.

A step that is refused by the gate stops the plan at that step. The plan does not skip ahead, so the order the person set is kept.

## Step actions
| Action | What it does | Allowed |
|---|---|---|
| Ask the AI | Sends a prompt, keeps the answer as a chat | yes |
| Summarise documents | A prompt that uses the knowledge base | yes |
| Open a link | Opens http or https in the browser | yes |
| Call / text | Opens the dialer or messages with a number | yes |
| Email | Opens a compose screen | yes |
| Map | Shows a place or address | yes |
| Open an app | Launches an app by package name | yes, except system apps |
| Pause | Waits before the next step | yes |

## Never allowed
- Changing system settings (Wi-Fi, display, sound, accessibility, and so on)
- Device admin or managed-profile changes
- Installing or uninstalling apps, or opening the package installer or Play Store
- Opening a `file:` or `intent:` link, or any link that targets a settings screen
- Sending data anywhere other than the link or action the person wrote

## Not built yet
- The home-screen widget (native Android AppWidget, to show the next step and progress)
- The screen that lets you reorder steps and set the rules
- Running steps in the background when Atlas is closed (needs the Android alarm service, as scheduled tasks use)
- Document-count and other in-app event triggers
