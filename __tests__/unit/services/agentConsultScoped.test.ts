import { buildScopedConsultPrompt, consultSpecialist, fitSourcesToBudget, runScopedConsult } from '../../../src/services/agentConsult';
import type { Agent } from '../../../src/stores/agentStore';

const specialist = (over: Partial<Agent> = {}): Agent => ({
  id: 'accountant', name: 'Accountant', description: 'Business accountant for tax and bookkeeping', systemPrompt: 'You are the business accountant.', skills: ['bank-reconciliation'],
  memories: ['SECRET unrelated client note'], enabledTools: ['calculator', 'search_knowledge_base', 'manage_document'], createdAt: '', updatedAt: '', ...over,
});
const asker = (): Agent => ({
  id: 'phone-assistant', name: 'Shelly', description: 'Assistant', systemPrompt: 'You are the assistant.', createdAt: '', updatedAt: '',
});

describe('scoped specialist consult jobs (AG07, AG18)', () => {
  it('fits sources into the budget, cuts long text, caps the source count and clamps tiny budgets', () => {
    const long = 'x'.repeat(900);
    const tiny = fitSourcesToBudget([long], 10);
    expect(tiny.charsUsed).toBeLessThanOrEqual(500); // minimum budget is 500 characters
    expect(tiny.truncated).toBe(true);
    expect(tiny.sources[0].text).toContain('[cut to fit the source budget]');
    expect(tiny.sources[0].text.length).toBeLessThanOrEqual(500);
    const many = fitSourcesToBudget(Array.from({ length: 9 }, (_, i) => ({ name: `doc${i}`, text: `fact ${i}` })), 5000);
    expect(many.sources).toHaveLength(6);
    expect(many.truncated).toBe(true);
    const normalized = fitSourcesToBudget([{ name: 'Policy.md', text: '  spaced   words  ', kind: 'project-document' }], 5000);
    expect(normalized.sources).toEqual([{ name: 'Policy.md', text: 'spaced words', kind: 'project-document' }]);
  });

  it('builds a prompt with only the question and scoped sources and states the limits', () => {
    const prompt = buildScopedConsultPrompt({
      specialistPrompt: 'SPECIALIST PROMPT', question: 'Can I deduct this?',
      sources: [{ name: 'Tax policy.md', text: 'Home office must be dedicated.', kind: 'project-document' }], budgetChars: 2000,
    });
    expect(prompt.system).toContain('SPECIALIST PROMPT');
    expect(prompt.system).toContain('SCOPED CONSULT JOB');
    expect(prompt.system).toContain('no personal memories and no tools');
    expect(prompt.system).toContain('up to 2000 characters');
    expect(prompt.user).toBe('Question: Can I deduct this?\n\nScoped sources:\n[1] Tax policy.md:\nHome office must be dedicated.');
  });

  it('asks the person first, gives the specialist the question and scoped sources, and excludes unrelated memories', async () => {
    const confirmations: Array<{ title: string; message: string }> = [];
    const asked: Array<{ system: string; user: string }> = [];
    const out = await runScopedConsult(
      { question: 'Can I deduct my home office on my taxes?', agent: 'Accountant', mode: 'research', budgetChars: 3000 },
      undefined,
      {
        agents: [asker(), specialist()], activeAgentId: 'phone-assistant', projectId: 'acc-project',
        projectSources: [{ name: 'Tax policy.md', text: 'Home office must be dedicated and used regularly.', kind: 'project-document' }],
        confirmChoice: async (title, message) => { confirmations.push({ title, message }); return true; },
        ask: async (system, user) => { asked.push({ system, user }); return 'Yes, if the space is dedicated [1].'; },
      },
    );
    expect(confirmations).toHaveLength(1);
    expect(confirmations[0].title).toBe('Ask Accountant to research?');
    expect(confirmations[0].message).toContain('Scoped job');
    expect(confirmations[0].message).toContain('Tax policy.md');
    expect(confirmations[0].message).toContain('No unrelated memories');
    expect(confirmations[0].message).toContain('Network access: none');
    expect(asked).toHaveLength(1);
    expect(asked[0].system).toContain('You are the business accountant.');
    expect(asked[0].system).toContain('SCOPED CONSULT JOB');
    expect(asked[0].user).toContain('Home office must be dedicated');
    expect(asked[0].user).not.toContain('SECRET unrelated client note');
    expect(asked[0].system).not.toContain('SECRET unrelated client note');
    expect(out).toContain('Asked Accountant to research scoped sources (1: Tax policy.md;');
    expect(out).toContain('Yes, if the space is dedicated [1].');
  });

  it('does not call the specialist when the person declines', async () => {
    let called = false;
    const out = await runScopedConsult(
      { question: 'Can I deduct my home office on my taxes?', agent: 'Accountant' },
      undefined,
      {
        agents: [asker(), specialist()], activeAgentId: 'phone-assistant', projectId: 'p',
        projectSources: [{ name: 'Tax policy.md', text: 'Rule' }],
        confirmChoice: async () => false, ask: async () => { called = true; return 'no'; },
      },
    );
    expect(called).toBe(false);
    expect(out).toContain('did not want to ask Accountant');
  });

  it('returns a truthful message when no scoped source exists and notes network requests', async () => {
    let consent = '';
    const noSources = await runScopedConsult(
      { question: 'Can I deduct my home office on my taxes?', agent: 'Accountant' },
      undefined,
      {
        agents: [asker(), specialist()], activeAgentId: 'phone-assistant', projectId: null, projectSources: [],
        confirmChoice: async (_t, message) => { consent = message; return true; }, ask: async () => 'never',
      },
    );
    expect(consent).toContain('none');
    expect(noSources).toContain('no scoped sources to research');

    await runScopedConsult(
      { question: 'Can I deduct my home office on my taxes?', agent: 'Accountant', network: true },
      undefined,
      {
        agents: [asker(), specialist()], activeAgentId: 'phone-assistant', projectId: null,
        projectSources: [{ name: 'Local note', text: 'Local only' }],
        confirmChoice: async (_t, message) => { consent = message; return false; }, ask: async () => 'never',
      },
    );
    expect(consent).toContain('Network access: asked for, but this one-turn job has no network tool.');
  });

  it('accepts provided sources, marks missing parameters and still requires research mode to route through the scoped job', async () => {
    const asked: string[] = [];
    const out = await runScopedConsult(
      { question: 'Can I deduct my home office on my taxes?', agent: 'Accountant', sources: ['Provided note: dedicated space rule'] },
      undefined,
      {
        agents: [asker(), specialist()], activeAgentId: 'phone-assistant', projectId: null, projectSources: [],
        confirmChoice: async () => true, ask: async (_s, user) => { asked.push(user); return 'Answer from source.'; },
      },
    );
    expect(asked[0]).toContain('Source 1');
    expect(asked[0]).toContain('dedicated space rule');
    expect(out).toContain('Answer from source.');
    await expect(consultSpecialist({ question: '   ', mode: 'research' })).rejects.toThrow('Missing required parameter: question');
  });

  it('cancels before the question is asked when the turn is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    let called = false;
    await expect(runScopedConsult(
      { question: 'Can I deduct my home office on my taxes?', agent: 'Accountant' },
      controller.signal,
      {
        agents: [asker(), specialist()], activeAgentId: 'phone-assistant', projectId: null,
        projectSources: [{ name: 'Tax policy.md', text: 'Rule' }],
        confirmChoice: async () => true, ask: async () => { called = true; return 'x'; },
      },
    )).rejects.toThrow('cancelled before it was asked');
    expect(called).toBe(false);
  });
});
