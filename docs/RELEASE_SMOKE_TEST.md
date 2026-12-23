# Release smoke test

Run these checks before each Android, Windows and web release. Keep the list short. Record the build number and the device or browser used.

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
