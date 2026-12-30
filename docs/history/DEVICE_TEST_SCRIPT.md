# Device test script and plan for the remaining work

Everything below needs a real Windows PC or Android phone, or is the deferred UI and branding work. Code, unit, integration and CI checks for these areas are already in `main`; see `ATLANTIS_MODERNIZATION_STATUS.md`.

## 1. One sitting on your devices (about 45 minutes)

Install the APK and the Windows installer built from `main` (test builds from the "Build Atlantis APK" and "Build Atlantis for Windows" workflow runs). Go down the list in order. Write pass or fail, the device and the build for each line; for a failure, a screenshot and the Diagnostics log export.

1. **Upgrade:** install over build 81 (Windows) and 584 (Android). Your chats, projects and models are still there.
2. **Attachments, Windows:** attach a scanned PDF, a bank statement PDF, a DOCX, an XLSX, a CSV saved by Excel as "Unicode Text", a CSV with accented names, a 20MB log, a file named `Invoice #12.pdf`, and a file with no extension. Ask about a sentence that only appears in each, then ask again two messages later.
3. **Attachments, Android:** the same with files from Downloads and Google Drive.
4. **Statement to CSV:** convert one real bank statement; the totals tie out, the chat shows a table, and the CSV has the five columns.
5. **Code:** run `print(sum([1,2]))` in Python and `const n: number = 3; console.log(n)` in TypeScript on each device (the first Python run downloads the engine and needs internet once). Ask for Python that imports pandas. Ask for Python that fetches a web page: it must be refused.
6. **Sync:** pair Windows to Android and Android to Windows. The same code shows on both; decline once; allow the Windows firewall prompt; sync a chat; delete it on one side; minimise the Windows app and sync again. Private and PIN-locked chats must not arrive.
7. **Models:** load a model, press Test, close the app during the test, reopen, then start a different model. Note the backend (CPU/Vulkan), the RAM shown in Diagnostics, and whether the old engine process is gone in Task Manager.
8. **Speed:** with one small and one medium model, note time to first token and tokens per second from Diagnostics, idle and while replying.
9. **Privacy:** lock a project with a PIN; its chats, pins and artifacts do not show in search, Ask my notes, another project's page, or phone reminders.
10. **Projects:** create Accounting, Coding and Research projects; in a Business project tap Move to bring My Practice clients in; add a deadline and check the phone reminder.
11. **Artifacts and code:** save code from a reply, edit it, compare versions, export it on Windows and open the file.
12. **Layout:** phone keyboard over the message box, tablet or foldable split view, Windows window narrow and wide; Easy Mode, Diagnostics, and the terminal and iMessage themes once each.

## 2. What CI or an emulator can take over (so the sitting gets shorter)

- **Android emulator job:** build an x86_64 APK (`atlas-apk.yml` with `test_abis: ["x86_64"]`) and run the Maestro flows in `e2e/maestro` on an Ubuntu runner with KVM. New flows to add: attachments pushed with adb, Python and TypeScript runs, upgrade from 584 with data kept. Covers steps 1, 3 and 5 on Android.
- **Windows runner job:** the Windows workflow already runs the packaged self-test (JavaScript, Python, numpy, blocked fetch, TypeScript). Add a silent install over build 81 and a Playwright Electron run that attaches the step 2 files with a tiny test model. Covers steps 1, 2 and 5 on Windows.
- **Timing baselines:** one small model on both runners, results saved as workflow files so later runs can be compared. Relative only; real numbers still come from step 8.
- Steps 6 (real Wi-Fi pairing), 7 (your GPU and RAM), 8, 9's phone reminders and 12 stay on your devices.

## 3. UI redesign and branding (after the device pass)

1. A short review of two or three desktop layout mockups, so the direction is agreed before any code.
2. One batch for the desktop shell (menus, panes, search, shortcuts, restoring the last session), built on the existing theme system.
3. One batch for the name and icon on Windows, Android and the web, keeping app IDs, storage paths and release tags.
4. A final build and a repeat of steps 1, 2, 5 and 12.
