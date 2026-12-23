# Release smoke test

Run these checks before each Android, Windows and web release. Keep the list short. Record the build number and the device or browser used.

## Release smoke matrix (audit N18)

Before a stable release, record one evidence file per platform at `docs/release-evidence/android.json`, `docs/release-evidence/windows.json` and `docs/release-evidence/web.json`. The release gate checks the file for the platform, commit, channel, scenario, device, OS, model, observable outcome, logs and screenshots. It fails closed when the file or a required result is missing. Never write a result that was not observed.

| Surface | Device / OS | Model / build | Scenario | Steps | Observable outcome | Evidence to record | Status at `933e9acf` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Android | Real phone or tablet; state model and OS version | Real local model; release build number | Clean install and upgrade | Install the new APK over the previous build, open it, update to the next build | Chats, projects and models are kept; About shows the new version and build | Device, OS, model, build, log file and before/after screenshots | Not run |
| Android | Real phone or tablet | Real local model; release build number | Encrypted backup and restore | Export a password-protected backup, fresh-install the app, restore it | Data returns; wrong password fails plainly; no plaintext backup secret | Device, log and screenshots of export and restore | Not run |
| Android | Two real phones on the same network | Real local model; release build number | Two-device nearby sync and conflict | Pair the phones, edit the same chat or file on both, then sync | Pairing works; conflict is resolved without silent loss; Trash state matches | Both devices, OS, logs, pairing and conflict screenshots | Not run |
| Android | Real phone or tablet | Real local model; release build number | On-device coding | Ask for a small file change, approve it, run the tests | Real files are written in the workspace; diff and test result are shown; rollback works | Device, model, command log and screenshots of diff/tests | Not run |
| Android | Real phone or tablet | Real local model; release build number | Network interruption | Start a remote call or sync, turn the network off, turn it back on | Draft is kept; no external send is repeated; status says what happened | Logs and screenshots before/after reconnect | Not run |
| Android | Real phone or tablet | Real local model; release build number | Team artifact files | Run a small Team task, open the deliverable, show file diff and rollback | Every artifact path is saved, diff matches disk, rollback restores old files | Device, log and screenshots of diff/rollback | Not run |
| Windows | Real Windows PC; state Windows version and hardware | Real local model; installer build number | Installer / portable / upgrade | Run Setup exe, portable exe and zip; run the in-app update check | Each starts; update check is truthful; About shows the new build | PC model, Windows version, build, logs and screenshots | Not run |
| Windows | Real Windows PC | Real local model; installer build number | Shell sandbox and trusted folder | Approve a harmless command in a granted folder, then try to read a private non-granted folder | Command runs in the granted folder; non-granted access is denied by the OS; stop works | Windows version, command logs, denial output and screenshot | Not run |
| Windows | Real Windows PC | Real local model; installer build number | Encrypted backup, restore and coding | Export backup, fresh restore, run one coding task and its tests | Backup restores; coding writes real files and test receipts are shown | Logs and screenshots | Not run |
| Web/PWA | Desktop and phone browsers; state browser, OS and SHA | Real model if offered; Pages build | Install, offline reload and Settings | Open HTTPS site, install or reload offline, open Settings and run nearby pairing UI | Settings opens reliably; pairing workflow completes; refresh keeps the shell | Browser, OS, build, logs, screenshot and Playwright artifact | Not run (Playwright smoke pending in CI) |
| Web/PWA | Desktop and phone browsers | Real model if offered; Pages build | Real browser forms and browsing | Open a site, read a page, fill and submit a test form only after explicit approval | Only supported reader/browser actions run; approval and outcome are truthful | Browser, OS, logs and screenshots | Not run |
| Web/PWA | Desktop and phone browsers | Real model if offered; Pages build | Network interruption | Start a prompt or sync, go offline, reconnect | Draft is kept; no send repeats; status is truthful | Logs and screenshots | Not run |

The existing short checklist below is the quick manual pass. The matrix above is the release evidence required for stable.

## Every release

- Open the release page. Confirm the build number is new and the install file downloads.
- Install or open the app. Check About shows version 0.0.601 and the new build number.
- Start a chat. Send one message, stop a reply, and attach one picture.
- Ask for one tool call, such as a calculation or the date. Confirm it runs.
- Open Help, Settings, Tools and Feature tests. Confirm each opens and has no old limit text.
- Switch to another theme in light mode. Confirm text stays readable.

## Android

- Install the 64-bit ARM APK from the release page over the old app. Confirm chats and models are still there.
- Type in the chat box while a reply is running. The text must stay in the box and the keyboard must not close.
- Check the chat header icons line up on a phone.
- Open Tools. Confirm the Calendar group has read, add and edit. Open a project and check the project screen buttons and section spacing.
- Open the offline feed. Confirm it says the people and posts are invented.
- Run Review resume and Save to Downloads on a resume file.
- With two phones, delete one chat and sync. Confirm the other phone moves it to Recently deleted and names it under Last sync.
- Update to the next build from the app updater if one is available.

## Windows

- Run the Setup exe, the portable exe and the zip. Confirm each starts.
- On a PC with a weak or missing GPU driver, run the GPU check. Confirm it gives plain words, not exit code 3221225781.
- Open Chat settings and turn on Agent mode. Confirm screen control asks first and sends a screenshot to a vision model.
- Run one harmless PowerShell command. Confirm it asks first and returns the output. Stop a long command.
- Open Settings > Backup > Cloned voices and local SearXNG. Confirm setup progress and one working check for each.
- Type in the chat box and press Enter. Confirm it sends. Press Shift+Enter. Confirm it adds a new line.
- Check Tools and Agent settings. Confirm phone calendar read and edit are hidden, and the browser tools work.
- Open a resume and choose Save to Downloads. Confirm the Windows save dialog opens.
- Run the in-app update check. Confirm a newer build of 0.0.601 is offered when one exists.

## Web

- Open the Pages site over HTTPS. Confirm the new build loads and the service worker installs.
- Reload with the network off. Confirm the shell opens.
- Confirm phone calendar read and edit and browser control tools are not offered in Tools or Agent settings.
- Open Browser and read one page. Confirm only the page reader is promised, not form filling.
- Open the resume card and choose Save to Downloads. Confirm the browser downloads the file.
- Try the Recorder with a microphone and note the result.
- Stop a reply, attach a picture, run one tool and switch one theme.

## Before calling the release done

- Check the release assets: Android APK files, Windows Setup exe, portable exe and zip, and the Pages site.
- Note any failed check in `docs/KNOWN_ISSUES.md` with the device or browser and the build number.
