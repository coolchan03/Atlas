'use strict';
// Two sync endpoints in one process (loopback) speaking the Android protocol: pair, sync both ways, refusals.
//   node test/nearby-test.cjs
const assert = require('node:assert/strict');
const net = require('node:net');
const nearby = require('../lib/nearby.cjs');

const memory = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) }; };
// Crypto is the same primitive Android uses: iv(12) + ciphertext + tag(16), AES-256-GCM.
const key = Buffer.alloc(32, 7);
const packet = nearby.seal(key, 'héllo');
assert.equal(packet.length, 12 + Buffer.byteLength('héllo') + 16);
assert.equal(nearby.open(key, packet), 'héllo');
assert.throws(() => nearby.open(Buffer.alloc(32, 1), packet));
assert.equal(nearby.isPrivate('192.168.1.4'), true);
assert.equal(nearby.isPrivate('172.32.0.1'), false);
assert.equal(nearby.isPrivate('8.8.8.8'), false);
// Home Wi-Fi first; Hyper-V/WSL, VirtualBox host-only and no-DHCP adapters last; public addresses never.
assert.deepEqual(nearby.rankAddresses(['169.254.3.4', '172.24.80.1', '192.168.56.1', '8.8.8.8', '10.0.0.7', '192.168.1.20', '10.0.0.7']),
  ['192.168.1.20', '10.0.0.7', '172.24.80.1', '192.168.56.1', '169.254.3.4']);

(async () => {
  const log = [];
  let a, b;
  a = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, onMessage: (m) => { log.push(['A', m]); void a.respond(m.requestId, `A answers: ${m.payload}`); } });
  b = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, onMessage: (m) => { log.push(['B', m]); void b.respond(m.requestId, `B answers: ${m.payload}`); } });

  await a.setDeviceName("Sam's PC");
  await b.setDeviceName('Pixel 9');
  const invite = await a.invitation();
  assert.match(invite, /^atlas:\/\/sync\?id=[a-f0-9]{32}&ip=127\.0\.0\.1&port=\d+&key=[A-Za-z0-9_-]{43}&name=Sam's%20PC$/);

  // a stranger with the wrong key is refused and nothing is delivered
  const wrong = invite.replace(/key=.*/, `key=${Buffer.alloc(32, 9).toString('base64url')}`);
  await assert.rejects(b.pair(wrong, 'hi'));
  assert.equal(log.length, 0);

  // pairing with the right key
  const paired = await b.pair(invite, 'hello from B');
  assert.equal(paired.payload, 'A answers: hello from B');
  assert.equal(paired.peerId, a.ownId);
  assert.deepEqual(log[0][1].newPair, true);
  assert.equal(log[0][1].peerId, b.ownId);
  assert.deepEqual((await b.peers()).map((p) => p.id), [a.ownId]);
  assert.deepEqual((await a.peers()).map((p) => p.id), [b.ownId]);
  assert.equal((await b.peers())[0].name, "Sam's PC");
  assert.equal((await a.peers())[0].name, 'Pixel 9');

  // A chosen name survives later names sent by the other device, and the sent name stays available.
  await a.renamePeer(b.ownId, 'My phone');
  assert.equal((await a.peers())[0].alias, 'My phone');
  assert.equal((await a.peers())[0].name, 'Pixel 9');
  await b.setDeviceName('Pixel 9 Pro');
  await b.sync(a.ownId, 'name refresh');
  assert.equal((await a.peers())[0].alias, 'My phone', 'a chosen name is kept');
  assert.equal((await a.peers())[0].name, 'Pixel 9 Pro', 'the name the device sends is refreshed');
  await a.renamePeer(b.ownId, '');
  assert.equal((await a.peers())[0].alias, undefined, 'an empty rename falls back to the sent name');
  assert.equal((await a.peers())[0].name, 'Pixel 9 Pro');

  const multiAddressInvite = (await a.invitation()).replace('ip=127.0.0.1', 'ip=127.0.0.2&ip=127.0.0.1');
  const multiAddressJoiner = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, onMessage: () => {} });
  const multiAddressPairing = await multiAddressJoiner.pair(multiAddressInvite, 'multi address');
  assert.equal(multiAddressPairing.payload, 'A answers: multi address', 'pairing tries later IP fields after the first address fails');
  await multiAddressJoiner.stop();

  // the invitation survives sync stopping and starting again (the app stops it whenever it leaves the foreground, for example
  // while the person shares the invitation link from a phone to this PC)
  const g = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, log: () => {}, onMessage: (m) => { void g.respond(m.requestId, 'G answers'); } });
  const shared = await g.invitation();
  const gPort = Number(/port=(\d+)/.exec(shared)[1]);
  await g.stop();
  const h = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, log: () => {}, onMessage: () => {} });
  await assert.rejects(h.pair(shared, 'while stopped'), 'nobody answers while sync is stopped');
  const gAgain = await g.start();
  const viaNewPort = shared.replace(`port=${gPort}`, `port=${gAgain.port}`); // a fixed port in the app; the tests use a free one
  assert.equal((await h.pair(viaNewPort, 'after restart')).payload, 'G answers');
  await g.stop(); await h.stop();

  // the invitation works once
  const c = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, onMessage: () => {} });
  await assert.rejects(c.pair(invite, 'late'));

  // sync both ways with the stored secrets, a 3 MB payload included
  const big = 'x'.repeat(3 * 1024 * 1024);
  assert.equal((await b.sync(a.ownId, big)).payload.length, 'A answers: '.length + big.length);
  assert.equal((await a.sync(b.ownId, 'from A')).payload, 'B answers: from A');
  assert.equal(log.at(-1)[1].newPair, false);

  // a replayed frame is refused: record what a device sends through a proxy, then send the same bytes again
  const aPort = Number(/port=(\d+)/.exec(invite)[1]);
  const recorded = [];
  const proxy = net.createServer((client) => {
    const upstream = net.connect(aPort, '127.0.0.1');
    client.on('data', (d) => { recorded.push(d); upstream.write(d); });
    upstream.on('data', (d) => client.write(d));
    client.on('close', () => upstream.destroy()); upstream.on('close', () => client.destroy());
    client.on('error', () => {}); upstream.on('error', () => {});
  });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  const invite2 = (await a.invitation()).replace(/port=\d+/, `port=${proxy.address().port}`);
  const d = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, onMessage: () => {} });
  await d.pair(invite2, 'first');
  const before = log.length;
  const original = Buffer.concat(recorded);
  const replay = await new Promise((resolve) => {
    const sock = net.connect(aPort, '127.0.0.1', () => sock.write(original));
    let got = 0;
    sock.on('data', (x) => { got += x.length; });
    sock.on('close', () => resolve(got));
    sock.on('error', () => resolve(got));
  });
  assert.equal(replay, 0, 'a replayed request gets no answer');
  assert.equal(log.length, before, 'and is not delivered to the app');
  proxy.close(); await d.stop();

  // Unpairing on one side only: B forgets A, A still holds B's old record. B pairs again with A's new invitation; the stale
  // record must not refuse it, and both then sync with the new key.
  const refused = [];
  const e = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, log: (line) => refused.push(line), onMessage: (m) => { log.push(['E', m]); void e.respond(m.requestId, `E answers: ${m.payload}`); } });
  const f = nearby.create({ store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, log: () => {}, onMessage: (m) => { void f.respond(m.requestId, `F answers: ${m.payload}`); } });
  const usedInvite = await e.invitation();
  await f.pair(usedInvite, 'first pairing');
  await f.unpair(e.ownId);
  // Without an invitation showing on E, the stale key cannot be replaced: E refuses and F hears why it may have failed.
  const otherKey = usedInvite.replace(/key=.*/, `key=${Buffer.alloc(32, 5).toString('base64url')}`);
  await assert.rejects(f.pair(otherKey, 'no invitation'), /still lists this device as paired/);
  assert.equal(refused.length, 1, 'the refusal reason is logged');
  assert.doesNotMatch(refused[0], /no invitation/, 'and never the content');
  const again = await f.pair(await e.invitation(), 'pair again');
  assert.equal(again.payload, 'E answers: pair again');
  assert.equal(log.at(-1)[0], 'E');
  assert.equal(log.at(-1)[1].newPair, true, 'the person confirms the code again');
  assert.equal((await e.sync(f.ownId, 'after re-pairing')).payload, 'F answers: after re-pairing');
  assert.equal((await f.sync(e.ownId, 'and back')).payload, 'E answers: and back');
  await e.stop(); await f.stop();

  // A paired device gets a new local address after reconnecting to Wi-Fi. The saved address fails, fresh discovery finds
  // the device on the same listening port, saves the new address, and syncs without pairing again.
  const movedStore = new Map();
  const movedStoreApi = { get: (k) => movedStore.get(k) ?? null, set: (k, v) => void movedStore.set(k, v) };
  let movedPeer;
  const settled = nearby.create({
    store: memory(), port: 0, address: '127.0.0.1', allowLoopback: true, log: () => {},
    onMessage: (m) => { void settled.respond(m.requestId, `Settled answers: ${m.payload}`); },
  });
  movedPeer = nearby.create({
    store: movedStoreApi, port: 0, address: '127.0.0.1', allowLoopback: true, log: () => {}, onMessage: () => {},
  });
  await movedPeer.pair(await settled.invitation(), 'before the move');
  const storedKey = `nearby.peer.${settled.ownId}`;
  const savedRecord = JSON.parse(movedStore.get(storedKey));
  movedStore.set(storedKey, JSON.stringify({ ...savedRecord, host: '127.0.0.2' }));
  assert.equal((await movedPeer.sync(settled.ownId, 'after the move')).payload, 'Settled answers: after the move');
  assert.equal((await movedPeer.peers()).find((p) => p.id === settled.ownId).address, '127.0.0.1', 'the new address is saved');
  assert.equal(await movedPeer.rediscover(settled.ownId), true);
  await settled.stop(); await movedPeer.stop();

  await a.unpair(b.ownId);
  await a.unpair(multiAddressJoiner.ownId);
  assert.deepEqual((await a.peers()).map((x) => x.id), [d.ownId], 'only the unpaired device is gone');
  await assert.rejects(a.sync(b.ownId, 'gone'), /not been paired/);
  await a.stop(); await b.stop(); await c.stop();
  console.log('NEARBY TEST PASSED');
})().catch((e) => { console.error(e); console.log('NEARBY TEST FAILED'); process.exit(1); });
