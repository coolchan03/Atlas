# Agent Reach and token optimization (2026-12-26)

Stage 3, item S3-03, parts 1 and 2. This record says what changed in source and what was checked on this machine. No physical Windows PC was available; the Windows CLI bridge was checked with stubbed child processes only.

## Agent Reach

### Upstream and license

- Upstream: https://github.com/Panniantong/Agent-Reach
- License: MIT, Copyright (c) 2025 Agent Eyes. The upstream CLI needs Python 3.10+ and is installed with `uv tool install` or the release zip.
- Agent Reach is read-only here. Atlas calls only `channels`, `<channel> search <words>` and `read <url>`. It never calls `login`, `logout`, `add`, `setup`, `configure`, `post` or any other changing command.
- Logins and cookies stay on the PC in the CLI's own local storage. They are not copied into Atlas, sent to the renderer, logged, or sent to the model. Atlas reads only a channel's login state (`logged_in`) from `channels`.
- The in-app channels (web, github, youtube, v2ex, bilibili) run inside Atlas on every build and need no CLI.

### Honest availability and limits

- Upstream platforms can block automated access, change their pages, or limit requests at any time. Atlas does not promise that every platform works forever, and does not bypass blocks or logins.
- The person must keep their own account and follow each platform's terms. A channel can be ready on the PC and still fail with a block, rate limit or login expiry. Atlas shows those errors in plain words.
- On Windows, the card says sign-in channels are not checked yet until the person taps **Check Agent-Reach CLI status**. After the check it lists only the sign-in channels the CLI reports, with one of: `signed in`, `needs login`, `login state not reported`. Unknown names are ignored. It never says a channel is ready when its login state is unknown.
- If the CLI is not installed, the card shows the install and setup steps and does not list sign-in channels. If the CLI is installed but does not report channels, it says so and points to `agent-reach doctor`.
- On Android, web and other builds without the Windows helper, the card shows the same in-app channels, the Agent Reach Cloud MCP path for sign-in channels, and no status button.
- Agent Reach Cloud (https://agent-reach.ai/mcp/) is an optional hosted service with its own terms and pricing; it can be added as an MCP server. It is not enabled by default.

### Fixed-argv bridge and secret handling

- `desktop/lib/agentReach.cjs` runs the CLI with `spawn(bin, argv, { shell: false, windowsHide: true })`. It never uses a shell, string concatenation, `exec` or `eval`.
- The channel must be one of nine allow-listed names: reddit, xiaohongshu, xueqiu, boss, xiaoyuzhou, linkedin, twitter, facebook, instagram.
- Fixed argv shapes: `[channel, 'search', query]` and `['read', url]`. Search words are one literal argument; leading dashes are refused because the CLI's argument parser would read them as options. Control characters are refused in words and links. Links must be public `http`/`https`, with no user name or password; private, local, link-local and IPv6 private hosts are refused before any process starts.
- The child process receives only the variables it needs (PATH, home, Windows shell folders, temp, language). API keys, provider tokens and app secrets from Atlas are not passed on.
- CLI errors, hints, output and status text are redacted with `redactSecrets` in both the desktop bridge and the app layer. Bearer tokens, common key prefixes, token/password/secret/cookie fields, URL credential pairs and query tokens become `[redacted]`. Status raw text is capped and redacted; the app does not display raw status text.
- `desktop/lib/extras.cjs` keeps the trusted-window check for `agentReach:status` and `agentReach:run`. No new IPC channel was needed.

### Agent Reach files and tests

- Changed: `src/agentReach/agentReach.ts`, `src/components/AgentReachCard.tsx`, `desktop/lib/agentReach.cjs`, `desktop/test/agent-reach-test.cjs`, `__tests__/unit/agentReach/agentReach.test.ts`, `__tests__/integration/tools/agentReachCard.rendered.test.tsx`.
- New exports: `AgentReachChannelStatus`, `AgentReachChannelState`, `redactSecrets`, `channelStateLabel`, `normalizeChannelStates`, `formatAgentReachStatus`; desktop exports `parseChannels`, `redactSecrets` and returns `channelStates` with status.
- Desktop tests cover allow-list, fixed argv, leading dashes, control characters, credential links, shell-looking words as one literal argument, private hosts including IPv6, minimal environment, JSON and plain-text channel states, and redaction.
- Unit tests cover in-app channels, CLI channels, errors, status normalization, honest messages and redaction. Rendered tests cover phone guidance, Windows check, per-channel states, unknown names, not-installed and unavailable states, and helper failure.

## Token optimization

### Guards

`src/services/tokenReduction.ts` now exposes `protectedTextReasons(text)` and `isProtectedText(text)`. Text with any of these stays exactly as written:

- a fenced code block (` ``` ` or `~~~`);
- source code (import/export/function/class/def/const/let/var/return or code-like operators);
- legal or tax wording (`statute`, `tax`, `deduction`, `IRS`, `HMRC`, `liability`, `invoice`, `§`, and similar words);
- financial figures (currency symbols or codes with amounts, or money words such as price, amount, balance, total, fee, revenue, return, drawdown, Sharpe with numbers);
- citations (numbered markers like `[1]`, author-year citations, DOIs).

Further rules:

- System instructions, every person-typed (`user`) message and the newest turn are never changed. This includes a newest tool message.
- Older assistant and tool messages are cleaned only when they pass the guards and still save enough characters.
- Repeated-line folding skips any line with a digit, a link, code punctuation, or an identifier-only line. Numbers, identifiers and links are never folded into a count marker.
- TOON tables and compact JSON still keep every value: the benchmark decodes them back and compares with the original data.
- The full original tool result is still kept in the tool output stash when compression runs, and the model sees a note with the stash id.
- No network, model or storage call is used by compression.

### Benchmark

`benchmarkTokenReduction()` runs a fixed local corpus (`TOKEN_REDUCTION_FIXTURES`) and returns per-fixture format, saved characters, saved ratio, protected reasons, exact preservation pass/fail and expected-change pass/fail, plus totals.

- Safe fixtures: uniform JSON to TOON, nested JSON to compact JSON, repeated plain log lines, trailing whitespace cleanup.
- Protected fixtures: fenced code, source code, legal/tax text, financial figures, citations; each must stay word-for-word unchanged.
- No-op fixtures: short text and unique text with no savings.
- **This measures compression fidelity and character savings only. It is not a model answer-quality benchmark.** No real model run was possible on this machine, so answer quality after compression was not measured. Use the same fixtures with a local model on a device for a quality check.

### Token files and tests

- Changed: `src/services/tokenReduction.ts`, `__tests__/unit/services/tokenReduction.test.ts` (existing cases still pass).
- New: `__tests__/unit/services/tokenReductionGuards.test.ts`, `__tests__/unit/services/tokenReductionBenchmark.test.ts`.
- `src/services/contextWindow.ts` and `src/services/tools/toolResult.ts` did not need changes: they call the guarded functions. On-demand project-document retrieval was not redesigned in this pass; the existing context window cap and tool output stash remain the retrieval path.

## Checks run

- `node desktop/test/agent-reach-test.cjs` — exit 0.
- Targeted Jest (`NODE_OPTIONS=--max-old-space-size=2048 npx jest --runInBand`):
  - `__tests__/unit/services/tokenReduction.test.ts` — 11 passed.
  - `__tests__/unit/services/tokenReductionGuards.test.ts` — 7 passed.
  - `__tests__/unit/services/tokenReductionBenchmark.test.ts` — 5 passed.
  - `__tests__/unit/agentReach/agentReach.test.ts` — 18 passed.
  - `__tests__/integration/tools/agentReachCard.rendered.test.tsx` — 5 passed.
- `npx eslint` on the changed TS/TSX files — result recorded in the final report.

## Not verified here

- Real Agent-Reach CLI install, sign-in, search and read on Windows 11 were not run. Only stubbed child processes were used.
- Real platform responses, login expiry, blocks and rate limits were not tested.
- No real model was run to compare compressed and uncompressed answer quality. The benchmark covers fidelity only.
- UI was not viewed on a device, emulator or browser; only rendered tests ran.
