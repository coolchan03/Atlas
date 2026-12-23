# Capability status matrix

This matrix states what Atlantis has in code and what is verified, without claiming parity with other products. Status meanings:

- **Implemented + automated tests**: code exists and local unit, integration or rendered Jest tests pass. It is still not a real-device or live-provider result.
- **Partial**: some path exists but a needed part or runtime check is missing.
- **Needs device/provider check**: code exists, but real hardware or a real account is needed to confirm it.
- **Unsupported / withheld**: not built or hidden; UI copy should say so.

| Domain | Status | What exists | What is missing or unverified |
| --- | --- | --- | --- |
| Chat, memory, projects | Implemented + automated tests | Messages, agents, projects, prompt layering, memory stores | Real long-chat, attachment, multimodal and low-RAM stress |
| Agent Mode | Partial | Mode toggle, platform tool sets, Coder-only coding policy enforced in list and gate, larger bounded tool budget | Automatic managed-run plan with consent/budget; 25-step real-model run; full capability preflight |
| Web search and research | Partial | Search, page read, deep research, research specialist, untrusted-text guard | Live citation/source alignment, hostile pages, paywalled and dynamic pages |
| Built-in browser (Android/Windows) | Partial | WebView tools, approvals, handoff, per-tab WebViews and tab strip, coordinate tap | Native screenshot capture and image locator; real device multi-tab and visual tests; login/payment/CAPTCHA handoff on device |
| Windows computer use | Needs device/provider check | Electron shell, screen tools, shell policy, trusted folders, IPC grants | Real Windows interactions, DPI/multi-monitor layouts, adversarial command and symlink tests |
| Android installed-app control | Unsupported | None | Opt-in accessibility layer, consent, scope and stop control; UI copy now states it is unavailable |
| Coding | Partial | Coder agent, coding tools, GitHub actions, test/review/PR helpers | Real multi-file repository task with worktrees, conflict handling, rollback and PR handoff on Windows |
| Teams | Partial | Parallel orchestration, durable artifacts, receipts, per-turn explicit remote model routing, local serialization | Real two-provider team run, cancellation of child calls, artifact conflict resolution on disk |
| Skills | Partial | SKILL.md import, readiness labels, validation, dependency graph | Real interpreter/script execution, missing-runtime surfacing, malicious package test |
| MCP and connectors | Needs device/provider check | Clients, OAuth helpers, health checks, tool routing, stdio host | Real provider login, refresh, revoke, read/write and cross-platform stdio tests |
| Voice and multimodal | Needs device/provider check | Voice and image modules, recording concepts | Real microphone/headset, low-memory and permission tests |
| Documents and files | Partial | Document flows, exports, Team artifact files, checkpoints | Multi-page PDF round trip, first-use bank PDF crash replay, file-format fidelity |
| OCR / receipts | Partial | Device OCR adapter and on-device vision fallback with low-confidence review | Runtime packaging on Android/Windows and real rotated/blurred receipt images |
| Automations and long runs | Automations are tested in Jest; device behavior is unverified | Tasks, goals, long runs, watchers, Work Center | Persistence and notification delivery across reboot/background on real devices |
| Channels (Telegram and others) | Partial | Channel connector layers and tool scope | Provider-real send/receive/approval, attachments, identity and revocation |
| Leads, jobs and business | Partial | Public lead search, qualification, job draft/submission confirmation, accounting flows | Authorized closed-group sources, real submission receipts, numeric accuracy with real statements |
| Desktop UX | Needs device/provider check | Sidebar, tabs, inspector, saved layouts, shortcuts | Real Windows keyboard, mouse, drag and screen-size checks |
| Settings UX | Partial | Category browser, generated search index (check green) | Device walkthrough and deep-link testing across categories |
| Agent art and branding | Partial | Real Shelly PNG states and gallery; one canonical Agents screen | Distinct portrait for each built-in agent; visual QA of every surface; distinct art is not implemented |
| Safety and reliability | Partial | Approval gate, kill switch, untrusted-text guards, ledger and idempotency helpers | External side-effect kill/restart test with real providers; encrypted storage retention audit |
| Performance | Partial | Trace store and dashboard | Real device latency, memory, battery and thermal measurements |
| Release | Partial | Preview build workflows, manifests, release gate | Full green Core Audit on each new commit; real device evidence files for stable; no stable release is claimed |

Reviewed against the v2 audit dated 23 December 2026. See `docs/AUDIT_IMPLEMENTATION_2026-12-23.md` for finding-level status and test names.
