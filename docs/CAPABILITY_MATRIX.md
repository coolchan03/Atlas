# Capability status matrix

This matrix states what Atlantis has in code and what is verified, without claiming parity with other products. Status meanings:

- **Implemented + automated tests**: code exists and local unit, integration or rendered Jest tests pass. It is still not a real-device or live-provider result.
- **Partial**: some path exists but a needed part or runtime check is missing.
- **Needs device/provider check**: code exists, but real hardware or a real account is needed to confirm it.
- **Unsupported / withheld**: not built or hidden; UI copy and the Help runtime panel say so.

Final candidate update: 24 December 2026, code commit `7f95de3db76e3790a71196e27358ba180572b5d8`. Source audit L01-L35 is tracked in `docs/FINAL_CANDIDATE_AUDIT_2026-12-24.md`. Golden scenarios G01-G65 are all **Not run** as real user workflows; see `docs/FINAL_CANDIDATE_ACCEPTANCE_2026-12-24.md`.

| Domain | Status | What exists | What is missing or unverified |
| --- | --- | --- | --- |
| Chat, memory, projects | Implemented + automated tests | Messages, agents, projects, prompt layering, memory stores | Real long-chat, attachment, multimodal and low-RAM stress |
| Agent Mode | Partial | Mode toggle, deterministic preflight with blockers, automatic managed goal and plan for multi-step requests, budget, durable checkpoints, reconciliation for uncertain irreversible steps, Coder-only coding gate in tool list and runtime gate | Background/costly Start consent is not enforced; 25-step kill/resume at step 12 and real-model budget exhaustion not run |
| Web search and research | Partial | Search, page read, deep research, research specialist, untrusted-text guard, citation appendix | Live ten-claim citation check, hostile pages, paywalled and dynamic pages |
| Built-in browser (Android/Windows) | Partial | WebView tools, approvals, handoff, per-tab WebViews bound to tab id and epoch, one-shot coordinate tap, stale-shot rejection, one-time consent for risky actions with safe destination | Native screenshot capture and vision image locator are not built and fail closed; real device multi-tab, form, DPI and handoff tests not run |
| Windows computer use | Needs device/provider check | Electron shell, screen tools, shell policy, trusted folders, single-use IPC grants | Real Windows interactions, DPI/multi-monitor layouts, adversarial command, symlink and reparse tests |
| Android installed-app control | Unsupported | None; Agent Mode copy, preflight and Help runtime panel state it is unsupported | Opt-in accessibility layer, consent, scope and stop control; not planned in this pass |
| Coding | Partial | Coder agent, coding tools, GitHub actions, test/review/PR helpers, effective-Coder-only policy | Real multi-file repository task with worktrees, conflict handling, rollback and PR handoff on Windows |
| Teams | Partial | Parallel orchestration, durable artifacts, receipts, per-turn explicit remote model routing, local serialization | Real two-provider team run, cancellation of child calls, artifact conflict resolution on disk |
| Skills | Partial | SKILL.md import, readiness labels, validation, dependency graph, runtime panel state | Real interpreter/script execution in sandbox, missing-runtime check, malicious package test |
| MCP and connectors | Needs device/provider check | Clients, OAuth helpers, health checks, tool routing, stdio host; runtime panel shows setup, disconnected and approval states | Real provider login, refresh, revoke, read/write and Windows stdio tests |
| Voice and multimodal | Needs device/provider check | Voice and image modules, recording concepts | Real microphone/headset, low-memory and permission tests |
| Documents and files | Partial | Document flows, exports, Team artifact files, checkpoints | Multi-page PDF round trip, first-use bank PDF crash replay, file-format fidelity |
| OCR / receipts | Partial | Device OCR adapter and on-device vision fallback with low-confidence review; runtime panel shows Setup Needed until a reader is ready | Runtime packaging on Android/Windows and real rotated, dark or blurred receipt images |
| Automations and long runs | Automations tested in Jest; device behavior unverified | Tasks, goals, long runs, watchers, Work center, Work indicator on Home and Chat | Persistence and notification delivery across reboot/background on real devices |
| Channels (Telegram and others) | Partial | Channel connector layers and tool scope | Provider-real send/receive/approval, attachments, identity and revocation |
| Leads, jobs and business | Partial | Public lead search, qualification, job draft/submission confirmation states, accounting flows | Authorized closed-group sources, real submission receipts, numeric accuracy with real statements |
| Desktop UX | Needs device/provider check | Sidebar, tabs, inspector, saved layouts, shortcuts | Real Windows keyboard, mouse, drag and screen-size checks |
| Settings UX | Partial | One Models hub (Installed, Discover, Providers, Backup, Performance), task-based Settings and app search, generated index check green | Device walkthrough and deep-link testing across categories; hub not viewed in the app |
| Agent art and branding | Implemented + automated tests | Real Shelly PNG states in hero/card/tiny sizes, new offline picture, eighteen distinct built-in agent portraits, custom photo overrides, one canonical Agents screen | On-device pixel review of portrait cropping, dark mode and dense rows |
| Safety and reliability | Partial | Approval gate, kill switch, untrusted-text guards, ledger reconciliation, bounded HTML size/depth/element limits for `read_url` and import | Lockfile still has 21 npm advisories (9 production, 2 high) with bounded parser mitigation only; external side-effect kill/restart test with real providers; encrypted storage retention audit |
| Performance | Partial | Trace store and dashboard; no measured samples | Real device latency, memory, battery and thermal measurements |
| Release | Partial | Preview build workflows, manifests, release gate, same-tree previews | Real device evidence files for stable; no stable release is claimed |

Reviewed against the final candidate audit dated 23 December 2026. See `docs/AUDIT_IMPLEMENTATION_2026-12-23.md` for earlier finding-level status and `docs/FINAL_CANDIDATE_AUDIT_2026-12-24.md` for this pass.
