# Public release runbook (0.613)

This is the exact path from the open pull request to public Android, Windows and web releases. It does not invent device results. Stable publishing stays blocked until real device runs are recorded.

## Current state

- Branch: `feat/designer-skills-audit-0.613`, pull request #126.
- Version: `0.613`.
- Local checks after the last pass: TypeScript passes, changed-file ESLint passes with 0 errors and 0 warnings, and the focused suites for the follow-up changes pass.
- Release evidence: `docs/release-evidence/{android,windows,web}.json` still have `testedDevices: []` and `deviceTests: "not-run"`.
- Stable gate: closed on purpose. Preview builds can be public. Stable builds need real device runs first.

This workspace cannot merge pull requests, dispatch GitHub workflows or run phones or Windows PCs. Do those steps in GitHub and on real hardware.

## 1. Merge and publish the web app

1. Open PR #126. Wait for **Atlas Core Audit** to pass on the latest commit.
2. Merge PR #126 into `main`.
3. The **Build Atlas web (PWA)** workflow runs on the push to `main` and deploys the public GitHub Pages site from `gh-pages`.
4. Open the Pages URL and check the new build loads. Reload once with the network off to check the shell still opens.

If the web workflow needs a manual run, use **Run workflow** on `main` with `deploy: true`. Leave `preview` off for a stable deploy only after the device evidence is recorded; tick `preview: true` for a clearly labelled preview site.

## 2. Publish an Android preview release

1. Open **Actions → Build Atlantis APK → Run workflow**.
2. Branch: `main` (after the merge).
3. Tick `publish: true`.
4. Tick `prerelease: true` for a public beta. Optionally tick `draft: true` first so you can check the release notes before it is visible.
5. Start the workflow. The signed APK (or APKs) are attached to a public GitHub Release named from the workflow run number.
6. Download the 64-bit ARM APK on a real phone. Install it, keep existing chats and models, and run the smoke checks in `docs/RELEASE_SMOKE_TEST.md`.
7. Record the real result in `docs/release-evidence/android.json` with device, Android version, model, build number, scenario, logs and screenshots. Do not mark anything `pass` that you did not see.

Without `publish: true`, the workflow uploads a workflow artifact only. That is not a public release, and the artifact expires after a few days.

## 3. Publish a Windows preview release

1. Open **Actions → Build Atlantis for Windows → Run workflow**.
2. Branch: `main` (after the merge).
3. Tick `publish: true` and `preview: true` to publish a public beta and keep it off the stable update feed. Tick `draft: true` if the workflow offers it and you want to review first.
4. Start the workflow. It attaches the Setup exe, portable exe and flash-drive zip to a public GitHub Release.
5. On a real Windows PC, run the Setup exe, portable exe and zip. Test install over the old app, the in-app update check, and the smoke checks in `docs/RELEASE_SMOKE_TEST.md`.
6. Record the real result in `docs/release-evidence/windows.json` with PC model, Windows version, build number, scenario, logs and screenshots.

## 4. Open the stable channels

Stable publishing is allowed only after all three evidence files record real runs, passing checks and linked logs or screenshots.

1. Fill `docs/release-evidence/android.json`, `windows.json` and `web.json`. Use `scripts/release/release-evidence.example.json` for the shape. Keep old device runs as history only; the gate reads the run for 0.613.
2. Run the guards locally or wait for CI:

```bash
npx jest __tests__/unit/release/releaseEvidence.test.ts __tests__/unit/workspace/releaseGate.test.ts
```

3. Confirm the evidence has a real `platform` device pass, a scenario, at least one log or screenshot reference, rollback notes and migrations (`tested` is true only when tested).
4. Dispatch **Build Atlantis APK** with `publish: true` and `prerelease: false` (stable).
5. Dispatch **Build Atlantis for Windows** with `publish: true` and `preview: false` (stable).
6. Let the push to `main` deploy the stable web build.
7. Check each public release page: build number is new, every install file downloads, About shows 0.613 and the new build number, and the in-app update check works.

If only one platform has real device results, publish only that platform and keep the others in preview. Do not bypass the release gate with a fake evidence edit.

## Smoke checks that must be observed

Use `docs/RELEASE_SMOKE_TEST.md` for the full matrix. Self-check has a **Release check** list for Android, Windows and Web. Mark Pass or Fail only for what you saw, then copy the report into your notes. It stays on the device and never edits the evidence files or opens the stable gate. At minimum record:

- Android: clean install and upgrade, encrypted backup and restore, two-device sync conflict, one coding task, network interruption, team artifact files.
- Windows: Setup exe, portable exe and zip start, update check, shell sandbox and trusted folder, backup/restore and coding, Windows OCR and screen control on a real desktop.
- Web/PWA: HTTPS load, offline reload, install and run a tool, browser form approval, network interruption, service worker refresh.

## Decisions recorded in this pass

- **Windows package shape:** keep the Setup exe, portable exe and flash-drive zip. They cover normal installs, updates and USB use. Do not collapse to one file yet.
- **Protected project move:** moving a chat out of a protected project keeps the chat's own PIN protection. Added a test for this. If the person wants the PIN gone, they remove the chat PIN separately.
- **Nearby sync failures:** background sync errors now appear in Offline device sync settings with a **Try again** button. They are no longer hidden.
- **Diagnostics summary:** Settings → Diagnostics can copy or share a redacted summary. About still has the fuller redacted log share.
- **First-run guidance:** First steps now includes **Try a skill** alongside model, project, pairing and backup.

## Remaining blockers before a stable claim

- Real Android phone/tablet runs, real Windows 11 runs (including mixed-DPI screen control/OCR), and real browser runs are still required.
- Three old crash reports still need the real failing inputs or logs: long-message crash, coding timeout, and first-use bank statement PDF crash.
- Some features are deliberately partial: Android app control is not built; Windows local OCR fallback package is not bundled; multi-pane side-by-side planner is not rendered.
- Physical Windows and Android installers were not run from this workspace.
