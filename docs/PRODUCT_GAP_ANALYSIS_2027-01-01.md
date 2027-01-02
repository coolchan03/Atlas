# Product gap analysis and swarm plan (1 January 2027)

## Honest starting point

Atlas already has a very broad feature set. Making it contain **every feature** of ChatGPT, Claude, Codex and OpenClaw is not a realistic single-pass task. Those products ship every week, and many features depend on hosted accounts, cloud servers or hardware Atlas does not control. This document compares the main capabilities, says what is already here, names the real gaps, and gives a build order.

Nothing here claims device verification. The stable release gate stays closed until real phone, Windows and browser runs are recorded.

## What Atlas already has

- Local and remote models, vision, image generation, voice input, read-aloud, chat memory, projects, artifacts, search, export, PIN-locked chats, private chats and backup/restore.
- Offline device sync with conflict handling, encrypted transfer and per-device last sync time.
- Agents, Teams, Round table, Workflows, scheduled tasks, hooks, webhooks, long runs, watchers and a Work center.
- Coding workspace with approvals, rules, sandbox/preview, test loop, debug tool, worktree plans, GitHub tools and undo.
- MCP client with HTTP/SSE, OAuth 2.1 + PKCE, token refresh, sessions, resources/prompts/tools, per-tool switches and local stdio servers on Windows.
- Skills (SKILL.md, packs, status/filters, dry-run checks), Telegram and SMS channels, tool audit and kill switches.
- Offline field, study, language, writing, business, finance and science tools; no Internet is required for much of the app.

## Gaps against each product

| Area | ChatGPT | Claude / Claude Code | Codex | OpenClaw | Atlas gap |
| --- | --- | --- | --- | --- | --- |
| Chat and work in one flow | Unified Chat + Work, longer multi-step tasks, files, slides, sheets, sites | Cowork merged with chat, parallel background tasks | Codex app, cloud tasks, PR review, remote devboxes, browser | Always-on gateway, background sessions | Atlas has strong chat/agents, but long-running background work is not a single managed queue with checkpoints and monitoring. |
| Projects and collaboration | Shared projects, pages, team spaces, comments | Projects coordinate parallel sessions and shared instructions/memory | Cloud environments shared by a team | Multi-user sessions and allowlists | Atlas projects are local-first. No real-time shared pages, comments, roles or multi-user workspace. |
| Memory | User-editable memory, recall across chats, projects | Project/instruction memory, CLAUDE.md, cross-session messaging | Memory of preferences and past actions | USER.md, MEMORY.md, daily notes, searchable memory tools | Atlas has chat/agent memory and ontology. Missing an editable Memory hub with scopes, provenance, expiry, import/export and team memory. |
| Skills and plugins | Custom GPTs/apps, plugins panel | Skills, plugins and marketplaces, bundled `/` skills | Skills, custom prompts, automations | Skills precedence rules, Templates, plugin marketplace, channel plugins | Atlas has skills and bundled packs. Missing a signed plugin SDK, install/update marketplace, templates that bundle agents+skills+plugins+schedules, and skill sources by workspace/project/user. |
| Connectors | Connected apps such as Drive, Gmail, Slack, M365 | Connectors page, MCP tools/resources/prompts/skills | MCP and app tools | Huge channel/plugin catalog | Atlas has MCP and API connectors, but few first-party sign-in connectors. No broad connector directory with managed OAuth accounts. |
| Channels | Web/mobile/desktop apps; event and scheduled tasks | Channels plus Cloud sessions and Remote Control | Desktop, web, mobile cloud tasks | Discord, Slack, Telegram, WhatsApp, Signal, iMessage, Matrix, Teams, email, etc. | Atlas has Telegram and SMS only. No Slack, Discord, WhatsApp, Signal, iMessage, Matrix, Teams or IMAP trigger channel. |
| Agents and swarm | Agent mode plus Codex cloud tasks | Subagents, agent view, agent teams, dynamic workflows, cross-session messaging | Subagents, parallel tasks, worktrees, automations | Multi-agent routing, subagents, A2A, isolated sessions, nodes | Atlas has fixed Teams/Round table and workflows. Missing a true swarm runtime: dynamic spawn, DAG task graph, worker pool, concurrency/budget limits, shared blackboard, checkpoints, retries, stop-all and live run monitor. |
| Coding | Codex with computer use, PR review, image generation, memory | Claude Code CLI/IDE, worktrees, hooks, code review, PR steward, computer use | CLI/IDE/cloud, worktrees, PR review, SSH devboxes, in-app browser | Coding agents through chat channels | Atlas has a good on-device coding workspace. Missing native CLI/IDE bridge, real parallel worktrees on phone, automatic PR review/CI, cloud/remote runner, Android git CLI, security scanning. |
| Documents and artifacts | Docs, slides, sheets, PDFs, sites, charts, images | Artifacts: docs, decks, dashboards, sheets, slides, whiteboards, motion | Images, browser preview | Web control UI, widgets, canvas | Atlas has creation/export and PDF tools. Still weak on editing existing `.docx/.xlsx/.pptx` in place, full Unicode PDF, live collaborative artifacts and published Sites. |
| Automation | Scheduled tasks and app-event triggers | Cloud routines, hooks, PR steward | Automations, recurring work | Automations, cron, hooks, IMAP/calendar triggers | Atlas has tasks, hooks, webhooks, watchers. Missing one trigger catalog, event-driven tasks, dead-letter/retry UI, run history/replay and quiet-hour/cost limits. |
| Voice and media | Voice, images, video | Voice calls, artifacts/motion | Voice in desktop, image gen | Voice call channel, media, nodes | Atlas has voice input/TTS/calls and image gen. No video generation and no verified full-duplex realtime voice. |
| Admin and enterprise | Workspaces, roles, compliance, shared tasks | Team/Enterprise admin, analytics, approvals | Team environments, permissions | Multi-user auth, allowlists, node pairing | Atlas is single-user local-first. No SSO/SCIM, role-based access, team audit export or managed policy. |
| Interop | Apps SDK/connectors | MCP, skills from MCP servers, MCP events | MCP, AGENTS.md | A2A 1.0, plugin channels, gateway | Atlas is an MCP client. It is not yet an MCP server, A2A agent endpoint or plugin host that others can connect to. |

## What would make Atlas feel full and professional

The missing piece is not another screen. It is a **runtime and integration layer** that lets many agents, tools, channels and services work together without each feature being wired by hand.

### 1. Swarm and integration core

Build this first:

1. **Plugin manifest and SDK**: one installable package type for tools, skills, channels, connectors, workflows and UI panels. Manifest declares permissions, secrets, events, tools, settings and version. Signed packages and a local install/update/rollback flow. No silent script execution.
2. **Integration hub**: MCP, A2A, OpenAPI/API connectors, webhooks, channel plugins and email/IMAP all register in one place. Show health, last success, expiry, usage, scopes and per-action kill switches.
3. **Swarm orchestrator**: a planner creates a task graph; a worker pool runs agents in parallel with a set concurrency and per-run token/time/cost budget. Each worker has its own context, tool allowlist and model route. Shared blackboard and artifacts. Checkpoints, retries, human approval gates, stop-all and a live agent monitor. Persist the run so it resumes after restart.
4. **Event bus and triggers**: one catalog for schedule, inbound webhook, email, calendar, GitHub/GitLab, chat message and file change. Every trigger has allowlist, rate limit and audit record.
5. **Two-way interop**: expose selected Atlas tools/agents as an MCP server and A2A endpoint; import Claude/OpenClaw/Codex configs, skills and AGENTS.md/CLAUDE.md conventions.
6. **Always-on host**: optional Windows background host (and later a server/daemon mode) for channels, schedules and swarm workers. Phone stays local-first and connects as a node.
7. **Secrets and consent**: per-integration OAuth/PAT stored in the OS secure store, secret references instead of plaintext config, explicit consent per tool/action, full audit log.

### 2. Coding parity

- Native CLI/IDE bridge and terminal/workspace tabs on Windows and web; Android continues through workspace tools plus GitHub.
- Real git worktree creation and cleanup; run several coding agents in parallel on separate branches.
- PR/MR review with GitHub and GitLab: inline comments, checks summary, test evidence and approval before posting.
- CI trigger and remote runner; optional cloud/SSH devbox with the same approval and folder controls.
- Security scan pass and dependency/license checks before merge.
- Keep every generated change behind dry-run, diff preview, tests and rollback.

### 3. Connectors and channels

- First-party sign-in connectors for Google Drive/Docs/Gmail/Calendar, Microsoft 365, Slack, Notion, Linear, Jira, GitHub and GitLab.
- Channel plugins for Discord, Slack, WhatsApp, Signal, Telegram, Matrix, Teams and IMAP email, with mention-based activation, pairing/allowlist and per-channel agent routing.
- One inbox/session model so a task can start on phone, continue on Windows and report back in chat.
- Channel and connector templates that install in one step and show exactly what permissions they need.

### 4. Work deliverables and memory

- Live artifacts that can be edited line by line: docs, sheets with formulas, slides, dashboards, whiteboards and small sites. Publish a site or export a file from the same screen.
- In-place editing for `.docx`, `.xlsx` and `.pptx`; Unicode PDF text; fill/annotate forms; always save a copy and show a diff.
- Memory hub: user, project, agent and team scopes; view/edit/delete/export; provenance and expiry; semantic + keyword search across chats, files and projects.
- Template gallery that packages agent instructions, skills, plugins, schedules and starter files without sharing chats or credentials.

### 5. Collaboration and enterprise

- Shared project spaces with roles, comments, presence and change history for teams that want sync or a shared server.
- Admin controls: SSO/SCIM, policy bundles, managed connectors, audit export, data retention and offline-only mode.
- Keep local-first privacy as the default; cloud is optional, not required.

## Build order

| Stage | Goal | Why first |
| --- | --- | --- |
| 0. Evidence | Complete real phone, Windows and browser runs; record evidence; keep stable gate closed until then. | A full app that crashes on a device is not professional. |
| 1. Swarm + integration core | Plugin manifest, integration hub, event bus, swarm orchestrator, two-way MCP/A2A, optional background host. | Everything else plugs into this once instead of building bespoke wiring. |
| 2. Channels + first-party connectors | Slack/Discord/WhatsApp/Signal/Teams/email channels; Google/Microsoft/Slack/Notion/Jira/Linear/GitHub connectors. | This is the biggest visible gap against OpenClaw and ChatGPT/Claude connectors. |
| 3. Coding parity | CLI/IDE, worktrees, parallel agents, PR review, CI, remote runner, security scan. | Matches Codex and Claude Code where users judge the app most. |
| 4. Deliverables + memory | Live artifacts/sites, Office in-place edit, Unicode PDF, memory hub, template gallery. | Makes finished work and long-term context feel complete. |
| 5. Collaboration + enterprise | Shared spaces, roles, admin, SSO/SCIM, audit export. | Needed for teams, but only after the core is stable. |

## What not to copy

- Do not clone hosted-only services such as video generation or cloud devboxes from scratch. Add them through the plugin/connector layer or optional provider integrations.
- Do not copy every OpenClaw channel at once. Use one channel plugin contract and add channels as packages.
- Do not trade away Atlas's local-first privacy, offline tools and clear approvals for feature count.
- Do not call parity complete without real device evidence, performance numbers and security review.
