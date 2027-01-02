# Public release runbook (0.615)

This is the exact path from the open pull request to public web, Android and Windows releases. It does not invent device results. Stable publishing stays blocked until real device runs are recorded. Preview builds can be public.

## Current state

- Branch: `feat/designer-skills-audit-0.613`, open pull request: <https://github.com/coolchan03/Atlas/pull/126>.
- Version: `0.615`.
- Local checks for this pass: TypeScript passes, focused release/version/evidence tests pass, and the 400-item audit is in `docs/AUDIT_400_RELEASE_0.615_2027-01-02.md`.
- Release evidence: `docs/release-evidence/{android,windows,web}.json` have `version: "0.615"`, `testedDevices: []` and `deviceTests: "not-run"`.
- Public publish has not been started from this workspace: `gh` is not installed, no GitHub token is present, and this workspace cannot merge pull requests or dispatch GitHub workflows.
- Stable gate: closed on purpose. Preview builds are public. Stable builds need real device runs first.

Direct links to start publishing after the pull request is merged into `main`:

- Pull request #126: <https://github.com/coolchan03/Atlas/pull/126>
- Web workflow: <https://github.com/coolchan03/Atlas/actions/workflows/atlas-web.yml>
- Android workflow: <https://github.com/coolchan03/Atlas/actions/workflows/atlas-apk.yml>
- Windows workflow: <https://github.com/coolchan03/Atlas/actions/workflows/atlas-windows.yml>
- All workflows: <https://github.com/coolchan03/Atlas/actions>

## 1. Merge the pull request

1. Open PR #126 and wait for **Atlas Core Audit** to pass on the latest commit.
2. Merge PR #126 into `main`.

## 2. Publish the web preview

The push-to-main web workflow builds automatically only when the version ends in `0`. Version `0.615` therefore needs a manual run.

1. Open **Actions → Build Atlas web (PWA) → Run workflow**.
2. Branch: `main`.
3. Tick `deploy: true` and `preview: true` for a clearly labelled public preview site.
4. Start the workflow. It deploys the GitHub Pages site from `gh-pages`.
5. Open the Pages URL and check the new build loads. Reload once with the network off to check the shell still opens.
6. Leave `preview` off for a stable deploy only after the real browser evidence is recorded in `docs/release-evidence/web.json`.

## 3. Publish an Android preview release

1. Open **Actions → Build Atlantis APK → Run workflow**.
2. Branch: `main`.
3. Tick `publish: true` and `prerelease: true`. Optionally tick `draft: true` first so you can check the release notes before it is visible.
4. Start the workflow. The signed APK (or APKs) are attached to a public GitHub Release named from the workflow run number.
5. Download the 64-bit ARM APK on a real phone. Install it, keep existing chats and models, and run the smoke checks in `docs/RELEASE_SMOKE_TEST.md`.
6. Record the real result in `docs/release-evidence/android.json` with device, Android version, model, build number, scenario, logs and screenshots. Do not mark anything `pass` that you did not see.

Without `publish: true`, the workflow uploads a workflow artifact only. That is not a public release, and the artifact expires after a few days.

## 4. Publish a Windows preview release

1. Open **Actions → Build Atlantis for Windows → Run workflow**.
2. Branch: `main`.
3. Tick `publish: true` and `preview: true` to publish a public beta and keep it off the stable update feed. Tick `draft: true` if the workflow offers it and you want to review first.
4. Start the workflow. It attaches the Setup exe, portable exe and flash-drive zip to a public GitHub Release.
5. On a real Windows PC, run the Setup exe, portable exe and zip. Test install over the old app, the in-app update check, and the smoke checks in `docs/RELEASE_SMOKE_TEST.md`.
6. Record the real result in `docs/release-evidence/windows.json` with PC model, Windows version, build number, scenario, logs and screenshots.

## 5. Open the stable channels

Stable publishing is allowed only after all three evidence files record real runs, passing checks and linked logs or screenshots.

1. Fill `docs/release-evidence/android.json`, `windows.json` and `web.json`. Use `scripts/release/release-evidence.example.json` for the shape. Keep old device runs as history only; the gate reads the run for `0.615`.
2. Run the guards locally or wait for CI:

```bash
npx jest __tests__/unit/release/releaseEvidence.test.ts __tests__/unit/workspace/releaseGate.test.ts
```

3. Confirm the evidence has a real `platform` device pass, a scenario, at least one log or screenshot reference, rollback notes and migrations (`tested` is true only when tested).
4. Dispatch **Build Atlantis APK** with `publish: true` and `prerelease: false` (stable).
5. Dispatch **Build Atlantis for Windows** with `publish: true` and `preview: false` (stable).
6. Dispatch **Build Atlas web (PWA)** with `deploy: true` and `preview: false`.
7. Check each public release page: build number is new, every install file downloads, About shows `0.615` and the new build number, and the in-app update check works.

If only one platform has real device results, publish only that platform and keep the others in preview. Do not bypass the release gate with a fake evidence edit.

## Smoke checks that must be observed

Use `docs/RELEASE_SMOKE_TEST.md` for the full matrix. Self-check has a **Release check** list for Android, Windows and Web. Mark Pass or Fail only for what you saw, then copy the report into your notes. It stays on the device and never edits the evidence files or opens the stable gate. At minimum record:

- Android: clean install and upgrade, encrypted backup and restore, two-device sync conflict, one coding task, network interruption, team artifact files.
- Windows: Setup exe, portable exe and zip start, update check, shell sandbox and trusted folder, backup/restore and coding, Windows OCR and screen control on a real desktop.
- Web/PWA: HTTPS load, offline reload, install and run a tool, browser form approval, network interruption, service worker refresh.

## Remaining blockers before a stable claim

- Real Android phone/tablet runs, real Windows 11 runs (including mixed-DPI screen control/OCR), and real browser runs are still required.
- Three old crash reports still need the real failing inputs or logs: long-message crash, coding timeout, and first-use bank statement PDF crash.
- Some features are deliberately partial: Android app control is not built; Windows local OCR fallback package is not bundled; multi-pane side-by-side planner is not rendered.
- Physical Windows and Android installers were not run from this workspace. The Android Kotlin share change was not compiled with Gradle here because Java and the Android SDK are not available.
