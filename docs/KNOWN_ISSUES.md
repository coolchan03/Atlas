# Known issues

Open items from the device feedback that are not fixed yet. Each one says why it is open and what would unblock it. Row numbers match `docs/DEVICE_FEEDBACK.md`.

| Row | Issue | Status | What it needs |
|-----|-------|--------|---------------|
| 3 | Chat header icons (code, incognito, new chat) look misaligned | Fixed in code, needs a device check | Header styles now align the kind icon, title and subtitle (`src/screens/ChatScreen/styles.ts`, `ChatScreenComponents.tsx`). Check on a phone and on Windows. |
| 4 | SearXNG and the voice cloner are missing from the desktop app | Built in code, not tested on a Windows PC | Local SearXNG sets itself up on first run (`desktop/lib/extras.cjs`, `searxng.cjs`). Settings > Backup > Cloned voices sets up the Voicebox server (`desktop/lib/voicebox.cjs`) and shows `web/src/engines/tts/ClonedVoicesPanel.tsx` through the Windows slot. Both need a real Windows check. |
| 5 | Save resume and CV | Built in code, needs a device check | `src/resume/ResumeToolsScreen.tsx` reviews and tailors a resume, saves a new copy in the app, and has "Save to Downloads" (`ResumeFilesCard.tsx`, `tailorResume.ts`). Tools are in `src/services/tools/resumeToolSpecs.ts`. |
| 8 | Typing is blocked while the AI replies | Fixed in code, needs a device check | The composer was remounted when the chat scope changed during a reply. `useStableComposerKey.ts` now keeps the same key while the chat stays active. Check typing during a reply on a phone. |
| 9 | Pause the AI reply | Open | Stop already exists. Need a decision: should pause keep the partial reply and resume, or should stop keep what has streamed? |
| 10 | More options on long-press and right-click | Open | Not started. |
| 13 | Home screen is two uneven columns on large screens | Code verified, needs a large-screen check | `TileGrid` and `HomeScreen` already balance the columns by measured height. Check a large screen or tablet and send a screenshot if it is still uneven. |
| 15, 17 | Sub-folders in projects not visible; client folders inside business projects | Open | A screenshot of the project list. `FolderContents` already exists, so the gap is probably in how it is reached. |
| 19 | Coding is blocked by the tool pause | Part fixed, not tested on a phone | One approval for a `coding_task` now covers the files that task writes (no second prompt per file), and "Allow for this run" covers the Coder's own tools. Small tasks now run on the active engine, including LiteRT models on Android. |
| 21 | Enter does not send on Windows | Fixed in code, needs a Windows check | `composerKeys.ts` now detects the Windows shell and a browser from `currentTarget()` / `document` instead of `Platform.OS` (the web shim reported Android). Enter and Ctrl+Enter send, Shift+Enter makes a new line. |
| 24 | GPU probe on Windows is inconclusive (exit 3221225781) | Explained in code, needs a Windows check | `desktop/lib/sd.cjs` and `src/services/imageGpuProbe.ts` now explain that exit 3221225781 means no usable GPU runtime (usually a missing or old graphics driver) and point to a driver update or the CPU engine. Check with a real Windows GPU. |
| 26 | Fake Reddit mode shows fake users | Partly fixed in code, needs a device check | The offline feed now says people and posts are invented, shows a fiction banner, and names the cast as invented (`OfflineFeedScreen.tsx`, `OfflineFeedView.tsx`). Post count and name quality are unchanged. |
| 35 | Windows ships as many files, not one exe | Open, packaging decision | Setup exe, portable exe and zip are built in `.github/workflows/atlas-windows.yml`. The in-app updater exists (`desktop/lib/appUpdater.cjs`, `portableUpdate.cjs`) and compares the build number. A release with only one file is still a packaging decision. |

Other rows in `docs/DEVICE_FEEDBACK.md` are either built in code and waiting for a device check, or still open. Check that table for the latest status.

This table was checked against the code on 22 December 2026. See `docs/RELEASE_AUDIT_2026-12-22.md`. Items marked Open still need a device check or a decision.
