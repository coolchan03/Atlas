'use strict';
/** Agent Reach CLI bridge: request checks, JSON output parsing, missing CLI and stubbed runs. Run: node test/agent-reach-test.cjs */
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const reach = require('../lib/agentReach.cjs');

function fakeSpawn({ stdout = '', stderr = '', code = 0, errorCode = '' } = {}) {
  const calls = [];
  const spawnImpl = (bin, args, opts) => {
    calls.push({ bin, args, opts });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    process.nextTick(() => {
      if (errorCode) {
        const error = new Error('spawn failed');
        error.code = errorCode;
        child.emit('error', error);
        return;
      }
      if (stdout) child.stdout.emit('data', stdout);
      if (stderr) child.stderr.emit('data', stderr);
      child.emit('close', code);
    });
    return child;
  };
  return { spawnImpl, calls };
}

async function main() {
  // Request checks: channel allowlist, fixed read-only argv, no leading dash.
  assert.deepEqual(reach.parseRequest({ channel: 'reddit', query: '  best   laptops ' }).args, ['reddit', 'search', 'best laptops']);
  assert.equal(reach.parseRequest({ channel: 'web', query: 'x' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', query: '-rf' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', query: '' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', query: 'x'.repeat(501) }).ok, false);
  assert.deepEqual(reach.parseRequest({ channel: 'twitter', action: 'read', url: 'https://x.com/a' }).args, ['read', 'https://x.com/a']);
  assert.equal(reach.parseRequest({ channel: 'twitter', action: 'read', url: 'file:///etc/passwd' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'twitter', action: 'post', query: 'hi' }).ok, false);
  // Private and local links are refused before any process starts.
  assert.equal(reach.parseRequest({ channel: 'reddit', action: 'read', url: 'http://127.0.0.1/admin' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', action: 'read', url: 'http://192.168.1.5/secret' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', action: 'read', url: 'https://[::1]/' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', action: 'read', url: 'http://localhost:8080/' }).ok, false);
  assert.equal(reach.isPrivateHost('172.20.1.2'), true);
  assert.equal(reach.isPrivateHost('example.com'), false);

  // Output parsing: Agent Reach JSON, its error codes, plain text fallback and exit codes.
  const okJson = reach.parseOutput({ code: 0, stdout: JSON.stringify({ ok: true, items: [{ title: 'A', url: 'https://a.test' }] }) });
  assert.equal(okJson.ok, true);
  assert.equal(okJson.data.items[0].title, 'A');
  const needLogin = reach.parseOutput({ code: 0, stdout: JSON.stringify({ ok: false, error: { code: 'NEED_LOGIN', message: 'sign in', hint: 'Run agent-reach login reddit.' } }) });
  assert.equal(needLogin.code, 'NEED_LOGIN');
  assert.equal(needLogin.error, 'sign in');
  assert.equal(needLogin.hint, 'Run agent-reach login reddit.');
  assert.equal(reach.parseOutput({ code: 2, stderr: 'boom' }).ok, false);
  assert.deepEqual(reach.parseOutput({ code: 0, stdout: 'plain text' }), { ok: true, text: 'plain text' });
  assert.equal(reach.parseOutput({ code: 124, stdout: '' }).code, 'TIMEOUT');

  // Binary candidates: explicit override first, then the uv tool folder, then PATH.
  const candidates = reach.binaryCandidates({ ATLAS_AGENT_REACH_BIN: '/custom/agent-reach', HOME: '/home/me' }, 'linux');
  assert.deepEqual(candidates, ['/custom/agent-reach', '/home/me/.local/bin/agent-reach', 'agent-reach']);

  // Missing CLI gives CLI_NOT_INSTALLED (not upstream NEED_SETUP for a missing channel), never a throw.
  const missing = fakeSpawn({ errorCode: 'ENOENT' });
  const noCli = await reach.run({ channel: 'reddit', query: 'news' }, { spawnImpl: missing.spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(noCli.ok, false);
  assert.equal(noCli.code, 'CLI_NOT_INSTALLED');
  assert.match(noCli.error, /uv tool install/);
  assert.match(noCli.error, /agent-reach add <channel>/);
  assert.ok(missing.calls.every((call) => call.opts.shell === false && call.opts.windowsHide === true));

  // A working CLI result comes back as parsed data, with argv built by the bridge.
  const good = fakeSpawn({ stdout: JSON.stringify({ ok: true, items: [{ title: 'Post', url: 'https://reddit.test/1' }] }) });
  const found = await reach.run({ channel: 'reddit', query: 'news' }, { spawnImpl: good.spawnImpl, env: { HOME: '/none', PATH: '/usr/bin', OPENAI_API_KEY: 'secret-key', GITHUB_TOKEN: 'secret-token' }, platform: 'linux' });
  assert.equal(found.ok, true);
  assert.equal(found.channel, 'reddit');
  assert.equal(found.data.items[0].title, 'Post');
  assert.deepEqual(good.calls[0].args, ['reddit', 'search', 'news']);
  // The CLI gets only the variables it needs; provider keys in the app environment are not passed on.
  assert.equal(good.calls[0].opts.env.PATH, '/usr/bin');
  assert.equal(good.calls[0].opts.env.HOME, '/none');
  assert.equal('OPENAI_API_KEY' in good.calls[0].opts.env, false);
  assert.equal('GITHUB_TOKEN' in good.calls[0].opts.env, false);

  // Read action calls the CLI read command with the checked link.
  const read = fakeSpawn({ stdout: JSON.stringify({ ok: true, content: 'page words' }) });
  const page = await reach.run({ channel: 'reddit', action: 'read', url: 'https://reddit.test/1' }, { spawnImpl: read.spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(page.ok, true);
  assert.deepEqual(read.calls[0].args, ['read', 'https://reddit.test/1']);

  // A refused input never starts a process.
  const never = fakeSpawn({ stdout: '{}' });
  const bad = await reach.run({ channel: 'shell', query: 'x' }, { spawnImpl: never.spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(bad.code, 'BAD_INPUT');
  assert.equal(never.calls.length, 0);

  // Status reports an installed CLI and only the sign-in channel names it lists.
  const listed = fakeSpawn({ stdout: 'reddit: ready\nlinkedin: login needed\n' });
  const ready = await reach.status({ spawnImpl: listed.spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(ready.available, true);
  assert.deepEqual(ready.channels, ['reddit', 'linkedin']);
  const absent = await reach.status({ spawnImpl: fakeSpawn({ errorCode: 'ENOENT' }).spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(absent.installed, false);

  // Control characters, credentials in links and option-looking words are refused or kept as one argv item.
  assert.equal(reach.parseRequest({ channel: 'reddit', query: 'news\u0000rm' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', query: 'news\nrm -rf /' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', action: 'read', url: 'https://reddit.test/a\u0007b' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', action: 'read', url: 'https://user:pass@reddit.test/1' }).ok, false);
  assert.equal(reach.parseRequest({ channel: 'reddit', query: '--timeout' }).ok, false);
  // Shell-looking words are one literal argument; no shell is ever started.
  const literal = fakeSpawn({ stdout: JSON.stringify({ ok: true, items: [] }) });
  await reach.run({ channel: 'reddit', query: 'cats; rm -rf / && echo $(whoami)' }, { spawnImpl: literal.spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.deepEqual(literal.calls[0].args, ['reddit', 'search', 'cats; rm -rf / && echo $(whoami)']);
  assert.equal(literal.calls[0].opts.shell, false);
  // Public domain names that start with fc or fd are not mistaken for private IPv6 ranges.
  assert.equal(reach.isPrivateHost('fdic.gov'), false);
  assert.equal(reach.isPrivateHost('fcbarcelona.com'), false);
  assert.equal(reach.isPrivateHost('fd00::1'), true);
  assert.equal(reach.isPrivateHost('fe80::1'), true);

  // Credentials in CLI errors, hints, output and status text are redacted before they leave the bridge.
  const secretError = reach.parseOutput({ code: 0, stdout: JSON.stringify({ ok: false, error: { code: 'NEED_LOGIN', message: 'token=abc123secret failed for Bearer xyz987', hint: 'Cookie: sessionid=topsecret' } }) });
  assert.equal(secretError.ok, false);
  assert.doesNotMatch(secretError.error, /abc123secret|xyz987/);
  assert.match(secretError.error, /\[redacted\]/);
  assert.doesNotMatch(secretError.hint, /topsecret/);
  assert.doesNotMatch(reach.redactSecrets('ghp_1234567890abcdef sk-abcdefghijklmnop https://x.test/?token=leakme password=hunter2'), /1234567890abcdef|sk-abcdef|leakme|hunter2/);

  // Official `channels` JSON reports each channel's login state; other names and text are ignored.
  const official = fakeSpawn({ stdout: JSON.stringify({ ok: true, channels: [
    { name: 'reddit', login: { via: 'session', logged_in: true } },
    { name: 'linkedin', login: { via: 'browser', logged_in: null } },
    { name: 'xueqiu', login: { via: 'session', logged_in: false } },
    { name: 'myspace', login: { logged_in: true } },
  ] }) });
  const fromJson = await reach.status({ spawnImpl: official.spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(fromJson.available, true);
  assert.equal(fromJson.installed, true);
  assert.deepEqual(fromJson.channels, ['reddit', 'linkedin', 'xueqiu']);
  assert.deepEqual(fromJson.channelStates, [
    { id: 'reddit', state: 'signed-in' },
    { id: 'linkedin', state: 'unknown' },
    { id: 'xueqiu', state: 'needs-login' },
  ]);
  assert.equal(JSON.parse(fromJson.raw).channels.length, 4);

  // Plain text listing gets honest states; a word like "boss" inside another word does not count as the channel.
  const plainStates = reach.parseChannels({ code: 0, stdout: 'reddit: ready\nlinkedin: login needed\nembossed text is not a channel\n' });
  assert.deepEqual(plainStates.channels, ['reddit', 'linkedin']);
  assert.deepEqual(plainStates.channelStates, [
    { id: 'reddit', state: 'signed-in' },
    { id: 'linkedin', state: 'needs-login' },
  ]);
  // A crashing or failing status command still reports installed, but not available, and says so honestly.
  const broken = await reach.status({ spawnImpl: fakeSpawn({ code: 2, stderr: 'trace token=leaktoken' }).spawnImpl, env: { HOME: '/none' }, platform: 'linux' });
  assert.equal(broken.installed, true);
  assert.equal(broken.available, false);
  assert.match(broken.message, /did not list channel status/);
  assert.doesNotMatch(broken.raw, /leaktoken/);

  console.log('agent-reach-test: ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
