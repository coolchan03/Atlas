import { advance, cleanReply, newSession, type Ask, type AskOptions, type Turn } from '../../../src/roundtable/engine';
import { formatById } from '../../../src/roundtable/formats';

const debate = () => formatById('debate')!;

it('applies configurable answer length to prompts and reply limits', async () => {
  const seen: string[] = [];
  const ask: Ask = async (system, user) => {
    seen.push(`${system}\n${user}`);
    return 'A'.repeat(1800);
  };
  const brief = await advance(newSession(debate(), { topic: 'Cars', rounds: 1, answerLength: 'brief' }), { ask });
  expect(seen[0]).toMatch(/in at most 2 sentences/); // opening 4 sentences * 0.6
  expect(seen[0]).toContain('Answer length: Brief.');
  expect(brief.turns[0].text).toHaveLength(700);

  const detailedSeen: string[] = [];
  const detailedAsk: Ask = async (system) => { detailedSeen.push(system); return 'B'.repeat(2400); };
  const detailed = await advance(newSession(debate(), { topic: 'Cars', rounds: 1, answerLength: 'detailed' }), { ask: detailedAsk });
  expect(detailedSeen[0]).toMatch(/in at most 6 sentences/); // 4 * 1.6 rounded
  expect(detailedSeen[0]).toContain('Answer length: Detailed.');
  expect(detailed.turns[0].text).toHaveLength(2400);
  expect(cleanReply('x'.repeat(3000), 'Pro', { limit: 2600 })).toHaveLength(2600);
});

it('passes the role id with each ask and records applied or unsupported thinking per turn', async () => {
  const roleIds: Array<string | undefined> = [];
  let current: Turn['thinking'] = 'off';
  const ask: Ask = async (_system, _user, opts?: AskOptions) => {
    roleIds.push(opts?.roleId);
    current = opts?.roleId === 'pro' ? 'applied' : opts?.roleId === 'con' ? 'unsupported' : 'off';
    return 'A point.';
  };
  const result = await advance(newSession(debate(), { topic: 'Cars', rounds: 1, roleThinking: { pro: 'high', con: 'high' } }), {
    ask, thinkingUsed: () => current,
  });
  expect(roleIds.slice(0, 2)).toEqual(['pro', 'con']);
  expect(roleIds.at(-1)).toBe('judge');
  expect(result.turns.find((turn) => turn.role === 'pro')?.thinking).toBe('applied');
  expect(result.turns.find((turn) => turn.role === 'con')?.thinking).toBe('unsupported');
  expect(result.turns.find((turn) => turn.role === 'judge')?.thinking).toBe('off');
});

it('shows each side only its own research sources in its prompt', async () => {
  const prompts: Record<string, string> = {};
  const ask: Ask = async (system, user) => {
    const name = /You are (Pro|Con|Judge)\./.exec(system)?.[1] ?? 'Other';
    prompts[name] = user;
    return `${name} speaks.`;
  };
  const session = {
    ...newSession(debate(), { topic: 'Cars', rounds: 1, research: true }),
    researchSources: {
      pro: [{ title: 'Pro-only source', snippet: 'Pro snippet', query: 'q1', retrievedAt: 1, url: 'https://pro.example' }],
      con: [{ title: 'Con-only source', snippet: 'Con snippet', query: 'q2', retrievedAt: 1, url: 'https://con.example' }],
    },
  };
  await advance(session, { ask });
  expect(prompts.Pro).toContain('Pro-only source');
  expect(prompts.Pro).not.toContain('Con-only source');
  expect(prompts.Con).toContain('Con-only source');
  expect(prompts.Con).not.toContain('Pro-only source');
  expect(prompts.Pro).toContain('cite as [1]');
});
