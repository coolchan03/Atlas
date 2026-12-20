# Known issues

Open items from the device feedback that are not fixed yet. Each one says why it is open and what would unblock it. Row numbers match `docs/DEVICE_FEEDBACK.md`.

| Row | Issue | Status | What it needs |
|-----|-------|--------|---------------|
| 3 | Icons on the Android chat header look misaligned | Open | A screenshot. The phone header code has no obvious misalignment, so the exact icons are unknown. |
| 4 | SearXNG and the voice cloner are missing from the desktop app | Built, not tested on a Windows PC | The Windows app now sets local SearXNG up by itself on first run (uv, Python and SearXNG under the Atlas data folder) and starts it for the Local SearXNG provider. Settings > Backup > Cloned voices sets up the Voicebox server the same way, starts it, and adds voices from a WAV recording. |
| 5 | Save resume and CV | Open | Not started. The resume read and tailor tools (PR #88) are merged, but saving the result is not. |
| 8 | Typing is blocked while the AI replies | Open, not reproduced | The composer is disabled only when no model is loaded, not while generating. Likely focus or keyboard dismissal on re-render. Needs a screen recording or a device log at the moment typing stops. |
| 9 | Pause the AI reply | Open | Stop already exists. Need a decision: should pause keep the partial reply and resume, or should stop keep what has streamed? |
| 10 | More options on long-press and right-click | Open | Not started. |
| 13 | Home screen is two uneven columns on large screens | Open | Not started. Needs a screenshot of the large-screen layout. |
| 15, 17 | Sub-folders in projects not visible; client folders inside business projects | Open | A screenshot of the project list. `FolderContents` already exists, so the gap is probably in how it is reached. |
| 19 | Coding is blocked by the tool pause | Part fixed, not tested on a phone | One approval for a `coding_task` now covers the files that task writes (no second prompt per file), and "Allow for this run" covers the Coder's own tools. Small tasks now run on the active engine, including LiteRT models on Android. |
| 21 | Enter does not send on Windows | Open, not reproduced | Needs a loaded model in a browser to reproduce. The key handler looks correct. |
| 24 | GPU probe on Windows is inconclusive (exit 3221225781) | Open | Not started. Needs the probe's logs from a Windows machine. |
| 26 | Fake Reddit mode shows fake users | Open | Not started. |
| 35 | Windows ships as many files, not one exe | Open | A packaging decision. Portable exe exists; an in-app update check and a one-file release are not built. |

Not in this list because they are in draft PRs: rows 1, 18 (folder name), 20, 22, 25, 27, 28, 29, 12, 16, 23, 33, 34, 36, 11, 37.
