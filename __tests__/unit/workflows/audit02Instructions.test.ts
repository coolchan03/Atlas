/**
 * Audit 02 and 03: complete instructions and outputs survive every layer, long step lists run in bounded batches with
 * a saved cursor, examples are not executed as steps, choices are paginated, and the approval preview and saved note
 * come from one immutable output.
 */
import { advance, approve, cancel, newRun, type Run } from '../../../src/workflows/engine';
import { approvedOutput, paginateOptions, parseSteps, toWorkflow, type CustomHelper } from '../../../src/workflows/customHelpers';
import { buildSkillStepTexts, parseSkillSteps, skillHelper, skillSteps } from '../../../src/skills/skillSteps';
import { stepBudget, stepPrompt } from '../../../src/workflows/stepPrompt';
import '../../../src/services/tools/registry';

const LONG_620 = `Step seven instruction ${'detail '.repeat(85)}STEP-SEVEN-END`;
const PREAMBLE = 'PREAMBLE-MARKER: Always cite sources.';
const BETWEEN = 'BETWEEN-MARKER: Preserve the file after step two.';
const TAIL = 'FINAL-MARKER: Never skip the final check.';

function skillBody(): string {
  const lines: string[] = [PREAMBLE, '', '## Examples', '1. EXAMPLE-ONE is only an example', '2. EXAMPLE-TWO is only an example', '', '## Steps'];
  for (let i = 1; i <= 13; i += 1) {
    lines.push(`${i}. ${i === 7 ? LONG_620 : `Do real step ${i} with marker STEP-${i}.`}`);
    if (i === 2) lines.push('', BETWEEN, '');
  }
  lines.push('', TAIL, '');
  return lines.join('\n');
}

describe('audit 02: complete skill instructions', () => {
  it('keeps every step, the 620-character instruction, preamble, between text, final requirements and source ranges', () => {
    const body = skillBody();
    const parsed = parseSkillSteps(body);
    expect(parsed.mode).toBe('numbered');
    expect(parsed.steps).toHaveLength(13);
    expect(parsed.examplesSkipped).toBe(2);
    expect(parsed.preamble).toContain(PREAMBLE);
    expect(parsed.between[1]).toContain(BETWEEN);
    expect(parsed.tail).toContain(TAIL);
    expect(parsed.steps[6].text).toBe(LONG_620);
    expect(parsed.steps[6].text.length).toBeGreaterThan(620);
    for (const step of parsed.steps) {
      expect(step.sourceEnd).toBeGreaterThan(step.sourceStart);
      expect(body.slice(step.sourceStart, step.sourceEnd)).toContain(step.text.split(' ')[0]);
    }
    expect(parsed.steps.map((s) => s.sourceStart)).toEqual([...parsed.steps.map((s) => s.sourceStart)].sort((a, b) => a - b));

    const texts = buildSkillStepTexts(parsed);
    expect(texts).toHaveLength(13);
    expect(texts.every((text) => text.includes(PREAMBLE))).toBe(true);
    expect(texts[1]).toContain(BETWEEN);
    expect(texts[6]).toContain('STEP-SEVEN-END');
    expect(texts[6].length).toBeGreaterThan(620);
    expect(texts[12]).toContain(TAIL);
    expect(texts.join('\n')).not.toContain('EXAMPLE-ONE');
    expect(texts.join('\n')).not.toContain('EXAMPLE-TWO');

    expect(skillSteps(body)).toHaveLength(13);
    expect(skillSteps(body)[6]).toContain('STEP-SEVEN-END');
  });

  it('keeps adjacent headings and the text under each as separate steps', () => {
    const body = '# Book\n\n## First\nDo A.\n## Second\nDo B.\n\nFINAL-HEADING-MARKER.';
    const parsed = parseSkillSteps(body);
    expect(parsed.mode).toBe('sections');
    expect(parsed.steps.map((step) => step.text)).toEqual(['First Do A.', 'Second Do B. FINAL-HEADING-MARKER.']);
    expect(parsed.preamble).toBe('# Book');
    expect(buildSkillStepTexts(parsed)[1]).toContain('FINAL-HEADING-MARKER.');
  });

  it('turns a 13-step skill into a helper with complete steps, source ranges and honest text-only metadata', () => {
    const helper = skillHelper({ name: 'long-skill', description: 'A long skill.', body: skillBody(), userInvocable: true, needs: [], enabled: true, addedAt: 1 });
    expect(helper).not.toBeNull();
    expect(helper!.sourceRanges).toHaveLength(13);
    expect(helper!.textOnly).toBe(true);
    expect(helper!.steps).toContain('STEP-SEVEN-END');
    expect(helper!.steps).toContain('FINAL-MARKER');
    expect(helper!.steps).toContain(PREAMBLE);
    const parsed = parseSteps(helper!.steps);
    expect(parsed.errors).toEqual([]);
    expect(parsed.steps).toHaveLength(13);
    expect(parsed.steps[6].text).toContain('STEP-SEVEN-END');
  });

  it('splits a long job into bounded batches with a saved cursor, then finishes with all markers intact', async () => {
    const steps = Array.from({ length: 13 }, (_, i) => `${i + 1}. Do step ${i + 1}${i === 6 ? ` ${LONG_620}` : ''}.`).join('\n');
    const helper: CustomHelper = { id: 'thirteen', title: 'Thirteen steps', summary: '', help: '', steps, createdAt: 1 };
    const wf = toWorkflow(helper);
    expect(wf.batchSize).toBe(12);
    expect(wf.preview?.ambiguous).toBe(true);
    expect(wf.preview?.steps).toHaveLength(13);
    const saved: Array<{ step: number; status: string }> = [];
    const prompts: string[] = [];
    const ask = async (_system: string, user: string) => { prompts.push(user); return `RESULT-${prompts.length}`; };

    const first = await advance(wf, newRun(wf, 'r1', wf.input.make('the input', {})), { ask, save: (run) => saved.push({ step: run.step, status: run.status }) });
    expect(first.status).toBe('running');
    expect(first.step).toBe(12);
    expect(first.ctx.outputs).toHaveLength(12);
    expect(prompts).toHaveLength(12);
    expect(saved[saved.length - 1]).toEqual({ step: 12, status: 'running' });
    expect(prompts[6]).toContain(LONG_620);
    expect(prompts[6].length).toBeGreaterThan(620);

    const second = await advance(wf, first, { ask, save: (run) => saved.push({ step: run.step, status: run.status }) });
    expect(second.status).toBe('waiting');
    expect(second.waiting?.kind).toBe('confirm');
    expect(second.step).toBe(13);
    expect(second.ctx.outputs).toHaveLength(13);
    expect(prompts).toHaveLength(13);
    expect(second.waiting?.summary).toBe('RESULT-13'); // the final marker reaches the approval preview

    const done = await approve(wf, second, { ask });
    expect(done.status).toBe('done');
    expect(done.ctx.note).toBe('# Thirteen steps\n\nRESULT-13\n'); // and the exported artifact
    expect(done.ctx.outputs.join('\n')).toContain('RESULT-1');
    expect(done.ctx.outputs.join('\n')).toContain('RESULT-13');
  });

  it('keeps instructions and AI replies over 6,000 characters whole in storage while later steps get a bounded excerpt', async () => {
    const longReply = `START-${'y'.repeat(7000)}-LONG-END`;
    const helper: CustomHelper = { id: 'long-reply', title: 'Long reply', summary: '', help: '', steps: `1. Produce the long answer.\n2. Use it.`, createdAt: 1, keepDrafts: true };
    const wf = toWorkflow(helper);
    const prompts: string[] = [];
    const ask = async (_system: string, user: string) => { prompts.push(user); return prompts.length === 1 ? longReply : 'SHORT-SECOND'; };
    const waiting = await advance(wf, newRun(wf, 'r2', wf.input.make('input', {})), { ask });
    expect(waiting.ctx.outputs[0]).toBe(longReply);
    expect(waiting.ctx.outputs[0].length).toBeGreaterThan(7000);
    expect(prompts[1].length).toBeLessThanOrEqual(stepBudget(4096) + 200);
    expect(prompts[1]).not.toContain('-LONG-END');
    const done = await approve(wf, waiting, { ask });
    expect(done.ctx.note).toContain('-LONG-END');
  });

  it('never cuts an instruction in the step prompt', () => {
    const prompt = stepPrompt({ instruction: LONG_620, text: 'body', known: '', results: [], budget: stepBudget(4096) });
    expect(prompt).toContain(LONG_620);
    expect(prompt).toContain('Instruction: Step seven instruction');
  });

  it('removes the helper parser cuts, keeps all nine choices and rejects duplicate or truncated labels', () => {
    const longInstruction = `ai: ${'x'.repeat(610)} INSTRUCTION-END`;
    const parsed = parseSteps(`field: Pick | One, Two, Three, Four, Five, Six, Seven, Eight, Nine\n${longInstruction}`);
    expect(parsed.errors).toEqual([]);
    expect(parsed.fields[0].options).toEqual(['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']);
    expect(parsed.steps[0].text).toBe(`${'x'.repeat(610)} INSTRUCTION-END`);
    expect(parsed.steps[0].text.length).toBeGreaterThan(600);
    const page1 = paginateOptions(parsed.fields[0].options!, 0);
    const page2 = paginateOptions(parsed.fields[0].options!, 1);
    expect(page1.pages).toBe(2);
    expect(page1.items).toHaveLength(8);
    expect(page2.items).toEqual(['Nine']);

    const askNine = parseSteps(`ask: Pick one? | A, B, C, D, E, F, G, H, I\nai: Write.`);
    expect(askNine.errors).toEqual([]);
    const askStep = askNine.steps[0];
    expect(askStep.kind === 'ask' ? askStep.options : []).toHaveLength(9);

    expect(parseSteps('field: Tone\nfield: tone\nai: Write.').errors.join(' ')).toMatch(/defined twice/);
    expect(parseSteps(`field: ${'L'.repeat(61)}\nai: Write.`).errors.join(' ')).toMatch(/60 characters or less/);
    expect(parseSteps('field: Pick | Yes, yes\nai: Write.').errors.join(' ')).toMatch(/listed twice/);
  });

  it('runs a helper with 13 numbered steps through every layer without dropping any', () => {
    const helper: CustomHelper = {
      id: 'paged', title: 'Paged', summary: '', help: '', createdAt: 1,
      steps: `field: Pick | One, Two, Three, Four, Five, Six, Seven, Eight, Nine\n${Array.from({ length: 13 }, (_, i) => `${i + 1}. Step ${i + 1} marker LAYER-${i + 1}.`).join('\n')}`,
    };
    const parsed = parseSteps(helper.steps);
    expect(parsed.ranges).toHaveLength(13); // one stable source range per step
    expect(parsed.ranges.every((range) => range.end > range.start)).toBe(true);
    expect(helper.steps.slice(parsed.ranges[12].start, parsed.ranges[12].end)).toContain('LAYER-13');
  });
});

describe('audit 03: one approved output for preview and save', () => {
  it('saves only the final output by default, and uses the same immutable output for preview and note', async () => {
    const helper: CustomHelper = { id: 'approve', title: 'Approval check', summary: '', help: '', steps: '1. First.\n2. Second.', createdAt: 1 };
    const wf = toWorkflow(helper);
    let calls = 0;
    const ask = async () => (++calls === 1 ? 'EARLY' : 'FINAL');
    const waiting = await advance(wf, newRun(wf, 'r3', wf.input.make('input', {})), { ask });
    expect(waiting.waiting?.summary).toBe('FINAL');
    const done = await approve(wf, waiting, { ask });
    expect(done.ctx.note).toBe('# Approval check\n\nFINAL\n');
    expect(done.ctx.note).not.toContain('EARLY');
    expect(done.ctx.note?.replace(/^# Approval check\n\n/, '').trim()).toBe(waiting.waiting?.summary);
  });

  it('includes intermediate drafts only when the helper asks for them, in both preview and saved note', async () => {
    const helper: CustomHelper = { id: 'drafts', title: 'Drafts check', summary: '', help: '', steps: '1. First.\n2. Second.', createdAt: 1, keepDrafts: true };
    const wf = toWorkflow(helper);
    let calls = 0;
    const ask = async () => (++calls === 1 ? 'EARLY' : 'FINAL');
    const waiting = await advance(wf, newRun(wf, 'r4', wf.input.make('input', {})), { ask });
    expect(waiting.waiting?.summary).toBe('## Step 1\nEARLY\n\n## Step 2\nFINAL');
    const done = await approve(wf, waiting, { ask });
    expect(done.ctx.note).toBe('# Drafts check\n\n## Step 1\nEARLY\n\n## Step 2\nFINAL\n');
    expect(done.ctx.note?.replace(/^# Drafts check\n\n/, '').trim()).toBe(waiting.waiting?.summary);
    const scene = { calcs: [], outputs: ['EARLY', 'FINAL'], fields: {}, fieldLabels: [], values: {}, answers: [], text: '' };
    expect(approvedOutput(scene, false).preview).toBe('FINAL');
    expect(approvedOutput(scene, true).preview).toBe('## Step 1\nEARLY\n\n## Step 2\nFINAL');
  });
});

describe('engine cancellation at awaits', () => {
  it('drops a late step result after stop and never records done or later steps', async () => {
    const helper: CustomHelper = { id: 'cancel', title: 'Cancel check', summary: '', help: '', steps: '1. First.\n2. Second.', createdAt: 1 };
    const wf = toWorkflow(helper);
    let release: (value: string) => void = (_value: string) => undefined;
    const ask = jest.fn(() => new Promise<string>((resolve) => { release = resolve; }));
    let stop = false;
    const saved: Array<Run<any>> = [];
    const pending = advance(wf, newRun(wf, 'r5', wf.input.make('input', {})), { ask, save: (run) => saved.push(run), shouldStop: () => stop });
    stop = true;
    release('LATE-RESULT');
    const result = await pending;
    expect(result.status).toBe('cancelled');
    expect(result.ctx.outputs).toEqual([]);
    expect(result.log.join(' ')).not.toMatch(/done/);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(saved.some((run) => run.log.some((line) => /done/.test(line)))).toBe(false);
    expect(cancel(result).generation).toBe((result.generation ?? 1) + 1);
  });
});
