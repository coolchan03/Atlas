# OpenClaw: what the source says (read from openclaw/openclaw, MIT, shallow clone)

Source read: docs/nodes/computer-use.md, docs/tools/permission-modes.md, docs/plugins/building-plugins.md,
docs/plugins/llama-cpp.md, extensions/cua-computer. Nothing here was run; it is reading, not testing.

## Screen control
- OpenClaw does not click by itself on Windows. The `cua-computer` plugin wraps the npm package `@trycua/cua-driver`
  (pinned 0.37.0) and talks to it over MCP. The agent calls one `computer` tool with one action per call.
- Actions: screenshot; left/right/middle/double/triple click, mouse_move, drag, mouse down/up; scroll; type, key, hold_key; wait.
  Window-level actions (list_windows, accessibility tree, launch_app, bring_to_front) exist where the driver supports them.
- Every coordinate action must echo the `frameId` of the latest screenshot, so a stale screenshot cannot be clicked.
- A vision-capable model is required. Coordinates are pixels in the delivered image.
- The Windows MSIX build runs the agent in an isolated desktop, not the person's own session.
- The driver is a separate project (trycua/cua). Its license was not checked (GitHub access to it was not enabled here). Check before bundling.

## Permissions
- Exec modes: deny, allowlist, ask, auto, full. `auto` runs allowlist matches and has a reviewer decide the misses.
- Allowlists bind the resolved executable path, not just the command text. Approvals can be forwarded.
- Tool policy decides whether the `computer` tool is exposed at all (a `coding` profile excludes it unless added).

## Plugins
- TypeScript ESM packages against the plugin SDK, which is marked experimental. Plugins can add channels, model providers,
  CLI backends, agent tools and hooks. Needs Node 24.16+ or 26.1+ and a pinned host version.
- There is no Windows app in `apps/` (macos, ios, android, linux only). Windows uses the CLI/Gateway.

## Models
- OpenClaw has a `llama-cpp` provider that connects to an existing `llama-server` over the OpenAI-compatible transport.
  So Atlas's own llama-server on loopback can be OpenClaw's model: one engine, no Ollama.

## Decision
OpenClaw integration is cancelled. Atlas builds its own machine control and permission gate; the sections below are the reference for that.

## What this means for Atlas on Windows
- Atlas has its own screen tools in `src/windowsHost/screenTools.ts` and `desktop/lib/screen.cjs`: Electron's own desktopCapturer takes the screenshot (attached to the tool result for the model's vision projector) and Windows' own user32, SendKeys and UI Automation list controls and send input. No third-party driver is used.
- The permission gate is `src/services/tools/toolPolicy.ts` and `src/services/tools/toolGate.ts`; the shell permission modes are `src/services/tools/shellPolicy.ts`.
- Do not port OpenClaw plugins: the SDK is experimental and plugins are written against OpenClaw's host. Connect to a running
  OpenClaw Gateway instead when someone wants its plugin ecosystem.
