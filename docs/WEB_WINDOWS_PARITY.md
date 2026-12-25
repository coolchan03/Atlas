# Atlas on the web (PWA) and Windows: what works

The web app and the Windows app are the same React Native code as the Android app (`src/`, `App.tsx`), compiled with
react-native-web. Native features are provided by web implementations in `web/src/` (see `docs/PORT_STATUS.md` for the
architecture). This page lists what you get on each platform and what cannot work.

Legend: **full** = same as Android. **partial** = works with limits. **no** = not possible there.

| Area | Android | Web (PWA) | Windows app |
|---|---|---|---|
| Screens, navigation, themes, chats, projects, agents, learning mode, study mode, backup | full | full | full |
| Storage | app folder | browser storage (OPFS), persistent when installed | real files in `%APPDATA%\Atlas\data` |
| Text models (GGUF) | llama.cpp native, NPU / OpenCL / Vulkan | **partial**: llama.cpp in WebAssembly on the CPU (SIMD, multi-threaded). Files up to about 2 GB per model. 1-4B models are usable | **full speed**: bundled `llama-server` (CPU, Vulkan for NVIDIA / AMD / Intel GPUs, optional CUDA), any GGUF size, tools, thinking, vision (mmproj) |
| Models on a computer on your network (Ollama, LM Studio) | full | full (the server must allow CORS) | full |
| WebGPU models | no | **yes**: WebLLM models run on the GPU in the browser (written and loaded, but only a software GPU was available to test with; see Known limits) | yes, same engine |
| LiteRT models, Qualcomm NPU, Hexagon, QNN | yes | no (hidden) | no (hidden). Windows machines have no NPU path here |
| Vision (pictures to a model) | full | no (text only in WASM) | full with a vision model + projector |
| Image generation | full | no (needs a child process) | yes, CPU verified (stable-diffusion.cpp, Vulkan on a GPU; SD 1.5, SD-Turbo, SDXL; import your own .safetensors / .gguf) |
| Code playground (JavaScript, TypeScript, Python, JSON; HTML and CSS previews; structure checks for Java, HTML and CSS) | full | **full**: the sandboxes and previews run in an iframe with scripts only, under the same network block | full (same pages, the desktop app's window) |
| Offline device sync (chats, projects, agents, files between your devices) | phone to phone over Wi-Fi | no (a browser cannot listen for connections) | **yes**, PC to phone or PC to PC over the local network (the same encrypted protocol as the Android app; Settings > Backup & sync; the PC shows the QR code, the phone scans it; allow Atlas through the Windows firewall on private networks) |
| Natural voices (Kokoro) | full | **full**: Kokoro-82M on WebGPU (WASM fallback), cached for offline use | full (same engine) |
| Piper voices (Amy, Ryan, Lessac, Joe, HFC) | full | **full** (VITS ONNX, cached for offline use) | full |
| KittenTTS, Pocket TTS, imported voice files | full | no | no (Android keeps those engines) |
| Cloned voices from a WAV recording | full (sherpa-onnx) | no | Settings > Backup > Cloned voices (voicebox server; built, not tested on a PC) |
| System voice (read aloud) | Android voices | browser / OS voices (on Windows: the installed Windows voices) | Windows voices |
| Speech to text | Whisper (whisper.cpp) | Whisper through transformers.js (WebGPU / WASM), offline after the first download; browser speech recognition as the "system" recogniser | same as web |
| Hands-free voice mode, read aloud, podcasts (with Kokoro) | full | full | full |
| Offline library (Atlas packs), search, RAG | full | full (SQLite + FTS5 in WebAssembly, saved to browser storage) | full |
| Kiwix encyclopedias (ZIM) | native libkiwix, full-text search | **partial**: in-app ZIM reader (zstd / xz / stored clusters), search by article title, article text. No full-text (Xapian) search. Downloading from Kiwix mirrors from a browser can be blocked by the mirror's CORS rules: download the .zim and import it with the file picker | same reader, no CORS limit |
| Offline maps (Mapsforge) | native map view | **works**: in-app Mapsforge reader and canvas map (roads, buildings, water, labels, saved places, GPS dot, "what is near me" place search). Map servers do not allow downloads from web pages (no CORS): download the .map from download.mapsforge.org and add it with Maps > Maps on phone | **works**, and the map downloader works too |
| GPS, compass, torch, sensors | yes | where the browser exposes them (phones: GPS, compass, light, motion; torch on some Android Chrome) | location by IP / Windows location service; no compass or torch on most PCs |
| Camera / photo import | yes | yes (file picker, camera capture on phones) | file picker |
| Documents (PDF, Word, ...) | yes | yes (PDF through pdf.js incl. page images for scans) | yes |
| Share to Atlas | Android share sheet | PWA share target (text and links) | open files with Atlas (.gguf and documents) |
| Reminders / alarms | exact alarms | notifications while the app is open | notifications while the app runs |
| Background work with the screen off | foreground service | limited by the browser (a screen wake lock is held during downloads and generation) | **full** (the window can be hidden; downloads and generation continue) |
| PIN-protected chats, encrypted backups | Android Keystore | WebCrypto (same file formats: a backup made on Android restores here) | WebCrypto + Windows DPAPI for secrets |
| Install | APK | "Install" in Chrome / Edge / Safari "Add to Home Screen" | Setup exe, portable exe, zip |
| Updates | APK | automatic service-worker update | automatic (GitHub releases) |

## How offline works on the web

1. Open the site once. The service worker downloads the whole app (about 40 MB) and keeps it.
2. Install it (Install button, or the browser's menu). It then opens like a normal app with no network.
3. Models, voices and library packs are downloaded by the app itself into browser storage and stay there. The browser can
   evict storage under pressure; installing the app and the "persistent storage" request the app makes prevent that.
4. The first time you use Whisper or a Kokoro voice the model is fetched from Hugging Face. After that it is cached.

## Known limits of the browser build

- **Memory.** A browser tab can address about 4 GB of WebAssembly memory, and mobile browsers give a tab far less. A 7B model will
  not load in a browser. Use the Windows app, or a model server on your network.
- **Safari / iOS.** WebGPU and multi-threaded WebAssembly need a recent Safari. Voice and offline library work; large models do not.
- **Firefox.** Works; WebGPU is behind a flag on some versions, so Kokoro and Whisper fall back to the slower WebAssembly path.
- **Speech recognition by the browser.** Chrome can send audio to its speech service when on-device recognition is not installed.
  Whisper (Models > Speech) never leaves the device.
- **File access.** A browser cannot read arbitrary folders. Imports go through the file picker. The Windows app can open any file
  you pick and keeps its data in a normal folder you can back up.

## Windows app: requirements and troubleshooting

- Windows 10 or 11, 64-bit. Roughly 700 MB of disk for the app and more for models (stored in `%APPDATA%\Atlas\data`, open it from Help > Open the data folder).
- **AI engine.** The installer bundles llama.cpp (`llama-server.exe`): a Vulkan build (NVIDIA, AMD and Intel GPUs, current graphics driver) and a CPU build. Atlas picks the GPU build when a GPU is found and falls back to the CPU build, then to the in-app WebAssembly engine.
  If the engine does not start, install the "Microsoft Visual C++ Redistributable (x64)" and update the graphics driver.
- **Image generation.** The installer also bundles stable-diffusion.cpp (`sd-cli.exe`, Vulkan and CPU builds). Models > Image lists Stable Diffusion 1.5, SD-Turbo, SDXL-Turbo and SDXL files (about 1.5 to 7 GB each); you can also import your own `.safetensors` / `.gguf` checkpoint. A graphics card (Vulkan) is used when found; otherwise the CPU makes the picture (a 256 px SD-Turbo picture takes about 25 seconds on a 4-core CPU).
- **Device sync.** Settings > Backup & sync > Offline device sync talks to your phone or another PC on the same network. Windows asks once whether Atlas may use the network: allow it on private networks (port 47839). Show the pairing QR code on the PC and scan it with the phone.
- **Speech and natural voices** (Whisper, Kokoro, Piper) run inside the app on the GPU through WebGPU, or on the CPU. They download once, then work offline.
- **Models on another computer** (Ollama, LM Studio) work as on the phone: Models > Add Remote Server.
- **Unsigned installer.** Builds are not code signed, so Windows SmartScreen may say "unknown publisher": More info > Run anyway.
- **Updates** come from GitHub releases (the app checks 15 seconds after start and installs on exit).
- **WebGPU models** (the "(WebGPU)" entries in Models) run on the GPU inside the app. GPUs without 16-bit shader support automatically get the 32-bit builds of the same models.

## Wording

The app text says "this phone" and "your phone" in many places. The web and Windows builds swap those words when they are built (`web/vite-plugins/deviceWords.ts`): "device" on the web, "computer" in the Windows app. Files about pairing, maps and survival content keep the original wording.

## Hidden on web and Windows

`src/platform/featureSupport.ts` is the one list of what each build shows. Hidden screens are left out of the hub, the
search palette, the sensors grid, Home tiles and widgets; each hidden entry has a TODO with what is missing.

| Screen | Web | Windows | Missing |
|---|---|---|---|
| Voice lab (voice cloning) | hidden | Settings > Backup > Cloned voices (voicebox server; built, not tested on a PC) | web: KittenTTS / Pocket TTS in WebAssembly; Windows: standalone Voice lab screen not built |
| Metal detector | hidden | hidden | a magnetometer stream |
| Step counter | hidden | hidden | a step counter API |
| Storm watch | hidden | hidden | a barometer and a background service |
| Compass | shown where the phone reports it | hidden | PCs have no compass |
| Trail, Sensors | partial | removed | a desktop is not carried around and has no motion sensors |
| Noise meter, Recorder | partial | shown | the microphone, where the browser or Windows allows it |
| Screen control (screen tools) | none | full | Windows app only: Electron desktopCapturer, user32 and UI Automation; see `docs/future/machine-control.md` |

## Windows: built in code and still open

Built in code. Each needs a real Windows check:

- **Voice lab and cloner (voicebox).** Settings > Backup > Cloned voices sets up the Voicebox server (MIT, github.com/jamiepine/voicebox) in the Atlas data folder with uv and a private Python 3.12, starts it, adds a voice from a WAV recording, and lists and removes voices. `desktop/lib/voicebox.cjs` handles install, start, stop and allowed routes; `desktop/main.cjs` exposes `voice:status/start/request/stop/install`; `web/src/engines/tts/ClonedVoicesPanel.tsx` registers the Settings panel through `web/src/main.tsx` when `atlasHost.voice` exists. A server program the person already has can still be started with `command`. Tests: `desktop/test/voicebox-test.cjs`, `__tests__/rntl/clonedVoicesPanel.test.tsx`. Still open: progress lines while a model downloads, web clone methods, and the standalone Voice lab screen on Windows. Android keeps sherpa-onnx: voicebox is PyTorch and does not run on the phone.
- **Local SearXNG.** `desktop/lib/extras.cjs` sets local SearXNG up in the background on the first run (`ATLAS_SELFTEST=1` and `ATLAS_NO_AUTO_INSTALL=1` skip it), and `searxng:start` sets it up on demand too. The Local SearXNG provider starts the server when a search needs it.
- **Shell access.** `desktop/lib/shell.cjs` runs one PowerShell command with a 30-minute limit, a 4 MB output cap, streaming output and Stop. It runs only when shell access is on and the person approved the command, blocks destructive commands with a denylist, and enforces allowed folders. `src/services/tools/shellPolicy.ts` gives four modes under Coding rules (off, ask, allow list, full) plus folder limits. `run_shell` is a Windows-only tool in the Coder tool list, every call passes the approval gate and is written to the tool audit log (`src/services/tools/toolAudit.ts`, `ToolAuditScreen.tsx`). Tests: `desktop/test/shell-test.cjs`, `__tests__/unit/tools/shellTool.test.ts`. Still open: a real PowerShell run on Windows, a restricted job object, and remembering an approved command.
- **Desktop layout and shortcuts.** The side rail (`src/components/SideRail.tsx`), command palette (`src/components/CommandPalette.tsx`) and keyboard shortcuts (`src/navigation/useKeyboardShortcuts.ts`) are used by the wide layout and desktop sidebar. Check them in the Windows app.
