# How to build and publish Atlantis

This is the owner's guide for getting a new Atlantis APK. It covers what happens when you push, what to check, and how to publish. Nothing here needs a computer with Android tools installed: the build runs on GitHub's servers.

## 1. Get the code onto GitHub

Builds start when a commit is pushed to one of the branches listed in `.github/workflows/atlas-apk.yml`. Right now that includes `feat/engine-prism-qwen4`.

```bash
git push origin feat/engine-prism-qwen4
```

Pushes are only accepted when the code passes the checks in `.husky/pre-push`, which run lint, typecheck, and the relevant tests.

## 2. Watch the build

On GitHub, open the Actions tab and choose "Build Atlantis APK". Each ABI (CPU type) builds as its own job. A run passes when every job passes, and a failed job names the step that broke.

The first few steps check the code before the long build starts: the feature contract gate, the TypeScript gate, and the source lint gate. A failure there is almost always a code problem, and the log shows the file and line.

## 3. Download the APK

When the build passes, the APK is uploaded as a workflow artifact on that run. Open the run's Summary page and download the file named `Atlantis-<run number>.apk`.

## 4. Install it on the phone

Copy the APK to the phone, open it, and allow installs from that source when Android asks. The Debug build installs next to the store build under a different app id, so both can stay on the phone.

## 5. Publish a release (owner only)

Publishing creates a GitHub release with the APK attached. Only run this when you want the APK shared:

1. Open Actions, choose "Build Atlantis APK", and press "Run workflow".
2. Turn on `publish`, then press "Run workflow" again.
3. The release appears under Releases, named after the run number.

Do not publish a minified trial build. It is uploaded as a workflow file only, as the workflow description says.

## 6. If something goes wrong

- **A gate fails before the build:** read the log for the file and line it names, fix it on the branch, and push again.
- **A size budget fails:** the size gate reads `config/size-budgets.json`. A `null` limit only records the size. Set a number to make a larger APK fail.
- **The phone will not install the APK:** check that the phone's Android version meets the app's minimum, and that the APK was not cut off during download.

## What this guide does not cover

Startup time on the phone, the notifications test, and the headphone trigger need a real device. Check them by hand after installing.
