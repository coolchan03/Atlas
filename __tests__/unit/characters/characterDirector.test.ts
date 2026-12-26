/** S2-04: Character Director maps real events to Shelly states with priority, debounce and reduced motion. */
import fs from 'fs';
import path from 'path';
import {
  CHARACTER_DEBOUNCE_MS, CHARACTER_EVENT_PRIORITY, CHARACTER_EVENT_STATE, characterEventFromRun, directCharacter,
  highestPriorityCharacterEvent, type CharacterEvent,
} from '../../../src/characters/characterDirector';
import type { LiveRun } from '../../../src/services/progress/liveProgress';
import { BUILTIN_AGENT_PORTRAIT_ART } from '../../../src/agents/builtinPortraitArt';
import { resolveAgentPortrait } from '../../../src/agents/agentArt';

const run = (over: Partial<LiveRun> = {}): LiveRun => ({
  key: 'chat-1', startedAt: 1, lastActivityAt: 1, steps: [], files: [], left: [], ...over,
});

describe('Character Director rules', () => {
  it('maps every real event to the matching Shelly state', () => {
    expect(CHARACTER_EVENT_STATE).toEqual({
      'tool:read': 'reading', 'tool:write': 'writing', coding: 'coding', waiting: 'approval', completed: 'done', failed: 'error',
    });
  });

  it('uses one explicit priority order: failed > waiting > coding > write > read > completed', () => {
    const order: CharacterEvent[] = ['completed', 'tool:read', 'tool:write', 'coding', 'waiting', 'failed'];
    for (let i = 1; i < order.length; i += 1) {
      expect(CHARACTER_EVENT_PRIORITY[order[i]]).toBeGreaterThan(CHARACTER_EVENT_PRIORITY[order[i - 1]]);
    }
    expect(highestPriorityCharacterEvent(['tool:read', 'coding', 'tool:write'])).toBe('coding');
    expect(highestPriorityCharacterEvent(['completed', 'failed', 'waiting'])).toBe('failed');
    expect(highestPriorityCharacterEvent([])).toBeNull();
  });

  it('replaces the current state at once for a higher-priority event, and holds a lower one for the debounce time', () => {
    const now = 10_000;
    const higher = directCharacter({ target: 'failed', current: 'coding', currentSince: now - 10, now });
    expect(higher).toEqual({ event: 'failed', state: 'error', since: now });

    const held = directCharacter({ target: 'completed', current: 'coding', currentSince: now - 10, now });
    expect(held).toEqual({ event: 'coding', state: 'coding', since: now - 10 });

    const due = directCharacter({ target: 'completed', current: 'coding', currentSince: now - CHARACTER_DEBOUNCE_MS, now });
    expect(due).toEqual({ event: 'completed', state: 'done', since: now });

    const same = directCharacter({ target: 'coding', current: 'coding', currentSince: now - 500, now });
    expect(same).toEqual({ event: 'coding', state: 'coding', since: now - 500 });
  });

  it('shows the target at once with reduced motion, or when there is no current event', () => {
    const now = 5_000;
    expect(directCharacter({ target: 'tool:write', current: 'tool:read', currentSince: now - 5, now, reducedMotion: true }))
      .toEqual({ event: 'tool:write', state: 'writing', since: now });
    expect(directCharacter({ target: 'coding', current: null, currentSince: 0, now }))
      .toEqual({ event: 'coding', state: 'coding', since: now });
    expect(directCharacter({ target: null, current: 'coding', currentSince: 100, now }))
      .toEqual({ event: 'coding', state: 'coding', since: 100 });
    expect(directCharacter({ target: null, current: null, currentSince: 0, now }))
      .toEqual({ event: null, state: 'idle', since: now });
  });

  it('derives events from real run progress and its honest end state', () => {
    expect(characterEventFromRun(undefined)).toBeNull();
    expect(characterEventFromRun(run({ phase: 'Reading your message' }))).toBe('tool:read');
    expect(characterEventFromRun(run({ phase: 'Writing the answer' }))).toBe('tool:write');
    expect(characterEventFromRun(run({ phase: 'Running tests and build' }))).toBe('coding');
    expect(characterEventFromRun(run({ phase: 'Waiting for your approval' }))).toBe('waiting');
    expect(characterEventFromRun(run({ phase: 'x', steps: [{ id: 's1', text: 'Reading file', outcome: 'running', startedAt: 1 }] }))).toBe('tool:read');
    expect(characterEventFromRun(run({ endedAt: 9 }))).toBe('completed');
    expect(characterEventFromRun(run({ endedAt: 9, stopped: 'The model failed to answer.' }))).toBe('failed');
    expect(characterEventFromRun(run({ endedAt: 9, steps: [{ id: 's1', text: 'Run tests', outcome: 'failed', startedAt: 1, endedAt: 2 }] }))).toBe('failed');
  });
});

function pngInfo(file: string): { width: number; height: number; colorType: number } {
  const bytes = fs.readFileSync(file);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
}

describe('Jake pal art', () => {
  const root = path.join(__dirname, '../../../src/assets/agents');

  it('ships a transparent RGBA thumbnail and a matching full portrait', () => {
    expect(pngInfo(path.join(root, 'jake.png'))).toEqual({ width: 256, height: 256, colorType: 6 });
    expect(pngInfo(path.join(root, 'jake-hero.png'))).toEqual({ width: 1024, height: 1024, colorType: 6 });
    expect(fs.statSync(path.join(root, 'jake.png')).size).toBeLessThan(fs.statSync(path.join(root, 'jake-hero.png')).size);
  });

  it('selects the new Jake art for the adult boyfriend pal, without changing the agent id', () => {
    const jake = resolveAgentPortrait({ id: 'jock-boyfriend', name: 'Jake', kind: 'pal' });
    expect(jake.bundledSource).toBe(BUILTIN_AGENT_PORTRAIT_ART['jock-boyfriend']);
    expect(jake.portraitId).toBe('celebrate');
    const { DEFAULT_AGENTS } = require('../../../src/stores/agentStore');
    const agent = (DEFAULT_AGENTS as Array<{ id: string; name: string; kind?: string }>).find((a) => a.id === 'jock-boyfriend');
    expect(agent).toMatchObject({ name: 'Jake', kind: 'pal' });
  });
});
