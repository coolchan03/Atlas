/**
 * A second look at the Therapist's reply: after a longer reply a second model call checks it, and a reply with a real problem is
 * rewritten once and says so. Real chat and agent stores; the model is the only fake (it answers each question from a script).
 */
import { applySecondLook, parseCheck, revisedNote } from '../../src/services/otherSideCheck';
import { useAgentStore } from '../../src/stores/agentStore';
import { useChatStore } from '../../src/stores/chatStore';

const STORY = 'My sister and I had a big argument last night about who should host Thanksgiving. I told her she never helps with anything and she hung up on me. I felt really hurt and I do not know how to fix it.';
const REPLY = 'That sounds painful, and I can see why being hung up on stung when you were already feeling unsupported. Your sister was clearly just trying to avoid doing any work, and she does not care how you feel. I would stop calling her until she apologises, and you should not host anything this year.';
const FIXED = 'That sounds painful, and I can see why being hung up on stung when you were already feeling unsupported. It is possible she heard "you never help" as a verdict on everything she does, and hung up because it felt like too much in the moment. Next time, you could start with one specific thing you would like help with and ask how she sees it.';

function conversation(agentId: string | undefined, messages: Array<{ role: 'user' | 'assistant'; content: string }>): string {
  const chat = useChatStore.getState();
  const id = chat.createConversation('model-1', 'Talk');
  useChatStore.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, agentId } : c)) }));
  for (const m of messages) chat.addMessage(id, m);
  return id;
}
const last = (id: string) => { const m = useChatStore.getState().conversations.find((c) => c.id === id)!.messages; return m[m.length - 1]; };
const scripted = (check: string, revised = FIXED) => { const calls: string[] = []; const ask = async (system: string) => { calls.push(system.startsWith('You review') ? 'check' : 'revise'); return system.startsWith('You review') ? check : revised; }; return { ask, calls }; };

beforeEach(() => { useChatStore.setState({ conversations: [] }); useAgentStore.getState().updateAgent('counselor', { secondLook: undefined }); });

describe('the second look at a Therapist reply', () => {
  it('rewrites a reply that states what the sister thought as a fact and tells the person to cut her off, and says it did', async () => {
    const id = conversation('counselor', [{ role: 'user', content: STORY }, { role: 'assistant', content: REPLY }]);
    const { ask, calls } = scripted('FIX: states what the sister thought as a fact; tells the person to stop contact');
    expect(await applySecondLook(id, ask)).toBe(true);
    expect(calls).toEqual(['check', 'revise']);
    expect(last(id).content).toBe(`${FIXED}\n\n_Revised after a second look: states what the sister thought as a fact; tells the person to stop contact._`);
  });

  it('leaves a reply alone when the check says OK, and when the rewrite is unusable', async () => {
    const id = conversation('counselor', [{ role: 'user', content: STORY }, { role: 'assistant', content: REPLY }]);
    const ok = scripted('OK');
    expect(await applySecondLook(id, ok.ask)).toBe(false);
    expect(ok.calls).toEqual(['check']);
    expect(last(id).content).toBe(REPLY);
    const bad = scripted('FIX: states a thought as a fact', 'FIX');
    expect(await applySecondLook(id, bad.ask)).toBe(false);
    expect(last(id).content).toBe(REPLY);
    const muddled = scripted('I am not sure what to say here.');
    expect(await applySecondLook(id, muddled.ask)).toBe(false); // no usable verdict: nothing is touched
    expect(muddled.calls).toEqual(['check']);
  });

  it('asks nothing for another agent, when the Therapist\'s switch is off, or for a short message', async () => {
    const other = conversation('writer', [{ role: 'user', content: STORY }, { role: 'assistant', content: REPLY }]);
    const none = scripted('FIX: anything');
    expect(await applySecondLook(other, none.ask)).toBe(false);
    const short = conversation('counselor', [{ role: 'user', content: 'Rough day.' }, { role: 'assistant', content: REPLY }]);
    expect(await applySecondLook(short, none.ask)).toBe(false);
    const off = conversation('counselor', [{ role: 'user', content: STORY }, { role: 'assistant', content: REPLY }]);
    useAgentStore.getState().updateAgent('counselor', { secondLook: false });
    expect(await applySecondLook(off, none.ask)).toBe(false);
    expect(none.calls).toEqual([]);
    expect(last(off).content).toBe(REPLY);
  });

  it('drops its result when a newer message arrived while it was checking', async () => {
    const id = conversation('counselor', [{ role: 'user', content: STORY }, { role: 'assistant', content: REPLY }]);
    let checked = false;
    const ask = async (system: string) => { if (system.startsWith('You review')) { checked = true; useChatStore.getState().addMessage(id, { role: 'user', content: 'Thanks. One more thing, she also texted me this morning.' }); return 'FIX: states a thought as a fact'; } return FIXED; };
    expect(await applySecondLook(id, ask)).toBe(false);
    expect(checked).toBe(true); // it did look, and then dropped the result
    expect(useChatStore.getState().conversations.find((c) => c.id === id)!.messages.some((m) => m.content.includes('Revised after a second look'))).toBe(false);
  });

  it('reads the check reply: OK, a list of problems, or nothing usable', () => {
    expect(parseCheck('OK')).toEqual([]);
    expect(parseCheck('FIX: blames the person; states a thought as a fact')).toEqual(['blames the person', 'states a thought as a fact']);
    expect(parseCheck('Looks fine to me, maybe')).toEqual([]);
  });
});

it('keeps the "revised" note out of what is sent back to the model on later turns', () => {
  const { stripRevisedNote } = require('../../src/services/otherSideCheck');
  expect(stripRevisedNote(`${FIXED}\n\n${revisedNote(['blames the person for the abuse'])}`)).toBe(FIXED);
  expect(stripRevisedNote(REPLY)).toBe(REPLY);
});
