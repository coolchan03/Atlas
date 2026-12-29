'use strict';
// Offline device sync for the Windows app: the same encrypted local-network protocol the Android app speaks
// (android/.../atlasdevice/AtlasNearbySyncModule.kt + SyncCrypto.kt), so a PC and a phone on the same Wi-Fi sync with each
// other. Wire format, kept identical on purpose:
//   frame   = 4-byte big-endian length + UTF-8 JSON  { version: 1, source, port, issued (ms), nonce, payload }
//   payload = base64url (no padding) of  iv(12) + AES-256-GCM(secret, plain) + tag(16)
//   secret  = 32 random bytes from the pairing invitation  atlas://sync?id=<device>&ip=<ip>&port=<port>&key=<base64url secret>
// Not a cloud service: peers must be on a private network address, and without the pairing secret nothing is read or sent.
const net = require('node:net');
const os = require('node:os');
const crypto = require('node:crypto');

const PORT = 47839; // stable, so paired devices reconnect after a restart without a new QR code
const MAX_PACKET = 48 * 1024 * 1024;
const IO_TIMEOUT = 120000;
const ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const PROBE_BODY = 'atlas-nearby-probe-v1';
const PROBE_REPLY = 'atlas-nearby-probe-reply-v1';
const cleanName = (value) => String(value == null ? '' : value)
  .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const unb64 = (text) => Buffer.from(text, 'base64url');

function seal(secret, plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secret, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]);
}
function open(secret, packet) {
  if (packet.length < 12 + 1 + 16) throw new Error('Invalid encrypted peer packet');
  const decipher = crypto.createDecipheriv('aes-256-gcm', secret, packet.subarray(0, 12));
  decipher.setAuthTag(packet.subarray(packet.length - 16));
  return Buffer.concat([decipher.update(packet.subarray(12, packet.length - 16)), decipher.final()]).toString('utf8');
}
const isPrivate = (ip) => {
  const p = String(ip).split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254);
};
// A Windows PC often has adapters the phone cannot reach: Hyper-V/WSL switches (172.16-31.x), VirtualBox host-only
// (192.168.56.x) and adapters without DHCP (169.254.x). Home Wi-Fi addresses go first and those last, so the invitation's
// first address is the likely one and the phone tries the others after it.
const addressRank = (ip) => {
  const p = ip.split('.').map(Number);
  if (p[0] === 169) return 3;
  if (p[0] === 172 || (p[0] === 192 && p[1] === 168 && p[2] === 56)) return 2;
  return p[0] === 192 ? 0 : 1;
};
const rankAddresses = (list) => [...new Set(list)].filter(isPrivate)
  .map((ip, i) => ({ ip, i })).sort((a, b) => addressRank(a.ip) - addressRank(b.ip) || a.i - b.i).map((x) => x.ip);
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return rankAddresses(out);
}

/** Reads one length-prefixed JSON frame. */
function readFrame(socket) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    let need = -1;
    const done = (fn, v) => { socket.off('data', onData); socket.off('error', onErr); socket.off('close', onClose); fn(v); };
    const onErr = (e) => done(reject, e);
    const onClose = () => done(reject, new Error('The other device closed the connection'));
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (need < 0 && buf.length >= 4) {
        need = buf.readInt32BE(0);
        if (need < 1 || need > MAX_PACKET) return done(reject, new Error('Invalid sync transfer size'));
      }
      if (need >= 0 && buf.length >= 4 + need) {
        try { done(resolve, JSON.parse(buf.subarray(4, 4 + need).toString('utf8'))); } catch (e) { done(reject, e); }
      }
    };
    socket.on('data', onData); socket.on('error', onErr); socket.on('close', onClose);
  });
}
function writeFrame(socket, data) {
  if (data.length < 1 || data.length > MAX_PACKET) throw new Error('Sync transfer exceeds the 48 MB safety limit');
  const head = Buffer.alloc(4);
  head.writeInt32BE(data.length);
  return new Promise((resolve, reject) => socket.write(Buffer.concat([head, data]), (e) => (e ? reject(e) : resolve())));
}

/**
 * One device's sync endpoint. `store` keeps what must survive a restart ({ get(key), set(key, value) } of strings), `onMessage`
 * receives each request that arrives (the app answers it through respond()). Options for tests: port, address, allowLoopback, log.
 */
function create({ store, onMessage, port = PORT, address, allowLoopback = false, log = (line) => console.warn(line) }) {
  const observed = new Map();
  const awaiting = new Map();
  let server = null;
  let pairingSecret = null;
  let pairingUntil = 0;

  const ownId = (() => {
    let id = store.get('nearby.deviceId');
    if (!id) { id = crypto.randomUUID().replace(/-/g, ''); store.set('nearby.deviceId', id); }
    return id;
  })();
  let ownName = cleanName(store.get('nearby.deviceName')) || 'Windows PC';
  const peerIds = () => { try { return JSON.parse(store.get('nearby.peers') || '[]'); } catch { return []; } };
  const saveIds = (ids) => store.set('nearby.peers', JSON.stringify([...new Set(ids)]));
  const peerRecord = (id) => {
    if (!ID_RE.test(id)) throw new Error('Invalid peer ID');
    const raw = store.get(`nearby.peer.${id}`);
    if (!raw) throw new Error('Device has not been paired');
    return JSON.parse(raw);
  };
  const peerStore = (id, host, p, secret, sentName) => {
    let old = null;
    try { old = peerRecord(id); } catch { old = null; }
    const name = cleanName(sentName) || cleanName(old && old.name);
    const alias = cleanName(old && old.alias);
    store.set(`nearby.peer.${id}`, JSON.stringify({
      id, host, port: p, secret: b64(secret),
      ...(name ? { name } : {}), ...(alias ? { alias } : {}),
    }));
    saveIds([...peerIds(), id]);
  };
  const localOk = (host) => isPrivate(host) || (allowLoopback && (host === '127.0.0.1' || host === 'localhost'));

  const envelope = (data, secret) => Buffer.from(JSON.stringify({
    version: 1, source: ownId, name: ownName, port: server ? server.address().port : 0, issued: Date.now(), nonce: crypto.randomUUID(), payload: b64(seal(secret, data)),
  }), 'utf8');
  function check(frame) {
    if (frame.version !== 1) throw new Error('Unsupported sync protocol');
    const issued = Number(frame.issued);
    if (!Number.isFinite(issued) || Math.abs(Date.now() - issued) >= 5 * 60 * 1000) throw new Error('Sync message has expired; check device clocks');
    if (typeof frame.nonce !== 'string' || frame.nonce.length < 10 || frame.nonce.length > 100) throw new Error('Invalid sync message ID');
    if (typeof frame.source !== 'string' || !ID_RE.test(frame.source)) throw new Error('Invalid sender');
    const key = `${frame.source}:${frame.nonce}`;
    if (observed.has(key)) throw new Error('Repeated sync request refused');
    observed.set(key, issued);
    if (observed.size > 2048) for (const [k, v] of observed) if (v < Date.now() - 300000) observed.delete(k);
  }

  async function handle(socket) {
    socket.setTimeout(IO_TIMEOUT, () => socket.destroy());
    try {
      const frame = await readFrame(socket);
      check(frame);
      const source = frame.source;
      let old = null;
      try { old = peerRecord(source); } catch { old = null; }
      let inviting = !old;
      let secret;
      if (inviting) {
        if (Date.now() >= pairingUntil) throw new Error('Pairing invitation expired');
        if (!pairingSecret) throw new Error('Pairing is not enabled');
        secret = pairingSecret;
      } else secret = unb64(old.secret);
      let body;
      try { body = open(secret, unb64(frame.payload)); } catch (error) {
        // The other device unpaired this one on its side only and now pairs again with this device's invitation: the stale
        // record must not refuse it. Only the current invitation's key is tried, and the person still confirms the code.
        if (inviting || !pairingSecret || Date.now() >= pairingUntil) throw error;
        inviting = true;
        secret = pairingSecret;
        body = open(secret, unb64(frame.payload));
      }
      const peerPort = Number(frame.port);
      const host = String(socket.remoteAddress || '').replace(/^::ffff:/, '');
      const peerName = cleanName(frame.name);
      // A short authenticated probe lets a paired device find this one after its address changes. It never reaches the app.
      if (body === PROBE_BODY) {
        if (inviting) throw new Error('Pairing requires confirmation');
        await writeFrame(socket, envelope(PROBE_REPLY, secret));
        if (peerPort >= 1 && peerPort <= 65535) peerStore(source, host, peerPort, secret, peerName);
        return;
      }
      const requestId = crypto.randomUUID();
      const answer = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { awaiting.delete(requestId); reject(new Error('Atlas did not respond to sync')); }, 105000);
        awaiting.set(requestId, (text) => { clearTimeout(timer); awaiting.delete(requestId); resolve(text); });
      });
      onMessage({ requestId, peerId: source, payload: body, newPair: inviting, ...(peerName ? { peerName } : {}) });
      const response = await answer;
      if (inviting) {
        if (!(peerPort >= 1 && peerPort <= 65535)) throw new Error('Invalid peer listening port');
        peerStore(source, host, peerPort, secret, peerName);
        pairingSecret = null;
      } else if (peerPort >= 1 && peerPort <= 65535) peerStore(source, host, peerPort, secret, peerName);
      await writeFrame(socket, envelope(response, secret));
    } catch (error) {
      // A refused or broken request just closes; nothing about it is sent back. The reason (never the content) is logged, so a
      // device run can tell a clock difference or a stale pairing from a network problem.
      log(`[nearby] request refused: ${String((error && error.message) || error)}`);
    } finally { socket.end(); }
  }

  function ensureServer() {
    if (server && server.listening) return Promise.resolve(server.address().port);
    return new Promise((resolve, reject) => {
      const s = net.createServer((socket) => void handle(socket));
      s.once('error', reject);
      s.listen(port, '0.0.0.0', () => { server = s; s.off('error', reject); resolve(s.address().port); });
    });
  }
  async function connect(host, p, timeoutMs) {
    const socket = net.connect({ host, port: p });
    try {
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => { socket.destroy(); reject(new Error('Could not reach the other device. Check that Atlantis is open on it and both are on the same network.')); }, timeoutMs);
        socket.once('connect', () => { clearTimeout(t); resolve(); });
        socket.once('error', (e) => { clearTimeout(t); reject(e); });
      });
      return socket;
    } catch (error) { socket.destroy(); throw error; }
  }
  async function exchange(host, p, secret, body, expected) {
    if (!localOk(host) || !(p >= 1 && p <= 65535)) throw new Error('Peer must be on a local network');
    const socket = await connect(host, p, 8000);
    socket.setTimeout(IO_TIMEOUT, () => socket.destroy(new Error('The other device did not answer')));
    try {
      await writeFrame(socket, envelope(body, secret));
      const response = await readFrame(socket).catch((error) => {
        if (!/closed the connection/.test(error.message)) throw error;
        // The other device refuses without saying why (see handle): name the usual causes the person can fix.
        throw new Error('The other device closed the connection without answering. Check that Atlantis is open there, that it still lists this device as paired, and that both clocks are set automatically.');
      });
      check(response);
      if (response.source !== expected) throw new Error('Wrong sync device replied');
      return { text: open(secret, unb64(response.payload)), name: cleanName(response.name) };
    } finally { socket.destroy(); }
  }
  /** A tiny authenticated round trip: true only when the paired device at host answers with the shared secret. */
  async function probe(host, p, secret, expected) {
    if (!localOk(host) || !(p >= 1 && p <= 65535)) return false;
    let socket;
    try {
      socket = await connect(host, p, 350);
      socket.setTimeout(500, () => socket.destroy(new Error('Probe timed out')));
      await writeFrame(socket, envelope(PROBE_BODY, secret));
      const response = await readFrame(socket);
      check(response);
      return response.source === expected && open(secret, unb64(response.payload)) === PROBE_REPLY;
    } catch { return false; } finally { if (socket) socket.destroy(); }
  }
  /** Local addresses to try when a saved peer address stops answering: /24s of this PC plus loopback in tests. */
  function candidateHosts(staleHost) {
    const out = [];
    const add = (ip) => { if (typeof ip === 'string' && ip && !out.includes(ip)) out.push(ip); };
    const addSubnet = (ip) => {
      const m = /^(\d+)\.(\d+)\.(\d+)\./.exec(String(ip));
      if (!m) return;
      const base = `${m[1]}.${m[2]}.${m[3]}`;
      for (let n = 1; n <= 254; n += 1) add(`${base}.${n}`);
    };
    if (allowLoopback) { add('127.0.0.1'); add('127.0.0.2'); add('127.0.0.3'); add('127.0.0.4'); }
    if (address) addSubnet(address);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) addSubnet(a.address);
    }
    addSubnet(staleHost);
    return out.filter((ip) => ip !== staleHost);
  }
  async function findPeer(peer, secret) {
    const candidates = candidateHosts(peer.host);
    for (let i = 0; i < candidates.length; i += 32) {
      const batch = candidates.slice(i, i + 32);
      const hits = await Promise.all(batch.map(async (ip) => (await probe(ip, peer.port, secret, peer.id) ? ip : '')));
      const found = hits.find(Boolean);
      if (found) return found;
    }
    return '';
  }
  async function rediscover(peerId) {
    const peer = peerRecord(peerId);
    const secret = unb64(peer.secret);
    const host = await findPeer(peer, secret);
    if (!host) return false;
    peerStore(peerId, host, peer.port, secret, peer.name);
    return true;
  }

  return {
    ownId,
    async start() {
      const p = await ensureServer();
      return { deviceId: ownId, name: ownName, port: p, address: address || lanAddresses()[0] || '' };
    },
    async stop() {
      await new Promise((resolve) => (server ? server.close(() => resolve()) : resolve()));
      // The invitation outlives a stop: the app stops sync whenever it leaves the foreground, which is exactly when the person
      // shares the invitation link to the other device. It still expires ten minutes after it was made.
      server = null;
      return true;
    },
    async invitation() {
      const p = await ensureServer();
      // Up to three addresses, as the Android app sends: the joining device tries each in turn (pair() below and Android's pair).
      const ips = address ? [address] : lanAddresses().slice(0, 3);
      if (!ips.length) throw new Error('Connect the devices to the same local Wi-Fi or hotspot');
      const key = crypto.randomBytes(32);
      pairingSecret = key;
      pairingUntil = Date.now() + 10 * 60 * 1000;
      return `atlas://sync?id=${ownId}&ip=${ips.join('&ip=')}&port=${p}&key=${b64(key)}&name=${encodeURIComponent(ownName)}`;
    },
    async pair(uriText, payload) {
      const uri = new URL(uriText);
      if (uri.protocol !== 'atlas:' || uri.hostname !== 'sync') throw new Error('Not an Atlas pairing invitation');
      const id = uri.searchParams.get('id');
      if (!id) throw new Error('Missing paired device');
      const p = Number(uri.searchParams.get('port')) || 0;
      const secret = unb64(uri.searchParams.get('key') || '');
      const addresses = uri.searchParams.getAll('ip').filter(Boolean);
      const invitedName = cleanName(uri.searchParams.get('name'));
      if (id === ownId || !ID_RE.test(id)) throw new Error('Invalid peer ID');
      if (secret.length !== 32) throw new Error('Invalid pairing key');
      if (!addresses.length) throw new Error('Pairing invitation has no local network address');
      await ensureServer(); // the other device connects back to this one to sync later
      let result;
      let ip = '';
      let lastError;
      for (const address of addresses) {
        try { result = await exchange(address, p, secret, payload, id); ip = address; break; }
        catch (error) { lastError = error; }
      }
      if (result === undefined) throw (lastError || new Error('Could not reach the other device'));
      peerStore(id, ip, p, secret, invitedName || result.name);
      return { peerId: id, payload: result.text, transport: 'wifi' };
    },
    async sync(peerId, payload) {
      const peer = peerRecord(peerId);
      const secret = unb64(peer.secret);
      let host = peer.host;
      let result;
      try {
        result = await exchange(host, peer.port, secret, payload, peerId);
      } catch (firstError) {
        // The paired device may have a new local address after reconnecting to Wi-Fi. Find it, save it, and retry once.
        const found = await findPeer(peer, secret);
        if (!found) throw firstError;
        host = found;
        result = await exchange(host, peer.port, secret, payload, peerId);
      }
      peerStore(peerId, host, peer.port, secret, result.name || peer.name);
      return { peerId, payload: result.text, transport: 'wifi' };
    },
    async rediscover(peerId) { return rediscover(peerId); },
    async setDeviceName(name) {
      const next = cleanName(name);
      if (!next) throw new Error('Enter a name for this device.');
      ownName = next;
      store.set('nearby.deviceName', next);
      return true;
    },
    async renamePeer(id, alias) {
      const peer = peerRecord(id);
      const cleanAlias = cleanName(alias);
      if (cleanAlias) peer.alias = cleanAlias; else delete peer.alias;
      store.set(`nearby.peer.${id}`, JSON.stringify(peer));
      return true;
    },
    async respond(requestId, payload) {
      const answer = awaiting.get(requestId);
      if (!answer) throw new Error('Sync request expired');
      answer(payload);
      return true;
    },
    async peers() {
      const out = [];
      for (const id of peerIds()) {
        try {
          const r = peerRecord(id);
          out.push({ id: r.id, address: r.host, ...(r.name ? { name: r.name } : {}), ...(r.alias ? { alias: r.alias } : {}) });
        } catch { /* revoked */ }
      }
      return out;
    },
    async unpair(id) {
      store.set(`nearby.peer.${id}`, '');
      saveIds(peerIds().filter((x) => x !== id));
      return true;
    },
  };
}

module.exports = { create, seal, open, isPrivate, lanAddresses, rankAddresses, PORT };
