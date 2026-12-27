# OpenClaw and ChatGPT parity checklist (version 600)

This is a working checklist, not a claim that every feature matches. It lists what Atlantis has, how to check it, and what is still missing. Nothing here has been run on a physical phone, tablet or Windows PC for version 600. Real hosted MCP servers and browser sign-in also still need a live test.

## How to check the whole app

| Check | What it covers | How |
|---|---|---|
| Feature tests | Tools, agents, following steps, book writing, agent activity, browser and on-device features | About: tap the version ten times, or Help > Feature tests. Keep the app open; the screen stays awake. |
| Overnight review | Quick feature tests plus instructions, honesty, reading, writing, study and science tools, date and time, memory, workspace files, web search and web page reading | Feature tests > Run overnight review. Plug in and leave the app open. |
| Self-check | Models, storage, backup, network and the local runtime | Settings > Self-check. Tests for features this device does not have are skipped. |
| Tool reachability | Every tool has a screen or a way to turn it on | `__tests__/unit/toolsLibrary/everyToolReachable.test.ts` |
| Version agreement | Phone, web and desktop show the same version and release notes exist | `node scripts/release/check-version-consistency.cjs` |
| MCP client and sign-in | HTTP, SSE replies, custom headers, sessions, OAuth discovery, registration, PKCE, refresh | `__tests__/unit/mcp/*.test.ts` and `__tests__/integration/mcp/mcpTools.test.ts` |
| Unit and integration tests | Changed logic | `npx jest --runInBand <suite>` and `npx tsc --noEmit -p .` |
| Windows desktop tests | Screen launch, focus, wait, file open and other desktop extras | `node desktop/test/extras-test.cjs` (run on a Windows PC to test the real window) |

## Chat and models

| Capability | Atlantis | Check |
|---|---|---|
| Local on-device text models | Yes | Feature tests and Self-check; load a model on the phone. |
| Remote OpenAI-compatible servers | Yes | Add a remote server and send a chat. |
| Vision (pictures in chat) | Yes | Attach a picture and ask about it on a vision model. |
| Image generation | Yes | Ask for an image and open the result. |
| Voice input and reading replies | Yes | Use voice input and Read aloud. |
| Chat memory and projects | Yes | Save a fact, start a new chat, ask about it; use a project. |
| Private and protected chats | Yes | Use incognito or a PIN-protected chat; MCP tools must be refused. |
| Streaming and stop | Yes | Stop a reply while it is writing. |
| System prompt and tone | Yes; default names Shelly | Check Settings > System prompt. |
| Attachments and documents | PDF, DOCX, spreadsheets, images, code and more | Attach each kind; check the safe viewer. |
| Chat folders / search | Search exists; check folders and exports in Chats | Use Search and the Chats screen. |
| Sharing and export | Check Markdown, DOCX, PDF and image export | Use the chat menu. |

## Agents and tools

| Capability | Atlantis | Check |
|---|---|---|
| Tool loop with approvals | Yes | Ask for a tool that needs approval and deny, allow once, then always allow. |
| Agent mode and multiple agents | Yes | Turn on Agent mode; use an agent from Home or Chat. |
| Step-by-step plans | Yes | Ask for a big job; check the plan and progress. |
| Browser control | Yes (WebView page) | Ask Shelly to open a site, read it and press a link; log in yourself first. |
| Windows computer control | Yes in the Windows app | Ask Shelly to look at the screen (numbered controls, screen text and a screenshot the vision model can see), open an app or file, bring a window forward and wait, then click, type, press keys, scroll and drag after your yes. |
| Local coding work folder | Yes | Point coding at a folder; check read, edit, run and undo. |
| Code sandbox and preview | Yes | Run code; open the safe preview. |
| Web search and page reading | Yes | Ask for current facts and a page summary. |
| Deep research | Yes | Start Deep Research and read the report. |
| Scheduled tasks and routines | Yes | Create a task, then check it runs at the set time. |
| Skills (SKILL.md, packs) | Yes | Import a skill and call it with /skill-name. |
| GitHub tools | Yes | List repos, read a file and open a branch or PR with approval. |
| Messaging channels | Telegram and SMS (device limits apply) | Connect Telegram; check SMS on a phone. |
| MCP tool servers | Yes; see the MCP section | Add a server, check its tools and call one. |
| Tool audit and kill switch | Yes | Open the tool audit log and turn off tools. |

## MCP third-party tools (version 600 changes)

| Capability | Status | Check |
|---|---|---|
| Web servers on phone, tablet and desktop | Yes | Add a URL such as a hosted notes or issues server. |
| Import Claude/OpenClaw JSON | Yes, `mcpServers`, `servers` list and single-entry forms | Paste a config in MCP tool servers. |
| Tools, resources and prompts | Yes, all offered to the model with approval | Connect a server that lists all three; call one of each. |
| Bearer token | Yes | Add a token or put `Authorization: Bearer ...` in the config. |
| Custom HTTP headers | Yes, from imported config | Import a config with `X-Api-Key` or another header. |
| Streamable HTTP protocol | 2025-06-18 requested; server chooses the version | Connect to a modern hosted server; check tools list and a call. |
| Session ids and reconnect | Yes, `Mcp-Session-Id` is kept; a 404 session is reopened and replayed once | Restart the server while the app stays open; check again. |
| SSE replies | Yes | Connect to a server that replies with `text/event-stream`. |
| Browser sign-in (OAuth 2.1 + PKCE) | Yes for servers that publish sign-in details and allow app registration | Add a server, press Sign in, finish in the browser. It returns to `atlas://mcp/oauth`. |
| Token refresh | Yes, before a check when expiry is near, and once after a 401 | Leave a signed-in server past token expiry, then call a tool. |
| Local command servers (stdio) | Windows app only | Import a `command` server on Windows. |
| Legacy HTTP+SSE transport (old GET `/sse` endpoint) | Not supported | Servers that only offer the 2022-era SSE transport need a bridge or a Streamable HTTP endpoint. |
| OAuth client secrets or pre-registered clients | Not supported; only public clients with automatic registration | Servers without a registration endpoint need a pasted token. |
| Android local stdio servers | Not supported | Use a web server or the Windows app. |
| Per-tool on/off | Yes; Choose tools on a server switches single tools off and clears their approvals | Open a server, press Choose tools and turn one off. |
| Changing custom headers in the app UI | Not yet; edit by re-importing the config | Remove and re-import the server. |

## Known gaps against OpenClaw and ChatGPT

- Real browser sign-in has unit tests only and needs a live test with a hosted server such as a notes, issues or docs connector.
- Some hosted MCP servers require OAuth features beyond public client registration; those need a different sign-in method.
- Old SSE-only MCP servers are not supported.
- Phone and Windows runtime checks for version 600 are still needed: onboarding slide, Home Meet Shelly card, Help and About text, browser sign-in callback, session reconnect and token refresh.
- The hidden Feature tests screen checks built-in tools, not MCP servers. Add one MCP call to a future device run after connecting a test server.
