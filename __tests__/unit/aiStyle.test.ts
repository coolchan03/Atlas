import { aiStyleNote, NO_IDLE_QUESTIONS, BE_HONEST, HUMAN_WRITING } from '../../src/services/aiStyle';

describe('aiStyleNote follow-up questions', () => {
  it('tells the model not to end with idle questions when nothing is chosen', () => {
    expect(aiStyleNote(undefined)).toContain(NO_IDLE_QUESTIONS);
    expect(aiStyleNote({})).toContain(NO_IDLE_QUESTIONS);
  });
  it('allows a follow-up only when the user turned them on', () => {
    const on = aiStyleNote({ followUps: true });
    expect(on).toContain('follow-up question when it would help');
    expect(on).not.toContain(NO_IDLE_QUESTIONS);
  });
  it('never asks when the user said never', () => {
    expect(aiStyleNote({ followUps: false })).toContain('Never end with a follow-up question');
  });
  it('keeps the other style rules and standing instructions', () => {
    const note = aiStyleNote({ length: 'brief', custom: 'Use metric units.' });
    expect(note).toContain('Keep answers short');
    expect(note).toContain('Use metric units.');
  });
  it('always tells the model not to invent facts', () => {
    expect(aiStyleNote(undefined)).toContain(BE_HONEST);
    expect(aiStyleNote({ tone: 'formal', followUps: true })).toContain(BE_HONEST);
  });
});

describe('writing like a person', () => {
  it('is on by default, keeps the facts rule, and can be turned off', () => {
    expect(aiStyleNote(undefined)).toContain(HUMAN_WRITING);
    expect(aiStyleNote({})).toContain(HUMAN_WRITING);
    expect(aiStyleNote({ humanWriting: true })).toContain(HUMAN_WRITING);
    const off = aiStyleNote({ humanWriting: false });
    expect(off).not.toContain(HUMAN_WRITING);
    expect(off).toContain(BE_HONEST);
  });
  it('says what to avoid in a way a small model can follow, and never allows changing a fact', () => {
    expect(HUMAN_WRITING).toMatch(/Keep every fact, name, number and date/);
    expect(HUMAN_WRITING).toMatch(/not just X but Y/);
    expect(HUMAN_WRITING).toMatch(/Code, tables and forms keep the format they need/);
    expect(HUMAN_WRITING.length).toBeLessThan(1000); // a short rule: it is in every prompt
  });
});
