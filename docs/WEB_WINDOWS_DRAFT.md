# Web and Windows draft (0.0.261)

Draft, not a release. Nothing here is published until the owner asks for it.

## What the draft includes

- Web build: typecheck clean, Vite build produces a PWA (191 precache entries).
- Windows shell: `desktop/lib/shell.cjs` runs a PowerShell command with a 30 minute limit and a 4 MB output cap.
  Off unless shell access is on, and only for a command the person approved. Test: `desktop/test/shell-test.cjs`.
- Hidden on both: voice lab (web), metal detector, step counter, storm watch. Hidden on Windows also: compass, Trail, Sensors.
- Shown on Windows: noise meter, recorder.
- Voice sample checks for cloning (`web/src/engines/tts/voiceReference.ts`).

## Temporary (will change)

- Voice cloning on Windows has no engine yet. Planned: voicebox as a sidecar process (see the to-do in WEB_WINDOWS_PARITY.md).
- Shell runner has no Settings switch, no approval prompt, and no coding tool calls it yet.
- Shell runner has no denylist for destructive commands.
- The PowerShell path has only been tested on Linux (refusal paths). Not run on Windows yet.
- Web build has no clone engine; the voice lab is hidden.
- Windows layout and keyboard shortcuts use the web layout.
- Windows machine control (screen, mouse, keyboard) is built in `src/windowsHost/screenTools.ts`; see `docs/future/machine-control.md`.

## Permanently different

- Android is the primary build with on-device voices (sherpa-onnx), the camera, the phone sensors and background work.
- Windows has a desktop shell: shell access, a local model host (llama-server, sd), and machine control (screen, mouse, keyboard). It does not
  have the phone sensors (compass, step counter, barometer, metal detector) and never will.
- Web is a trimmed-down build: no native modules, no shell, no local model host. It runs in the browser only.
- Voice cloning on Windows uses a separate engine process, not the phone engine. Model weights and licences differ per platform.

## To finalize

1. Settings switch for shell access, with a clear warning, and an approval prompt per command in the coding tools.
2. Denylist and audit log for shell commands.
3. Run `shell-test.cjs` and a real PowerShell command on Windows.
4. Voicebox sidecar: process start and stop, health check, the `atlasHost.voice` bridge, and the web AtlasTts clone methods.
5. Windows keyboard shortcuts and a desktop layout.
6. Decide whether the web build hides or shows Recorder (currently shown with the browser microphone).
7. Publish a Windows and web release only when the owner asks.
