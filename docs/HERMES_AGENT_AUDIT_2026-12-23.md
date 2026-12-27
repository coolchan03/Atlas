# Hermes agent code audit and gap closure (2026-12-23)

Scope: Hermes Agent parity modules already added to Atlantis (hooks, memory providers, provider fallback and key pools, checkpoints, SSH and sandbox backends, skills improvement, local API/ACP, channels, X search), plus the two open gaps: missing settings screens and missing SSH features.

## Gaps closed

- **Settings screens added.** Hooks (`src/settings/HooksScreen.tsx`), memory provider (`src/settings/MemoryProviderScreen.tsx`), backup servers and key pools (`src/settings/BackupServersScreen.tsx`), code sandbox backend (`src/settings/SandboxBackendScreen.tsx`), SSH hosts (`src/settings/SshHostsScreen.tsx`) and Local API (`src/settings/LocalApiScreen.tsx`). Each is registered in `src/extraScreens.ts`, listed in `src/settings/settingsCategories.ts`, the Tools library and home search (`src/search/searchIndex.ts`). Non-Windows builds show a clear "needs Windows" message on the pages that need the desktop host.
- **SSH password login and SFTP.** Hosts can log in with a key file or a password kept only in the OS keychain (`src/remote/sshSecrets.ts`); the password is passed to OpenSSH through one allowlisted environment variable (`ATLAS_SSH_PASSWORD`, desktop `main.cjs`, `preload.cjs`, `shell.cjs`) and never appears in the host store, command text, dialog or chat. New `ssh_transfer` tool does SFTP upload, download, list and mkdir with `sftp.exe`, validated remote paths, allowed-folder checks for local paths and a 100 MB guard (`src/remote/sftp.ts`, `src/remote/sshTool.ts`). Other builds get the clear message `SSH needs the Windows desktop app with the built-in OpenSSH client (ssh.exe and sftp.exe)`. Local API token copy in `desktop/scripts/acp-agent.cjs` now points to Settings > Advanced > Local API.
- **Sandbox SSH hosts** use the same run path (`runSshRemote`) so password hosts work for run_code too.

## Bugs found and fixed in the audit

- Local API bridge and `improve_skill` failed without a local llama model; new `askActiveModel` helper uses a loaded on-device model, LiteRT, or the remote model with key pools and backup servers (`src/services/activeModel.ts`).
- `askRemote` bypassed key rotation and backup servers; it now uses the shared fallback walk. Backup targets with no model id no longer borrow the primary server's model id; they use their own model or fail with a clear message. `generateToolsOnce` now settles once on callbacks, promise end, throw or timeout instead of hanging.
- X search key saves could race and errors were hidden; keychain writes are serialized (latest wins), errors are shown in `WebSearchSettings` with a retry.
- Pre-hooks that timed out or errored did not block the tool; now any non-ok pre-hook blocks, late replies after a timeout are ignored, `cwd` reaches the runner and a tool matcher never matches session events. Hooks now also run in `stepChat` steps.
- Session hooks no longer run for private/helper chats, teams, roles, or channel and Telegram history chats (`createConversation(..., silent=true)` marks `internal`).
- Checkpoint restore now requires a safety copy before overwriting an existing file; if none can be saved it stops and changes nothing. Creating an Office document over an existing file now saves a checkpoint first.
- `improve_skill` keeps extra frontmatter keys such as `metadata`. `rememberInExternal` reports external save failures to the model.
- Docker sandbox no longer shows the SSH needs-Windows message; Docker and SSH use the shell policy's allowed folders.

## Checks run

- `npx tsc --noEmit`: passed.
- `npx eslint` on changed and new `.ts`/`.tsx` files: 0 errors (6 existing warnings in `officeCreate.ts`, `sftp.ts`).
- Jest: 16 suites / 119 tests (new rendered settings screens, search, settings categories, tools library reachability, a11y, no raw colours, backup coverage, remote, hooks, Hermes wiring); 29 suites / 371 tests (models, fallback, x search, skills, memory, step chat, checkpoints, sandbox, chat store, documents); 2 suites / 7 tests after the history-chat fix. All passed.
- Desktop Node tests: `shell-test.cjs`, `host-grants-test.cjs`, `shell-isolation-test.cjs`, `api-server-test.cjs`, `acp-agent-test.cjs` passed.

## Not verified and limits

- No screen was viewed in a running app, and no Windows/Electron/Android device test was run.
- SSH password askpass (`ssh.exe`/`sftp.exe` with `ATLAS_SSH_PASSWORD`), SFTP batch exit codes and forward-slash Windows/UNC paths were checked by unit and integration tests with a fake runner only.
- On Windows, each hook command still opens the desktop native approval dialog. If it is not approved in time the hook times out and blocks the guarded tool, but the shell request may still be waiting for approval.
- Full `npm test`, full lint, production builds and real remote providers/servers were not run.
