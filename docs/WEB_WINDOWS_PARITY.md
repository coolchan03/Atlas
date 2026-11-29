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
| Offline device sync (chats, projects, agents, files between your devices) | phone to phone over Wi-Fi | no (a browser cannot listen for connections) | **yes**, PC to phone or PC to PC over the local network (the same encrypted protocol as the Android app; Settings > Backup & sync; the PC shows the QR code, the phone scans it; allow Atlas through the Windows firewall on private networks) |
| Natural voices (Kokoro) | full | **full**: Kokoro-82M on WebGPU (WASM fallback), cached for offline use | full (same engine) |
| Piper voices (Amy, Ryan, Lessac, Joe, HFC) | full | **full** (VITS ONNX, cached for offline use) | full |
| KittenTTS, Pocket TTS voice cloning, imported voice files | full | no | no |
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
- **Models on a flash drive or any folder.** Models menu > Use a flash drive or disk... lists the drives that are plugged in and uses the one you pick; Models > Choose a models folder... takes any folder (an external disk, a second drive). Atlas reads the model files where they are: nothing is copied, and llama.cpp opens the file on the drive directly. A drive that already has `.gguf` files in its root or in a folder named models, LLM, LLMs or gguf is used as it is; otherwise a folder called "Atlas models" is made on it. New downloads are saved there too. The choice is remembered. If the drive is unplugged the models show as missing (nothing is written to the default folder instead); plug it back in and reopen the Models screen. Models > Use the default folder goes back. Loading a large model from a slow USB 2 stick can take minutes; a USB 3 stick or an external SSD is much quicker. Not yet checked on a real Windows PC with a real flash drive: the folder mapping is covered by `node desktop/test/mounts-test.cjs`, and the Windows runner has not yet exercised the menu.
- **Desktop layout.** In a window 1100 pixels wide or more (browser or Windows app) the app shows a wide sidebar with the page names beside their icons and a wider content column, instead of the narrow phone-style rail. Smaller windows, tablets and phones are unchanged.
- **More control of the PC.** The Windows app can minimize to the tray and open the data and models folders in Explorer from the menu. It does not start with Windows.
- **Control of the PC (Windows app only).** Control menu > Let the AI control this PC. It is off every time Atlas starts. When on, the AI gets tools to run commands (PowerShell or cmd, with the output and exit code), take screenshots, list and focus windows, move, click and scroll the mouse, type and press keys, read and write the clipboard, open files, folders and web addresses, and drive a separate browser window (open a page, read its text, links and fields, click, type, take a picture). Safety rules, enforced in the app's main process so a web page or a prompt cannot bypass them: every action that changes something shows a native question with the exact command or action and asks each time; looking (screenshot, window list, clipboard read, reading a page) can be allowed once for the session; the browser window has its own storage, loads only http and https pages, and cannot open other windows; page text is marked as data, not instructions; Ctrl+Alt+Shift+X stops everything running and switches control off; every request, allowed or refused, is written to the log (Control > Show what the AI has done). None of this exists on Android: the tools do not appear there. Mouse, keyboard and window actions use PowerShell and user32, so they work on Windows only. Checked on Linux with stand-ins (`node desktop/test/control-policy-test.cjs`, `control-actions-test.cjs`); the mouse, keyboard and window scripts, the real dialogs and the browser window have not been run on a real Windows PC.
- **More Windows control, same safety rules.** Besides the actions above, the AI can: read this PC's details (processor, memory, disks, battery, graphics card) and check whether a program is installed; list and stop running programs (stopping asks, by id or plain name, no wildcards); start programs; work with files anywhere (list, read, write, move to the Recycle Bin: full paths only, asked every time, never remembered for the session); take a picture of one part of the screen; show a notification (asks each time); lock the PC; change the volume. Every question shows the whole command or text that will run, and a request longer than the question can show is refused. If the stop shortcut is pressed while a question is open, answering it does nothing.
- **Skills with real programs.** A skill zip or folder can bring `.ps1`, `.py`, `.bat` or `.cmd` scripts (each at most 8,000 characters). The Skills screen lists them when a skill is added. In the Windows app the AI is told which scripts the active skill brings and can run one with `skill_run`; the person sees the full script and is asked every time. On a phone the scripts are only kept. Only add skills you trust: a script runs with your account's rights.
- **Desktop conveniences.** Ctrl+Alt+Space shows or hides Atlas from anywhere; Window > Keep Atlas on top; the tray menu has the control switch and the stop button; the agent browser window gets no camera, microphone, location, notifications or clipboard.
- **Big models with AirLLM (Windows app, built in, off until you enable it).** [AirLLM](https://github.com/lyogavin/airllm) (Apache-2.0) runs a model too big for this PC's memory by splitting it by layer on disk and loading one layer at a time. The installer carries everything it needs, so nothing is downloaded later: a private copy of Python (python.org's embeddable build), AirLLM, PyTorch (the CPU build) and its requirements, built by `desktop/scripts/fetch-airllm.mjs` and placed in `resources/airllm-python`. It is **optional and never on by default**: Models > Big models with AirLLM > Enable AirLLM must be ticked before it can start, and unticking stops it. Models > Big models with AirLLM > Start with a model folder (or a Hugging Face name) asks for 4-bit or 8-bit compression and where the layer files go (about the model's size in free space; a flash drive works). Atlas's own bridge (`desktop/airllm/airllm_server.py`) speaks the OpenAI chat format on this PC only; while it runs the model is listed under Models as the server "AirLLM (big model, slow)", and the entry goes away when it stops. The normal engine is untouched. Notes: every new word re-reads every layer from disk, so a big model takes seconds to minutes per word, and the normal engine (llama.cpp) is much faster for any GGUF model that fits or mostly fits in memory. It needs a Hugging Face model (not GGUF). The bundled PyTorch is the CPU build (it adds roughly 1 GB to the installer; the workflow's `airllm` input can leave it out). For an NVIDIA card, Models > Big models with AirLLM > Use my own Python lets you pick a Python that has the CUDA build of PyTorch and AirLLM; "Use the Python inside Atlas" goes back. Its authors do not list Windows as a supported system. Checked here with a stand-in model (`node desktop/test/airllm-test.cjs`, `airllm-bundle-test.mjs`: the bridge, the manager, the bundled-Python preference, the Python path file). The bundle step itself runs only on the Windows build runner; if it fails the app is still built, without AirLLM, and the build log says so. Not run with real AirLLM, PyTorch or a GPU.

