/** Resolution markers travel with nearby sync so a chosen revision replaces the other phone's stale copy cleanly. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  combineResolutions, dropSuperseded, emptyResolutions, readResolutionLedger, recordResolutionMarker,
  recordResolutionMarkers, saveResolutionLedger, validateResolutions,
} from '../../../src/services/nearbySync/conflictResolutions';

const T = Date.parse('2026-03-02T00:00:00.000Z');
const item = (id: string, updatedAt: string) => ({ id, updatedAt });

describe('sync resolution markers', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('validates and combines marker ledgers, keeping the newest time per id', () => {
    expect(validateResolutions(undefined)).toEqual(emptyResolutions());
    expect(() => validateResolutions('bad')).toThrow(/Invalid sync resolution/);
    expect(() => validateResolutions({ projects: [] })).toThrow(/Invalid resolutions/);
    expect(() => validateResolutions({ projects: { 'bad id!': T } })).toThrow(/Invalid sync resolution entry/);
    expect(() => validateResolutions({ agents: { a1: -1 } })).toThrow(/Invalid sync resolution entry/);
    const a = validateResolutions({ projects: { p1: T }, agents: { a1: T + 5 } });
    const b = validateResolutions({ projects: { p1: T + 10, p2: T }, conversations: { c1: T } });
    const combined = combineResolutions(a, b);
    expect(combined.projects).toEqual({ p1: T + 10, p2: T });
    expect(combined.conversations).toEqual({ c1: T });
    expect(combined.agents).toEqual({ a1: T + 5 });
    expect(combined.recordings).toEqual({});
  });

  it('saves markers once, keeps the newest, and reads damaged storage as empty', async () => {
    await AsyncStorage.setItem('atlas-sync-resolutions-v1', 'broken');
    expect(await readResolutionLedger()).toEqual(emptyResolutions());
    await recordResolutionMarker('projects', 'p1', T);
    await recordResolutionMarkers([
      { kind: 'projects', id: 'p1', at: T + 100 },
      { kind: 'projects', id: 'p2', at: T },
      { kind: 'agents', id: 'a1', at: T + 50 },
      { kind: 'agents', id: 'bad id!', at: T + 99 },
    ]);
    const ledger = await readResolutionLedger();
    expect(ledger.projects).toEqual({ p1: T + 100, p2: T });
    expect(ledger.agents).toEqual({ a1: T + 50 });
    // An older marker never overwrites a newer one.
    await recordResolutionMarker('projects', 'p1', T - 1);
    expect((await readResolutionLedger()).projects.p1).toBe(T + 100);
    await saveResolutionLedger(emptyResolutions());
    expect(await readResolutionLedger()).toEqual(emptyResolutions());
  });

  it('drops only local copies whose time is at or before the settled choice', () => {
    const items = [
      item('stale', new Date(T - 1000).toISOString()),
      item('same-time', new Date(T).toISOString()),
      item('strictly-newer-edit', new Date(T + 1000).toISOString()),
      item('untouched', new Date(T - 5000).toISOString()),
    ];
    const kept = dropSuperseded(items, { stale: T, 'same-time': T, 'strictly-newer-edit': T });
    expect(kept.map((x) => x.id)).toEqual(['strictly-newer-edit', 'untouched']);
    // A local item with no usable timestamp is always kept rather than risk losing it.
    expect(dropSuperseded([{ id: 'broken' }], { broken: T })).toEqual([{ id: 'broken' }]);
    // PIN-protected, sealed and private items are never dropped by a resolution marker.
    const locked = [
      { id: 'pin', updatedAt: new Date(T).toISOString(), pinVerifier: 'v' },
      { id: 'sealed', updatedAt: new Date(T).toISOString(), protectedBlob: 'blob' },
      { id: 'private', updatedAt: new Date(T).toISOString(), isPrivate: true },
    ];
    expect(dropSuperseded(locked, { pin: T, sealed: T, private: T })).toEqual(locked);
  });
});
