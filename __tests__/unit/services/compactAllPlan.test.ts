import { planCompactAll, compactSelected, LONG_CHAT_CHARS, KEEP_LAST_MESSAGES } from '../../../src/services/compactAllPlan';
import { THERAPY_AGENT_ID, WRITING_AGENT_ID } from '../../../src/services/compactionRules';

const chats = [
  { id: 'short', title: 'Short', pending: 5, chars: 900 },
  { id: 'general', title: 'General', pending: 80, chars: 30000 },
  { id: 'therapy', title: 'Therapy', pending: 60, chars: 26000 },
  { id: 'story', title: 'Story', pending: 45, chars: 21000 },
];
const facts = (id: string) => ({
  chatAgentId: id === 'therapy' ? THERAPY_AGENT_ID : id === 'story' ? WRITING_AGENT_ID : undefined,
  projectAgentId: undefined,
  documentNames: [],
});

describe('planCompactAll', () => {
  it('lists only chats at or over the threshold, longest first', () => {
    const plan = planCompactAll(chats, facts);
    expect(plan.map(c => c.id)).toEqual(['general', 'therapy', 'story']);
  });

  it('marks therapy and story chats the rules refuse, and leaves general chats allowed', () => {
    const plan = planCompactAll(chats, facts);
    expect(plan.find(c => c.id === 'general')?.refusal).toBeNull();
    expect(plan.find(c => c.id === 'therapy')?.refusal).toBe('therapy-needs-yes');
    expect(plan.find(c => c.id === 'story')?.refusal).toBe('story-needs-bible');
  });

  it('uses the threshold constant by default', () => {
    expect(planCompactAll([{ id: 'x', title: 'x', pending: 90, chars: LONG_CHAT_CHARS - 1 }], facts)).toEqual([]);
  });
});

describe('compactSelected', () => {
  it('compacts each selected chat once, keeping the last messages, and counts the results', async () => {
    const calls: Array<[string, number, boolean]> = [];
    const compact = async (id: string, keep: number, yes: boolean) => { calls.push([id, keep, yes]); return id !== 'bad'; };
    const result = await compactSelected(['a', 'bad', 'therapy'], compact, new Set(['therapy']));
    expect(calls).toEqual([['a', KEEP_LAST_MESSAGES, false], ['bad', KEEP_LAST_MESSAGES, false], ['therapy', KEEP_LAST_MESSAGES, true]]);
    expect(result).toEqual({ compacted: 2, refused: 1, failed: 0 });
  });

  it('counts an error as failed and carries on with the next chat', async () => {
    const compact = async (id: string) => { if (id === 'a') throw new Error('model busy'); return true; };
    const result = await compactSelected(['a', 'b'], compact, new Set());
    expect(result).toEqual({ compacted: 1, refused: 0, failed: 1 });
  });
});
