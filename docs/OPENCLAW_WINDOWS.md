# Atlas with OpenClaw on Windows (rough draft)

Atlas works with OpenClaw. It does not replace it. OpenClaw keeps its plugins, its agents and its ability to see and use the
screen. Atlas sends a task and reads the answer. A local model server (llama) stays available for Atlas's own chat; OpenClaw
handles the work that needs the computer.

## How Street Advisory does it (what this copies)

Street Advisory (`portable/Application`) uses two routes to OpenClaw:

1. The command line: `openclaw agent --agent <id> --session-key <key> --message-file <file> --thinking off --timeout <s> --json`.
   The task goes in a file, not on the command line. The answer is read from the JSON in a fixed order: `final`, `payloads[].text`,
   `choices[0].message.content`, then the same under `result`, then `result.meta.finalAssistantVisibleText`.
   It also reads `openclaw --version` and `openclaw gateway status --json --require-rpc` to see whether OpenClaw is ready.
2. The gateway: an OpenAI-style `POST /v1/chat/completions` with a bearer token.

It finds the program from an environment variable, then a bundled folder, then the search path. On Windows the npm shim is a `.cmd`
file, which has to run through `cmd.exe`.

## What Atlas has now

| Piece | Where | State |
|---|---|---|
| Command-line route | `desktop/lib/openclawCli.cjs` | Built. Tested with a stand-in program on Linux. Not run against a real OpenClaw or on Windows. |
| Bridge to the app window | `desktop/main.cjs`, `desktop/preload.cjs` (`atlasHost.openclaw.agent`, `.status`) | Built |
| Tool | `src/services/openclaw/openclawTool.ts` (`ask_openclaw`) | Uses the command line first, then the saved gateway address |
| Client for the bridge | `src/services/openclaw/openclawLocal.ts` | Built, tested |
| Gateway route | `desktop/lib/openclaw.cjs`, `openclawClient.ts`, Settings > OpenClaw | Built earlier |

Safety: the task text is only ever written to a temporary file. The agent name and session key may use letters, digits and `. _ : @ -`
only, and every path or argument is checked before anything starts. The temporary folder is removed afterwards.

Set `ATLAS_OPENCLAW_PATH` to the `openclaw` file if it is not on the search path.

## Not done yet

- Run it against a real OpenClaw on Windows. The `.cmd` route through `cmd.exe` is the least certain part.
- One OpenClaw session per Atlas chat. Today every task uses the session `atlas`.
- Streaming the reply while OpenClaw works, and a Stop button that ends the task.
- A status line in Settings > OpenClaw from `atlasHost.openclaw.status()` (installed, version, gateway answering).
- Screen control and plugins: these stay in OpenClaw. Atlas only needs a way to show what OpenClaw is doing.

## Non-LLM models on Windows

| Kind | State on Windows |
|---|---|
| Image generation | Built: stable-diffusion.cpp child process (`desktop/lib/sd.cjs`), CPU run checked. |
| Voice cloning | Built, not run on a PC: voicebox sidecar (`desktop/lib/voicebox.cjs`, Settings > Backup > Cloned voices). |
| Speech to text | Built: Whisper in the app window (WebGPU or WebAssembly). |
| Natural voices | Built: Kokoro and Piper in the app window. |
| Video generation | Gap. Only narrated slides saved as a video exist. A text-to-video model needs its own sidecar or an OpenClaw plugin. Not started. |
