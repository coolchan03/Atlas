import { buildStarter, canStartBuilding, finalPlan } from '../../../src/roundtable/buildHandoff';
import type { Session } from '../../../src/roundtable/engine';

const session = (over: Partial<Session>): Session => ({
  id: 'rt-1', formatId: 'app-planning', topic: 'A tip calculator', notes: '', rounds: 1, turns: [], status: 'done',
  ...over,
} as Session);

describe('app planning hand-off to coding', () => {
  const turns = [
    { role: 'pm', name: 'Product manager', text: 'First version: split a bill.' },
    { role: 'pm', name: 'Product manager', text: 'secret note', hidden: true },
    { role: 'pm', name: 'Product manager', text: 'Plan:\n1. Make the screen\n2. Add the maths' },
  ];

  it('takes the last spoken turn as the plan', () => {
    expect(finalPlan(session({ turns }))).toBe('Plan:\n1. Make the screen\n2. Add the maths');
  });

  it('is offered only for a finished app planning room with a plan', () => {
    expect(canStartBuilding(session({ turns }))).toBe(true);
    expect(canStartBuilding(session({ turns, status: 'running' }))).toBe(false);
    expect(canStartBuilding(session({ turns, formatId: 'idea-stress' }))).toBe(false);
    expect(canStartBuilding(session({ turns: [] }))).toBe(false);
  });

  it('puts the topic and the plan in the first message', () => {
    const text = buildStarter(session({ turns }));
    expect(text).toContain('Build this app: A tip calculator');
    expect(text).toContain('2. Add the maths');
    expect(text).not.toContain('secret note');
  });
});
