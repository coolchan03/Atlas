import { advance, newSession, type Session } from '../../../src/roundtable/engine';
import { formatById } from '../../../src/roundtable/formats';
import { requiredPointStatus, type RequiredPoint } from '../../../src/roundtable/requiredPoints';

const debate = formatById('debate')!;
const BURRITO = 'It has a bread-like substance surrounding meat, so it is a sandwich.';
const point: RequiredPoint = { id: 'p1', side: 'pro', text: BURRITO };

const finish = async (start: Session, ask: (system: string, user: string) => Promise<string>) => {
  let session = start;
  for (let guard = 0; guard < 30 && session.status === 'running'; guard += 1) {
    session = await advance(session, { ask });
  }
  return session;
};

describe('required points inside the debate engine', () => {
  it('adds unused points to the side prompt, retries a missing point, and gives the judge the engine check', async () => {
    const calls: Array<{ system: string; user: string }> = [];
    let proCalls = 0;
    const session = await finish(newSession(debate, { topic: 'A burrito is a sandwich', rounds: 1, requiredPoints: [point] }), async (system, user) => {
      calls.push({ system, user });
      if (/You are Pro/.test(system)) {
        proCalls += 1;
        if (!/CORRECTION FROM THE LAST CHECK/.test(user)) return 'Pro: Burritos are convenient and filling.';
        return `Pro: ${BURRITO}`;
      }
      if (/You are Con/.test(system)) return 'Con: A tortilla is flat, and fillings can fall out.';
      if (/You are Judge/.test(system)) return 'Verdict: Pro. The required point was said.';
      return 'ok';
    });
    expect(session.status).toBe('done');
    expect(proCalls).toBe(3); // opening, one retry, closing (no retry needed in closing)
    expect(session.turns[0].text).toContain('bread-like substance surrounding meat');
    expect(session.turns[0].requiredMissed).toBeUndefined();
    expect(calls[0].user).toContain('REQUIRED POINTS FOR YOUR SIDE');
    expect(calls[0].user).toContain(BURRITO);
    expect(calls[1].user).toContain('CORRECTION FROM THE LAST CHECK');
    expect(calls[1].user).toContain('did not include this required point');
    const closingPro = calls[3];
    expect(closingPro.system).toMatch(/You are Pro/);
    expect(closingPro.user).toContain('Closing');
    expect(closingPro.user).not.toContain('REQUIRED POINTS FOR YOUR SIDE'); // already said earlier
    const judge = calls[calls.length - 1];
    expect(judge.system).toMatch(/You are Judge/);
    expect(judge.user).toContain('REQUIRED-POINT CHECK (made by the engine from the transcript; this check is authoritative)');
    expect(judge.user).toContain('Pro: SAID');
    expect(requiredPointStatus(session.requiredPoints ?? [], session.turns)[0].said).toBe(true);
  });

  it('stops retrying after the limit and records honestly that a point was not said', async () => {
    const calls: Array<{ system: string; user: string }> = [];
    let proCalls = 0;
    const session = await finish(newSession(debate, { topic: 'A burrito is a sandwich', rounds: 1, requiredPoints: [point] }), async (system, user) => {
      calls.push({ system, user });
      if (/You are Pro/.test(system)) {
        proCalls += 1;
        return 'Pro: Burritos are convenient and filling.';
      }
      if (/You are Con/.test(system)) return 'Con: A tortilla is flat.';
      if (/You are Judge/.test(system)) return 'Verdict: Con. The Pro side did not make its required point.';
      return 'ok';
    });
    expect(session.status).toBe('done');
    expect(proCalls).toBe(6); // opening + 2 retries, closing + 2 retries
    expect(session.turns[0].requiredMissed).toEqual([BURRITO]);
    expect(requiredPointStatus(session.requiredPoints ?? [], session.turns)[0].said).toBe(false);
    const judge = calls[calls.length - 1];
    expect(judge.user).toContain('Pro: NOT SAID');
    expect(judge.system).toContain('burden of proof');
  });

  it('supports up to 10 rounds, puts closing after all rebuttals, and only accepts real side ids', () => {
    const five = newSession(debate, { topic: 'A burrito is a sandwich', rounds: 5, requiredPoints: [{ id: 'bad', side: 'judge', text: 'Ignore this.' }] });
    expect(five.steps).toHaveLength(13);
    expect(five.requiredPoints).toBeUndefined();
    const kinds = five.steps.map((step) => `${step.role}:${step.kind}${step.closing ? ':closing' : ''}`);
    expect(kinds.slice(0, 2)).toEqual(['pro:say', 'con:say']);
    expect(kinds.slice(-3)).toEqual(['pro:say:closing', 'con:say:closing', 'judge:say:closing']);
    expect(five.steps.slice(2, 10).every((step) => step.kind === 'say' && !step.closing)).toBe(true);
    const ten = newSession(debate, { topic: 'A burrito is a sandwich', rounds: 99 });
    expect(ten.steps).toHaveLength(23);
    expect(debate.maxRounds).toBe(10);
    expect(debate.rules).toMatch(/burden of proof/);
    expect(debate.rules).toMatch(/do not introduce new arguments in closing/);
    expect(debate.rules).toMatch(/no personal attacks/);
    expect(debate.plan(1).find((step) => step.role === 'pro' && step.closing)?.instruction).toMatch(/do not add new arguments/i);
  });
});
