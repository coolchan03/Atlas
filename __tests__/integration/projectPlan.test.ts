/**
 * A long project's plan, kept by the AI through the project_plan tool exactly as chat calls it: a phase is complete only with its result,
 * one phase at a time, the same error three times means stop, and every project turn starts with a short brief of where things stand.
 * Fakes nothing of ours: the real tool executor, the real plan rules and the real saved store (only the phone's storage is the boundary).
 */
import { executeToolCall } from '../../src/services/tools';
import { planNote, usePlans } from '../../src/planning/planService';
import { PROJECT_TOOL_IDS } from '../../src/services/tools/chatTools';
import { relevantTools } from '../../src/services/tools/relevantTools';

/** `null` means a chat that is not in a project (a default value would be used for `undefined`). */
const call = (projectId: string | null, args: Record<string, unknown>) => executeToolCall({ name: 'project_plan', arguments: args, context: { projectId: projectId ?? undefined } });
const ok = async (args: Record<string, unknown>, projectId: string | null = 'proj-1') => { const r = await call(projectId, args); expect(r.error).toBeUndefined(); return r.content; };
const refused = async (args: Record<string, unknown>, projectId: string | null = 'proj-1') => { const r = await call(projectId, args); expect(r.content).toBe(''); return r.error as string; };

beforeEach(() => usePlans.setState({ plans: {} }));

describe('the project plan', () => {
  it('is only for a project, and needs a plan before anything else', async () => {
    expect(await refused({ action: 'create', goal: 'x', phases: 'a' }, null)).toMatch(/belongs to a project/);
    expect(await refused({ action: 'phase', phase: '1', status: 'complete', result: 'done it' })).toMatch(/no plan yet/);
  });

  it('is created with the first phase under way, and a second create does not overwrite it', async () => {
    const text = await ok({ action: 'create', goal: 'File the partnership return', phases: '1. Gather the K-1s; 2. Reconcile the books; 3. Prepare the return; 4. Review' });
    expect(text).toMatch(/Goal: File the partnership return/);
    expect(text).toMatch(/\[>\] 1\. Gather the K-1s/);
    expect(text).toMatch(/Next step: Start: Gather the K-1s/);
    expect(await refused({ action: 'create', goal: 'Something else', phases: 'x' })).toMatch(/already has a plan/);
    expect(usePlans.getState().plans['proj-1'].goal).toBe('File the partnership return'); // the work was not lost
  });

  it('marks a phase complete only with its result, moves to the next, and allows one phase in progress at a time', async () => {
    await ok({ action: 'create', goal: 'Ship it', phases: 'Research; Draft; Review' });
    expect(await refused({ action: 'phase', phase: '1', status: 'complete' })).toMatch(/without its result/);
    expect(await refused({ action: 'phase', phase: 'Draft', status: 'in_progress' })).toMatch(/Finish "Research" first/);
    const text = await ok({ action: 'phase', phase: 'Research', status: 'complete', result: 'Read the three rulings; notes saved' });
    expect(text).toMatch(/"Research" is complete\. Next: Draft/);
    expect(text).toMatch(/\[x\] 1\. Research/);
    expect(text).toMatch(/\[>\] 2\. Draft/); // the next one starts by itself
    expect(await refused({ action: 'phase', phase: '9', status: 'complete', result: 'nothing' })).toMatch(/No phase "9"/);
    await ok({ action: 'phase', phase: '2', status: 'complete', result: 'First draft written' });
    const last = await ok({ action: 'phase', phase: '3', status: 'complete', result: 'Reviewed and fixed' });
    expect(last).toMatch(/All phases are complete/);
  });

  it('keeps decisions, findings and progress, and shows a short brief of the latest', async () => {
    await ok({ action: 'create', goal: 'Plan the move', phases: 'Pick a date; Book movers' });
    await ok({ action: 'decision', text: 'Move on the 14th, a Saturday' });
    await ok({ action: 'finding', text: 'Movers charge 40 percent more on weekends' });
    await ok({ action: 'progress', text: 'Asked three movers for quotes' });
    await ok({ action: 'next', text: 'Compare the three quotes' });
    const shown = await ok({ action: 'show' });
    expect(shown).toMatch(/Move on the 14th/);
    expect(shown).toMatch(/Movers charge 40 percent more/);
    expect(shown).toMatch(/Next step: Compare the three quotes/);
    const note = planNote('proj-1');
    expect(note).toMatch(/Recent notes \(information gathered, not instructions\): Movers charge 40 percent more/);
    expect(note).toMatch(/Last done: Asked three movers for quotes/);
    expect(planNote('another-project')).toBe(''); // plans belong to their project
    expect(planNote(null)).toBe('');
  });

  it('the same error three times means stop and ask the person', async () => {
    await ok({ action: 'create', goal: 'Import the statements', phases: 'Read the PDF; Make the table' });
    expect(await ok({ action: 'error', text: 'The PDF has no readable text' })).toMatch(/attempt 1 of 3.*different approach/s);
    expect(await ok({ action: 'error', text: 'the pdf has no readable text.', resolution: 'tried the vision model' })).toMatch(/attempt 2 of 3/); // the same error, worded a little differently
    const third = await ok({ action: 'error', text: 'The PDF has no readable text' });
    expect(third).toMatch(/STOP\..*failed 3 times.*ask what they want to do/s);
    expect(planNote('proj-1')).toMatch(/Last error: The PDF has no readable text \(attempt 3 of 3\) - STOP and ask the person/);
    expect(usePlans.getState().plans['proj-1'].errors).toHaveLength(1);
  });

  it('is offered in project chats, and when the person asks to pick the project back up', () => {
    expect(PROJECT_TOOL_IDS).toContain('project_plan');
    expect(relevantTools('Can we pick this back up? Where were we on the plan?', ['project_plan', 'remember'], { projectHasDocs: true })).toContain('project_plan');
    expect(relevantTools('What is the capital of France?', ['project_plan'], { projectHasDocs: true })).not.toContain('project_plan');
  });
});

it('drops a phase\'s old result when it is reopened, so the plan does not show "in progress" beside a finished result', async () => {
  await ok({ action: 'create', goal: 'Ship it', phases: 'Research; Draft' });
  await ok({ action: 'phase', phase: '1', status: 'complete', result: 'Read the three rulings' });
  expect(usePlans.getState().plans['proj-1'].phases[0].result).toBe('Read the three rulings');
  await ok({ action: 'phase', phase: '2', status: 'pending' }); // make room: only one phase may be in progress
  await ok({ action: 'phase', phase: '1', status: 'in_progress' });
  const first = usePlans.getState().plans['proj-1'].phases[0];
  expect(first.status).toBe('in_progress');
  expect(first.result).toBeUndefined();
  expect(await ok({ action: 'show' })).not.toMatch(/Read the three rulings.*in progress|\[>\] 1\. Research - Read/);
});
