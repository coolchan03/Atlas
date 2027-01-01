/* eslint-disable max-lines -- the sync service keeps its snapshot, merge/apply, pairing and peer recovery flow in one place so event ordering stays clear. */
import { logIgnored } from '../../utils/logIgnored';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { useProjectStore } from '../../stores/projectStore';
import { useChatStore } from '../../stores/chatStore';
import { useAgentStore } from '../../stores/agentStore';
import { useAuthStore } from '../../stores/authStore';
import { collectProjectFiles, restoreProjectFiles } from '../../atlasTools/projectBackupFiles';
import { clockSkewNote, markSent, mergeAgents, mergeConversations, mergeProjects, sharedSyncTime, validateSnapshot } from './merge';
import type { SyncSnapshot } from './merge';
import { keepRemovedItems } from './removedItems';
import { applyTombstones, captureRemovals, combineTombstones, emptyTombstones, readTombstones, validateTombstones } from './tombstones';
import type { Tombstones, SyncKind } from './tombstones';
import { combineResolutions, dropSuperseded, emptyResolutions, readResolutionLedger, saveResolutionLedger, validateResolutions } from './conflictResolutions';
import { applyStores, localStores } from './stores';
import { localAgentMemorySync, mergeAgentMemorySync, stripAgentMemories } from './memorySync';
import { applySecrets, localSecrets } from './secrets';
import { audioOnPhone, receiveAudio, sendMissingAudio } from './audio';
import { audioChunk, docPiece, voiceRefChunk } from './payloads';
import { syncLog } from './syncLog';
import { previewMerge, type MergePreview } from './mergePreview';
import { registerForgetDeletion } from './undoRegistry';
import { receiveVoiceRef, sendMissingVoiceRefs, voiceRefsOnPhone } from './voiceReferences';
import { clearStagedDocuments, docsOnPhone, receiveDocFile, receivingProgress, receiveDocInfo, sendMissingDocs, INLINE_BYTES } from './projectDocs';
import { useRecordings } from '../../atlasRecorder/store';
import { pairingCodeFor } from './pairingLink';
import { nearbyAvailable, nearbyEventListener, nearbyTransport } from './transport';
import { cleanDeviceName, peerLabel, type SyncPeer } from './peerName';
import { BUSY_REFUSAL, collisionRetryDelay, isBusyRefusal, pollInterval } from './timing';
export { nearbyAvailable } from './transport';
export { peerLabel, peerSyncLabel } from './peerName';
export type { SyncPeer as Peer } from './peerName';

/** How long the inviting phone waits for the person to confirm the code. The native side gives up after about 105 seconds. */
// The inviting phone's native side waits 105 s for this phone's answer (AtlasNearbySyncModule). The code check and the wait for a
// running sync happen at the same time and both end by 75 s, leaving time to merge and answer before the native side gives up.
const PAIRING_CONFIRM_MS = 75 * 1000;
const PAIRING_WAIT_MS = 45 * 1000; // joining a pairing waits this long for a running background sync
const PREF = 'atlas-sync-enabled-v1';
const SHARE_SECRETS_PREF = 'atlas-sync-share-credentials-v1';
const DELETED_PREF = 'atlas-sync-deletions-v1';
const DEVICE_NAME_PREF = 'atlas-sync-device-name-v1';
const PEER_NAMES_PREF = 'atlas-sync-peer-names-v1';
const PEER_LAST_SYNC_PREF = 'atlas-sync-peer-last-sync-v1';
/** How long after the last local change the paired phones are synced. */
const PUSH_DELAY_MS = 5000;
export interface NearbyStatus {
  enabled: boolean;
  shareSecrets: boolean;
  deviceId: string;
  /** This device's friendly name, shown on the other paired device. */
  deviceName: string;
  peers: SyncPeer[];
  /** Last successful sync time for each paired device, keyed by peer id. */
  peerLastSync: Record<string, string>;
  lastSync?: string;
  /** Items the other phone deleted that were moved to Recently deleted on this phone. */
  lastRemoved?: string;
  lastError?: string;
  syncing: boolean;
  /** A big document moving between the phones; `receiving` is the phone getting it, which does not know how many follow. */
  transfer?: { label: string; doc: number; docs: number; percent: number; receiving?: boolean };
  /** Another phone scanned this phone's invitation and is waiting. Both phones show the same code; the person confirms it here. */
  pairingCheck?: { code: string; peerName?: string };
}
type Incoming = { requestId: string; peerId: string; payload: string; newPair: boolean; peerName?: string };
const native = nearbyTransport;
class NearbySyncService {
  private deviceId = '';
  private deviceName = '';
  private peerNames: Record<string, string> = {};
  private peerLastSync: Record<string, string> = {};
  private enabled = false;
  private shareSecrets = false;
  private active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
  private running = false;
  private polling: ReturnType<typeof setInterval> | null = null;
  private listener: { remove(): void } | null = null;
  private appListener: { remove(): void } | null = null;
  private busy = false;
  private pairing = false; // set while joining a pairing, so the background sync does not start in between
  private mergeQueue: Promise<void> = Promise.resolve();
  private deleted: Tombstones = emptyTombstones();
  private resolved = emptyResolutions();
  private applyingRemote = false;
  private trackingStarted = false;
  private listeners = new Set<(s: NearbyStatus) => void>();
  private inviteLink: string | null = null;
  private pairingAnswer: ((ok: boolean) => void) | null = null;
  private status: NearbyStatus = { enabled: false, shareSecrets: false, deviceId: '', deviceName: '', peers: [], peerLastSync: {}, syncing: false };
  getStatus() { return this.status; }
  subscribe(fn: (s: NearbyStatus) => void) { this.listeners.add(fn); fn(this.status); return () => { this.listeners.delete(fn); }; }
  private publish(patch: Partial<NearbyStatus>) {
    this.status = { ...this.status, ...patch };
    if (patch.lastError) syncLog(this.deviceId, '', `error ${patch.lastError}`);
    for (const fn of this.listeners) fn(this.status);
  }
  private isLocked() {
    const state = useAuthStore.getState();
    return state.isEnabled && state.isLocked;
  }
  private async hydrated() {
    const stores = [useProjectStore, useChatStore, useAgentStore] as const;
    for (const store of stores) {
      if (store.persist?.hasHydrated?.() === false) await store.persist.rehydrate();
    }
  }
  private observeRemovals(kind: SyncKind, before: { id: string; pinVerifier?: string; protectedBlob?: string; isPrivate?: boolean }[],
    after: { id: string }[]) {
    if (this.applyingRemote || this.restoring > 0 || before === after) return;
    const next = captureRemovals(before, after, { current: this.deleted, kind });
    if (Object.keys(next[kind]).length === Object.keys(this.deleted[kind]).length) return;
    this.deleted = next;
    AsyncStorage.setItem(DELETED_PREF, JSON.stringify(this.deleted)).catch(error =>
      this.publish({ lastError: String(error) }));
  }
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  /** A change made on this phone goes to the paired phones a few seconds later, not at the next minute tick. */
  private schedulePush(delay = PUSH_DELAY_MS) {
    if (this.applyingRemote || this.restoring > 0 || !this.running) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      this.syncAll().catch((error) => this.reportSyncFailure(error));
    }, delay);
  }
  private watchStores() {
    if (this.trackingStarted) return;
    this.trackingStarted = true;
    useChatStore.subscribe((next, previous) => {
      if (next.conversations !== previous.conversations) {
        this.observeRemovals('conversations', previous.conversations, next.conversations);
        // Streaming a reply rewrites the chat on every token; wait until it is finished.
        if (!next.isStreaming) this.schedulePush();
      }
    });
    useProjectStore.subscribe((next, previous) => {
      if (next.projects !== previous.projects) {
        this.observeRemovals('projects', previous.projects, next.projects);
        this.schedulePush();
      }
    });
    useAgentStore.subscribe((next, previous) => {
      if (next.agents !== previous.agents) {
        this.observeRemovals('agents', previous.agents, next.agents);
        this.schedulePush();
      }
    });
    useRecordings.subscribe((next, previous) => {
      if (next.recordings !== previous.recordings) {
        this.observeRemovals('recordings', previous.recordings, next.recordings);
        this.schedulePush();
      }
    });
  }
  /** Forget that an item was deleted (the user undid the delete), so it is not removed from the other phone. */
  forgetDeletion(kind: SyncKind, id: string) {
    if (!(id in this.deleted[kind])) return;
    const { [id]: _gone, ...rest } = this.deleted[kind];
    this.deleted = { ...this.deleted, [kind]: rest };
    AsyncStorage.setItem(DELETED_PREF, JSON.stringify(this.deleted)).catch(error =>
      this.publish({ lastError: String(error) }));
  }
  /** > 0 while a backup is being restored. */
  private restoring = 0;
  /** Runs `fn` (a restore) without the stores' changes counting as deletions to send to the other phone. */
  async suppressRemovals<T>(fn: () => Promise<T>): Promise<T> {
    this.restoring++;
    try { return await fn(); } finally { this.restoring--; }
  }
  /** Set when the last snapshot had to leave project files out (kept visible after a sync that otherwise worked). */
  private fileNote: string | undefined;
  private async snapshot(): Promise<SyncSnapshot> {
    await this.hydrated();
    const projects = useProjectStore.getState().projects
      .filter(p => !p.pinVerifier && !p.protectedBlob);
    const allowed = new Set(projects.map(p => p.id));
    const conversations = useChatStore.getState().conversations
      .filter(c => !c.isPrivate && !c.pinVerifier && !c.protectedBlob &&
        (!c.projectId || allowed.has(c.projectId)))
      .map(c => ({ ...c, messages: c.messages.map(m => ({ ...m, audioPath: undefined })) }));
    const agentList = useAgentStore.getState().agents;
    const agents = stripAgentMemories(agentList);
    // One missing attachment, or more files than the size limit, must not stop chats, settings and
    // recordings from syncing: send everything else and say the files were skipped.
    let files: Awaited<ReturnType<typeof collectProjectFiles>> = [];
    this.fileNote = undefined;
    try { files = await collectProjectFiles(projects.map(p => p.id), { inlineBytes: INLINE_BYTES * 2 }); } catch (e) {
      this.fileNote = `Project files were not synced: ${e instanceof Error ? e.message : String(e)}`;
      this.publish({ lastError: this.fileNote });
    }
    // Locked projects and chats go across sealed with their own PIN, so they open on the other
    // phone with the same PIN. Only ones opened since Atlas started can be sealed that way.
    const { openProtectedProjectsForBackup } = require('../../stores/protectedProjectStorage');
    const { openLockedChatsForBackup } = require('../../stores/encryptedChatStorage');
    const lockedProjects = await openProtectedProjectsForBackup().catch(() => []);
    const lockedChats = await openLockedChatsForBackup().catch(() => []);
    const recordings = useRecordings.getState().recordings;
    return {
      version: 1, sourceId: this.deviceId, at: markSent(), projects: [...projects, ...lockedProjects],
      conversations: [...conversations, ...lockedChats], agents, agentMemory: localAgentMemorySync(agentList), files, deleted: this.deleted,
      resolved: combineResolutions(this.resolved, await readResolutionLedger()),
      stores: await localStores(), audio: await audioOnPhone(recordings.map(r => r.id)),
      voiceRefs: await voiceRefsOnPhone().catch(() => []),
      docs: await docsOnPhone(projects.map(p => p.id)).catch(() => []),
      // Credentials never leave this device without an explicit opt-in.
      ...(this.shareSecrets ? { secrets: await localSecrets() } : {}),
    };
  }
  /** After an exchange, send the other phone the recording audio it does not have yet. */
  private async sendAudio(peerId: string, remote: SyncSnapshot) {
    await sendMissingAudio(useRecordings.getState().recordings, remote.audio, async (chunk) => {
      const reply = await native().sync(peerId, JSON.stringify({ ...chunk, sourceId: this.deviceId }));
      if (reply.payload.startsWith('{"error":')) throw new Error(JSON.parse(reply.payload).error);
    }).catch(error => this.publish({ lastError: `Recording audio: ${String(error?.message ?? error)}` }));
  }
  /** After an exchange, send the other phone the project documents it does not have yet, textbooks included. */
  private async sendDocs(peerId: string, remote: SyncSnapshot) {
    const ids = useProjectStore.getState().projects.filter(p => !p.pinVerifier && !p.protectedBlob).map(p => p.id);
    this.cancelTransfer = false;
    await sendMissingDocs(ids, remote.docs, {
      send: async (piece) => {
        if (this.cancelTransfer) throw new Error('Cancelled');
        const reply = await native().sync(peerId, JSON.stringify({ ...piece, sourceId: this.deviceId }));
        if (reply.payload.startsWith('{"error":')) throw new Error(JSON.parse(reply.payload).error);
      },
      report: (p) => this.publish({ transfer: { label: p.name, doc: p.doc, docs: p.docs, percent: Math.round((p.piece / p.pieces) * 100) } }),
    }).catch(error => this.publish({ lastError: this.cancelTransfer ? 'Document sending was cancelled.' : `Documents: ${String(error?.message ?? error)}` }))
      .finally(() => this.publish({ transfer: undefined }));
  }
  /** After an exchange, send the other phone the cloned-voice samples it does not have yet. */
  private async sendVoiceRefs(peerId: string, remote: SyncSnapshot) {
    await sendMissingVoiceRefs(remote.voiceRefs, async (chunk) => {
      const reply = await native().sync(peerId, JSON.stringify({ ...chunk, sourceId: this.deviceId }));
      if (reply.payload.startsWith('{"error":')) throw new Error(JSON.parse(reply.payload).error);
    }).catch(error => this.publish({ lastError: `Voice samples: ${String(error?.message ?? error)}` }));
  }
  private async apply(json: string, expectedPeerId: string, fromFile?: { from: string }): Promise<void> {
    const pending = this.mergeQueue.then(() => this.applyOne(json, expectedPeerId, fromFile));
    this.mergeQueue = pending.catch(() => undefined);
    return pending;
  }
  private async applyOne(json: string, expectedPeerId: string, fromFile?: { from: string }): Promise<void> {
    const remote = validateSnapshot(JSON.parse(json));
    if (remote.sourceId !== expectedPeerId || remote.sourceId === this.deviceId)
      throw new Error('Wrong device identity in encrypted sync message');
    await this.hydrated();
    const incomingDeleted = validateTombstones(remote.deleted);
    const incomingResolved = validateResolutions(remote.resolved);
    const combinedResolved = combineResolutions(combineResolutions(this.resolved, await readResolutionLedger()), incomingResolved);
    const { isProtectedProjectUnlocked } = require('../../stores/protectedProjectStorage');
    const { isLockedChatOpen } = require('../../stores/encryptedChatStorage');
    const projectsBefore = useProjectStore.getState().projects;
    const incomingProjects = applyTombstones(remote.projects, incomingDeleted.projects);
    const provisionalProjects = mergeProjects(projectsBefore, incomingProjects);
    const allowed = new Set(provisionalProjects.items.filter(p => !p.pinVerifier && !p.protectedBlob)
      .map(p => p.id));
    const files = (remote.files ?? []).filter(file => allowed.has(file.projectId));
    if (files.length) await restoreProjectFiles(files, [...allowed], true);
    // Re-read local state after file IO; users may edit while an offline transfer runs.
    const combined = combineTombstones(this.deleted, incomingDeleted);
    const remotePeer = this.status.peers.find((p) => p.id === expectedPeerId);
    const mergeOrigin = {
      localDevice: this.deviceName || 'This device',
      remoteDevice: fromFile?.from ?? (remotePeer ? peerLabel(remotePeer) : 'Other device'),
      at: Date.now(),
    };
    const nextProjects = mergeProjects(
      applyTombstones(dropSuperseded(useProjectStore.getState().projects, incomingResolved.projects), combined.projects),
      applyTombstones(remote.projects, combined.projects), { isOpen: isProtectedProjectUnlocked, origin: mergeOrigin });
    const projectIds = new Set(nextProjects.items.filter(p => !p.pinVerifier && !p.protectedBlob).map(p => p.id));
    const removed = keepRemovedItems(combined);
    // Conflict copies keep a plain device label so the conflict screen can show which version came from where.
    const nextChats = mergeConversations(
      applyTombstones(dropSuperseded(useChatStore.getState().conversations, incomingResolved.conversations), combined.conversations),
      applyTombstones(remote.conversations.filter(c => !c.projectId || projectIds.has(c.projectId) || c.pinVerifier),
        combined.conversations), { isOpen: isLockedChatOpen, origin: mergeOrigin });
    const nextAgents = mergeAgents(
      applyTombstones(dropSuperseded(useAgentStore.getState().agents, incomingResolved.agents), combined.agents),
      applyTombstones(remote.agents, combined.agents), mergeOrigin);
    this.applyingRemote = true;
    try {
      useProjectStore.setState({ projects: nextProjects.items });
      useChatStore.setState({ conversations: nextChats.items });
      useAgentStore.setState({ agents: nextAgents.items });
      // Agent memory merges after the agents, only into the matching owner agent (audit AG14).
      const memory = mergeAgentMemorySync(useAgentStore.getState().agents, remote.agentMemory);
      if (memory.changedAgents.length) useAgentStore.setState({ agents: memory.agents });
      this.deleted = combined; this.resolved = combinedResolved;
    } finally { this.applyingRemote = false; }
    await AsyncStorage.setItem(DELETED_PREF, JSON.stringify(this.deleted)); await saveResolutionLedger(this.resolved);
    // Everything else: settings, the language course, study, maps, notes, recordings...
    this.applyingRemote = true;
    try { await applyStores(remote.stores, this.deleted.recordings); } finally { this.applyingRemote = false; }
    // API keys last, once the remote servers they belong to are here.
    if (this.shareSecrets && !fromFile) await applySecrets(remote.secrets);
    syncLog(this.deviceId, remote.sourceId, `applied chats=${nextChats.items.length} projects=${nextProjects.items.length} agents=${nextAgents.items.length} files=${remote.files?.length ?? 0}`);
    this.publish({ lastSync: sharedSyncTime(remote.at), lastRemoved: removed, lastError: this.fileNote ?? (fromFile ? undefined : clockSkewNote(remote.at)) });
  }
  private async incoming(message: Incoming) {
    let ownsBusy = false;
    try {
      syncLog(this.deviceId, message.peerId, `recv ${message.payload.slice(0, 16)} ${message.payload.length}b newPair=${message.newPair}`);
      if (!this.enabled || !this.active || this.isLocked()) throw new Error('Offline sync is paused while Atlantis is locked');
      if (message.newPair) {
        this.pairing = true; // no background sync starts while the person checks the code
        try {
          // A running background sync finishes while the person compares the codes, instead of after.
          const idle = this.waitUntilIdle(PAIRING_WAIT_MS);
          const confirmed = await this.confirmPairing(message.peerName ? cleanDeviceName(message.peerName) : undefined);
          if (!confirmed) throw new Error('The pairing code was not confirmed on this phone');
          if (!(await idle)) throw new Error('A sync with another phone is still running. Try pairing again in a minute.');
        } finally { this.pairing = false; }
        this.inviteLink = null;
      }
      const audio = audioChunk(message.payload);
      if (audio) {
        if (audio.sourceId !== message.peerId) throw new Error('Wrong device identity in recording audio');
        await receiveAudio(audio);
        await native().respond(message.requestId, '{"ok":true}');
        return;
      }
      const doc = docPiece(message.payload);
      if (doc) {
        if (doc.sourceId !== message.peerId) throw new Error('Wrong device identity in project document');
        if (doc.kind !== 'docfile') receiveDocInfo(doc);
        else { await receiveDocFile(doc).catch((e) => { this.publish({ transfer: undefined }); throw e; }); this.publish({ transfer: receivingProgress(doc) }); }
        await native().respond(message.requestId, '{"ok":true}');
        return;
      }
      const voiceRef = voiceRefChunk(message.payload);
      if (voiceRef) {
        if (voiceRef.sourceId !== message.peerId) throw new Error('Wrong device identity in voice sample');
        await receiveVoiceRef(voiceRef);
        await native().respond(message.requestId, '{"ok":true}');
        return;
      }
      if (this.busy) throw new Error(BUSY_REFUSAL);
      this.busy = true;
      ownsBusy = true;
      this.publish({ syncing: true });
      await this.apply(message.payload, message.peerId);
      await this.recordPeerSync(message.peerId);
      await native().respond(message.requestId, JSON.stringify(await this.snapshot()));
      // The native side saves the refreshed peer address and name just after the answer is queued.
      setTimeout(() => { void this.refreshPeers().catch(() => undefined); }, 250);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      this.publish({ lastError: reason });
      await native().respond(message.requestId, JSON.stringify({ error: reason })).catch(() => undefined);
    } finally {
      // Only the request that set the flag clears it: a refused second request must not mark a running sync as finished.
      if (ownsBusy) { this.busy = false; this.publish({ syncing: false }); }
    }
  }
  /** Stops sending documents after the piece in flight; they are offered again at the next sync. */
  cancelTransfer = false;
  stopTransfer() { this.cancelTransfer = true; }
  private prepared: Promise<void> | null = null;
  /**
   * Loads the deletion and conflict ledgers and starts noticing deletions. Needed by the offline exchange file too, so it
   * does not depend on nearby sync being available (the web app has none).
   */
  private prepare(): Promise<void> {
    this.prepared ??= (async () => {
      await this.hydrated();
      this.deleted = combineTombstones(readTombstones(await AsyncStorage.getItem(DELETED_PREF)), this.deleted);
      this.resolved = await readResolutionLedger();
      this.deviceName = cleanDeviceName(await AsyncStorage.getItem(DEVICE_NAME_PREF));
      this.watchStores();
    })();
    this.prepared.catch(() => { this.prepared = null; });
    return this.prepared;
  }
  /** This device's records for an exchange file, under the file's own device id. API keys are never written to a file. */
  async offlineSnapshot(sourceId: string): Promise<{ snapshot: SyncSnapshot; deviceName: string; note?: string }> {
    await this.prepare();
    const { secrets: _secrets, ...snapshot } = await this.snapshot();
    return { snapshot: { ...snapshot, sourceId }, deviceName: this.deviceName, note: this.fileNote };
  }
  /** What merging `remote` would change here, without changing anything. */
  async previewOffline(remote: SyncSnapshot): Promise<MergePreview> {
    await this.prepare();
    return previewMerge(remote, combineTombstones(this.deleted, validateTombstones(remote.deleted)));
  }
  /** Merges an exchange file exactly as a live sync would. Safe to run again with the same file. */
  async importOffline(remote: SyncSnapshot, from: string): Promise<void> {
    await this.prepare();
    if (this.isLocked()) throw new Error('Unlock Atlantis first, then import the file again.');
    if (this.busy || this.pairing) throw new Error(BUSY_REFUSAL);
    this.busy = true; this.publish({ syncing: true });
    try { await this.apply(JSON.stringify(remote), remote.sourceId, { from }); }
    finally { this.busy = false; this.publish({ syncing: false }); }
  }
  async init() {
    await this.prepare();
    if (!nearbyAvailable || this.appListener) return;
    this.appListener = AppState.addEventListener('change', state => {
      this.active = state === 'active';
      if (!this.active) { this.stopRuntime().catch(() => undefined); return; }
      if (this.enabled) this.run().catch(e => this.publish({ lastError: String(e) }));
    });
    this.peerNames = this.readPeerNames(await AsyncStorage.getItem(PEER_NAMES_PREF));
    this.peerLastSync = this.readPeerLastSync(await AsyncStorage.getItem(PEER_LAST_SYNC_PREF));
    this.enabled = await AsyncStorage.getItem(PREF) === 'true';
    this.shareSecrets = await AsyncStorage.getItem(SHARE_SECRETS_PREF) === 'true';
    this.publish({ enabled: this.enabled, shareSecrets: this.shareSecrets, deviceName: this.deviceName, peerLastSync: this.peerLastSync });
    if (this.enabled && this.active) await this.run();
  }
  private async run() {
    if (this.running || !this.active || !this.enabled) return;
    this.running = true; // claimed before the await, so overlapping runs cannot each attach a listener and a poll timer
    if (this.deviceName) await native().setDeviceName?.(this.deviceName).catch(() => undefined);
    const info = await native().start().catch((error) => { this.running = false; throw error; });
    this.deviceId = info.deviceId;
    if (!this.deviceName) this.deviceName = cleanDeviceName(info.name);
    this.publish({ deviceId: info.deviceId, deviceName: this.deviceName }); syncLog(info.deviceId, '', `runtime-start port=${info.port} address=${info.address ? 'yes' : 'none'}`);
    this.listener = nearbyEventListener((event) => this.incoming(event));
    await this.refreshPeers();
    this.polling = setInterval(() => { this.syncAll().catch((error) => this.reportSyncFailure(error)); }, pollInterval());
    this.syncAll().catch((error) => this.reportSyncFailure(error));
  }
  private async stopRuntime() {
    if (this.polling) { clearInterval(this.polling); this.polling = null; }
    if (this.pushTimer) { clearTimeout(this.pushTimer); this.pushTimer = null; }
    this.listener?.remove(); this.listener = null;
    this.running = false; syncLog(this.deviceId, '', 'runtime-stop'); await clearStagedDocuments();
    if (nearbyAvailable) await native().stop();
  }
  /** Shows a background sync failure instead of hiding it, so the sync settings can explain and retry it. */
  private reportSyncFailure(error: unknown) {
    const reason = error instanceof Error ? error.message : String(error ?? '');
    this.publish({ lastError: reason || 'Sync failed.' });
  }
  /** Clears an old issue after the person asks to try again; the next failure reports a fresh one. */
  clearLastError() { if (this.status.lastError) this.publish({ lastError: undefined }); }
  /** Manual retry from the sync settings: restarts the local service if needed, then syncs every paired device. */
  async retrySync(): Promise<void> {
    this.clearLastError();
    try {
      if (!this.enabled) await this.setEnabled(true);
      if (!this.running && this.active) await this.run();
      await this.syncAll();
    } catch (error) {
      this.reportSyncFailure(error);
      throw error;
    }
  }
  async setShareSecrets(enabled: boolean): Promise<void> {
    await AsyncStorage.setItem(SHARE_SECRETS_PREF, enabled ? 'true' : 'false');
    this.shareSecrets = enabled;
    this.publish({ shareSecrets: enabled });
    if (enabled) this.schedulePush();
  }
  async setEnabled(enabled: boolean) {
    if (!nearbyAvailable) throw new Error('Offline sync needs the Windows desktop app or updated Android build.');
    this.enabled = enabled;
    await AsyncStorage.setItem(PREF, enabled ? 'true' : 'false');
    this.publish({ enabled, lastError: undefined });
    if (enabled && this.active) await this.run();
    if (!enabled) await this.stopRuntime();
  }
  private readPeerNames(raw: string | null): Record<string, string> {
    try {
      const parsed = JSON.parse(raw ?? '{}') as Record<string, unknown>;
      return Object.fromEntries(Object.entries(parsed).map(([id, name]) => [id, cleanDeviceName(name)]).filter(([, name]) => !!name));
    } catch { return {}; }
  }
  private readPeerLastSync(raw: string | null): Record<string, string> {
    try {
      const parsed = JSON.parse(raw ?? '{}') as Record<string, unknown>;
      return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] =>
        typeof entry[1] === 'string' && Number.isFinite(Date.parse(entry[1]))));
    } catch { return {}; }
  }
  /** Saves when one paired device last synced successfully; shown beside that device in sync settings. */
  private async recordPeerSync(peerId: string) {
    if (!peerId) return;
    const at = new Date().toISOString();
    const next = { ...this.peerLastSync, [peerId]: at };
    this.peerLastSync = next;
    this.publish({ peerLastSync: next });
    await AsyncStorage.setItem(PEER_LAST_SYNC_PREF, JSON.stringify(next)).catch((error) => this.reportSyncFailure(error));
  }

  /** Saves this device's friendly name and sends it in future invitations and sync messages. */
  async setDeviceName(value: string): Promise<void> {
    const name = cleanDeviceName(value);
    if (!name) throw new Error('Enter a name for this device.');
    this.deviceName = name;
    await AsyncStorage.setItem(DEVICE_NAME_PREF, name);
    if (nearbyAvailable) await native().setDeviceName?.(name).catch(() => undefined);
    this.publish({ deviceName: name });
  }

  /** Saves a chosen name for a trusted peer. An empty name falls back to the name the peer sends. */
  async renamePeer(peerId: string, value: string): Promise<void> {
    const alias = cleanDeviceName(value);
    const next = { ...this.peerNames };
    if (alias) next[peerId] = alias; else delete next[peerId];
    this.peerNames = next;
    await AsyncStorage.setItem(PEER_NAMES_PREF, JSON.stringify(next));
    if (nearbyAvailable) await native().renamePeer?.(peerId, alias).catch(() => undefined);
    await this.refreshPeers();
  }

  async refreshPeers(): Promise<SyncPeer[]> {
    const raw = await native().peers();
    const peers: SyncPeer[] = raw.map((peer) => ({
      ...peer,
      name: cleanDeviceName(peer.name) || undefined,
      alias: cleanDeviceName(peer.alias) || this.peerNames[peer.id] || undefined,
    }));
    this.publish({ peers });
    return peers;
  }
  async createInvitation() {
    if (!this.enabled) await this.setEnabled(true);
    if (!this.running) await this.run();
    const link = await native().invitation();
    this.inviteLink = link;
    return link;
  }
  /** The person's answer to the code check: true when the code on both phones matches. */
  answerPairing(matches: boolean) {
    const answer = this.pairingAnswer;
    this.pairingAnswer = null;
    answer?.(matches);
  }
  /**
   * The inviting phone shows the code as soon as another phone asks to pair, and waits for the person to confirm it matches.
   * The code is computed from the invitation this phone made, so it equals the code the scanning phone shows.
   */
  private confirmPairing(peerName?: string): Promise<boolean> {
    if (!this.inviteLink) return Promise.reject(new Error('This phone is not showing an invitation any more. Make a new link here and scan that one.'));
    const code = pairingCodeFor(this.inviteLink);
    syncLog(this.deviceId, '', `pairing-code-shown ${code}`);
    this.publish({ pairingCheck: { code, ...(peerName ? { peerName } : {}) } });
    return new Promise<boolean>((resolve) => {
      const finish = (matches: boolean) => {
        clearTimeout(timer);
        this.pairingAnswer = null;
        this.publish({ pairingCheck: undefined });
        resolve(matches);
      };
      const timer = setTimeout(() => finish(false), PAIRING_CONFIRM_MS);
      this.pairingAnswer = finish;
    });
  }
  async joinInvitation(uri: string) {
    if (this.isLocked()) throw new Error('Unlock Atlantis first, then pair again.');
    if (!this.enabled) await this.setEnabled(true);
    if (!this.running) await this.run();
    // The minute-by-minute sync may be busy with an old pairing that no longer answers. Wait for it rather than failing.
    this.pairing = true;
    if (!(await this.waitUntilIdle(PAIRING_WAIT_MS))) { this.pairing = false; throw new Error('A sync with another phone is still running. Wait a minute, then scan the code again.'); }
    this.busy = true; this.publish({ syncing: true });
    try {
      const response = await native().pair(uri, JSON.stringify(await this.snapshot()));
      if (response.payload.startsWith('{"error":')) throw new Error(JSON.parse(response.payload).error);
      await this.apply(response.payload, response.peerId);
      const theirs = JSON.parse(response.payload);
      await this.sendAudio(response.peerId, theirs);
      await this.sendVoiceRefs(response.peerId, theirs);
      await this.sendDocs(response.peerId, theirs);
      await this.refreshPeers();
      await this.recordPeerSync(response.peerId);
      syncLog(this.deviceId, response.peerId, 'joined');
    } catch (e) { syncLog(this.deviceId, '', `join-failed ${e instanceof Error ? e.message : String(e)}`); throw e;
    } finally { this.busy = false; this.pairing = false; this.publish({ syncing: false }); }
  }
  /** Resolves true once no sync is running, or false after `ms`. */
  private async waitUntilIdle(ms: number): Promise<boolean> {
    const end = Date.now() + ms;
    while (this.busy) { if (Date.now() >= end) return false; await new Promise((r) => setTimeout(r, 500)); }
    return true;
  }
  /** Finds a paired device again after its address changed, through the native side or refreshed peer records. */
  private async rediscoverPeer(peerId: string): Promise<boolean> {
    const api = native();
    if (api.rediscover) {
      try {
        if (await api.rediscover(peerId)) {
          await this.refreshPeers().catch(() => undefined);
          return true;
        }
      } catch { /* fall through to refreshed records */ }
    }
    const before = this.status.peers.find((p) => p.id === peerId);
    try {
      const peers = await this.refreshPeers();
      const after = peers.find((p) => p.id === peerId);
      return !!after && !!before && after.address !== before.address;
    } catch { return false; }
  }

  async syncPeer(peerId: string) {
    if (!this.enabled || !this.active || this.busy || this.pairing || this.isLocked()) return;
    syncLog(this.deviceId, peerId, 'sync-start');
    this.busy = true; this.publish({ syncing: true });
    const started = Date.now();
    try {
      const mine = JSON.stringify(await this.snapshot());
      let lastError: unknown;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await native().sync(peerId, mine);
          if (response.payload.startsWith('{"error":')) throw new Error(JSON.parse(response.payload).error);
          await this.apply(response.payload, response.peerId);
          syncLog(this.deviceId, peerId, `sync-exchanged ms=${Date.now() - started} sent=${mine.length}b got=${response.payload.length}b`);
          const theirs = JSON.parse(response.payload);
          await this.sendAudio(response.peerId, theirs);
          await this.sendVoiceRefs(response.peerId, theirs);
          await this.sendDocs(response.peerId, theirs);
          // The other device may have just moved to a new address or changed its name.
          await this.refreshPeers().catch(() => undefined);
          await this.recordPeerSync(peerId);
          return;
        } catch (e) {
          lastError = e;
          // An already-paired device that moved to a new Wi-Fi address gets one fresh discovery and retry.
          if (attempt === 0 && await this.rediscoverPeer(peerId)) {
            syncLog(this.deviceId, peerId, 'sync-retry-after-rediscovery');
            continue;
          }
          break;
        }
      }
      throw lastError instanceof Error ? lastError : new Error(String(lastError ?? 'Sync failed.'));
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      const message = /could not reach|timed out|timeout|refused|unreachable|closed the connection|failed to connect|ECONN/i.test(reason)
        ? `Could not reach the paired device at its saved address. Check that Atlantis is open on it and both devices are on the same Wi-Fi or hotspot. (${reason})`
        : reason;
      this.publish({ lastError: message });
      throw new Error(message);
    } finally { this.busy = false; this.publish({ syncing: false }); }
  }
  async syncAll() {
    if (!this.running || this.busy || !this.active || this.isLocked()) return;
    let peers: SyncPeer[];
    try {
      peers = await this.refreshPeers();
    } catch (error) {
      this.reportSyncFailure(error);
      throw error;
    }
    for (const peer of peers) {
      try { await this.syncPeer(peer.id); } catch (skippedError) {
        // Both devices synced each other at the same moment and each refused the other: try again a few seconds apart.
        if (isBusyRefusal(skippedError)) this.schedulePush(collisionRetryDelay());
        // syncPeer already published a plain message for the sync settings; a quiet log line helps development only.
        else logIgnored('index.ts line 418')(skippedError);
      }
    }
  }
  async unpair(id: string) {
    await native().unpair(id);
    const { [id]: _removed, ...rest } = this.peerLastSync;
    this.peerLastSync = rest;
    this.publish({ peerLastSync: rest });
    await AsyncStorage.setItem(PEER_LAST_SYNC_PREF, JSON.stringify(rest)).catch((error) => this.reportSyncFailure(error));
    await this.refreshPeers();
  }
}
export const nearbySync = new NearbySyncService();
registerForgetDeletion((kind, id) => nearbySync.forgetDeletion(kind, id));

export { qrScanAvailable, scanPairingCode } from './pairingScan';
