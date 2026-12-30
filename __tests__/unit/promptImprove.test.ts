import {
  ACTIONS, DEFAULT_CUSTOM_IMAGE_PRESET, IMPROVE_PROMPT, ORGANIZE_PROMPT, normalizeImproveMode,
  shouldShowInlineImprove, countNonEmptyLines, buildImproveMessages, extractProtectedDetails,
  enforceProtectedDetails, parseImproveOutput, buildImproveProposal, findAmbiguities, isProposalStale,
  resolveImagePrompt, splitImagePrompt, customImagePreset, withCustomImagePreset,
} from '../../src/prompts/improvePrompt';
import {
  markAppliedImagePrompt, consumeAppliedImagePrompt, forgetAppliedImagePrompt, clearAppliedImagePrompts,
} from '../../src/prompts/appliedImagePrompts';
import {
  composerInputHeight, MIN_COMPOSER_INPUT_HEIGHT, MAX_COMPOSER_INPUT_HEIGHT,
} from '../../src/components/ChatInput/inputSizing';

describe('Improve prompt visibility', () => {
  it('keeps Better prompt first and adds Organize for AI, with the grammar-only command kept', () => {
    expect(ACTIONS[0].instruction).toBe(IMPROVE_PROMPT);
    const organize = ACTIONS.find((action) => action.id === 'organize');
    expect(organize).toMatchObject({ label: 'Organize for AI', instruction: ORGANIZE_PROMPT });
    expect(ORGANIZE_PROMPT).toMatch(/Goal, Inputs, Constraints, Output/);
    expect(ACTIONS.find((action) => action.id === 'grammar')?.label).toBe('Fix grammar & spelling');
    expect(ACTIONS.map((a) => a.id)).toEqual(expect.arrayContaining(['formal', 'friendly', 'confident', 'simple', 'shorter', 'longer']));
  });

  it('shows the inline shortcut only for a non-empty draft under Auto, Always or Menu only', () => {
    expect(shouldShowInlineImprove({ text: '   ', mode: 'always', imageMode: 'auto' })).toBe(false);
    expect(shouldShowInlineImprove({ text: 'hi', mode: 'always', imageMode: 'auto' })).toBe(true);
    expect(shouldShowInlineImprove({ text: 'x'.repeat(200), mode: 'menu', imageMode: 'force' })).toBe(false);
    expect(normalizeImproveMode('menu')).toBe('menu');
    expect(normalizeImproveMode('bogus')).toBe('auto');
  });

  it('Auto waits for 120 characters or two non-empty lines', () => {
    expect(countNonEmptyLines('one\n\n  \ntwo')).toBe(2);
    expect(shouldShowInlineImprove({ text: 'a'.repeat(119), mode: 'auto', imageMode: 'auto' })).toBe(false);
    expect(shouldShowInlineImprove({ text: 'a'.repeat(120), mode: 'auto', imageMode: 'auto' })).toBe(true);
    expect(shouldShowInlineImprove({ text: 'one line\nsecond line', mode: 'auto', imageMode: 'auto' })).toBe(true);
    expect(shouldShowInlineImprove({ text: 'first\n   ', mode: 'auto', imageMode: 'auto' })).toBe(false);
  });

  it('shows the inline shortcut for a short image prompt in forced image mode', () => {
    expect(shouldShowInlineImprove({ text: 'red fox', mode: 'auto', imageMode: 'auto' })).toBe(false);
    expect(shouldShowInlineImprove({ text: 'red fox', mode: 'auto', imageMode: 'force' })).toBe(true);
  });

  it('builds rewrite messages that forbid answering and keep the source text as data', () => {
    const messages = buildImproveMessages('Plan my week', 'organize');
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toContain(ORGANIZE_PROMPT);
    expect(messages[0].content).toMatch(/Do not answer/);
    expect(messages[0].content).toMatch(/file name/i);
    expect(messages[1]).toMatchObject({ role: 'user', content: 'Plan my week' });
  });
});

describe('Improve prompt keeps details', () => {
  const source = 'Summarize "exact words" from report.pdf under 12 kg, run `npm test`, no tables, never send an email.';

  it('extracts quotes, code, file names, measurements and limits', () => {
    const { exact, limits } = extractProtectedDetails(source);
    expect(exact).toEqual(expect.arrayContaining(['"exact words"', 'report.pdf', '12 kg', '`npm test`']));
    expect(limits).toEqual(expect.arrayContaining(['no tables', 'never send an email']));
  });

  it('keeps fenced code blocks whole', () => {
    const withCode = 'Fix this:\n```js\nconst a = 1;\n```\nand keep report.pdf.';
    expect(extractProtectedDetails(withCode).exact).toEqual(expect.arrayContaining(['```js\nconst a = 1;\n```', 'report.pdf']));
  });

  it('adds back dropped details and limits instead of losing them', () => {
    const clean = 'Summarize the file and keep it brief.';
    const enforced = enforceProtectedDetails(source, clean);
    expect(enforced.missingExact).toEqual(expect.arrayContaining(['"exact words"', 'report.pdf', '12 kg', '`npm test`']));
    expect(enforced.missingLimits).toEqual(expect.arrayContaining(['no tables', 'never send an email']));
    expect(enforced.text).toContain('Keep these details unchanged:');
    expect(enforced.text).toContain('"exact words"');
    expect(enforced.text).toContain('report.pdf');
    expect(enforced.text).toContain('12 kg');
    expect(enforced.text).toContain('Keep these limits:');
    expect(enforced.text).toContain('no tables');
    expect(enforced.text).toContain('never send an email');
  });

  it('does not add anything when the rewrite already kept every detail', () => {
    const kept = 'Summarize "exact words" from report.pdf under 12 kg, run `npm test`, no tables, never send an email.';
    const enforced = enforceProtectedDetails(source, kept);
    expect(enforced).toMatchObject({ text: kept, missingExact: [], missingLimits: [] });
  });

  it('accepts quoted words that kept their inside text without quote marks', () => {
    const enforced = enforceProtectedDetails('Say "exact words" now.', 'Say exact words now.');
    expect(enforced.missingExact).toEqual([]);
    expect(enforced.text).toBe('Say exact words now.');
  });

  it('falls back to the source when the model returns nothing', () => {
    expect(enforceProtectedDetails(source, '   ').text).toBe(source);
  });
});

describe('Improve prompt output and ambiguities', () => {
  it('strips thinking, outer quotes and splits the Ambiguities list', () => {
    const raw = '\u003cthink>plan\u003c/think>"Rewrite this request.\n\nAmbiguities:\n- Which city?\n- Which date?"';
    expect(parseImproveOutput(raw)).toEqual({
      text: 'Rewrite this request.',
      ambiguities: ['Which city?', 'Which date?'],
    });
  });

  it('cleans chatty lead-ins, wrapping code fences and bold Ambiguities labels', () => {
    expect(parseImproveOutput('Sure, here is a clearer version:\n\n"Fix the bug in app.ts."\n\n**Ambiguities:**\n- Which build?')).toEqual({
      text: 'Fix the bug in app.ts.',
      ambiguities: ['Which build?'],
    });
    expect(parseImproveOutput('```text\nRewrite this request.\n```')).toEqual({ text: 'Rewrite this request.', ambiguities: [] });
    const withCode = 'Fix this:\n```js\nconst a = 1;\n```\nKeep it.';
    expect(parseImproveOutput(withCode).text).toBe(withCode);
  });

  it('flags placeholders and very short requests separately', () => {
    const notes = findAmbiguities({ source: 'fix it', proposed: 'Fix it for [your city].', existing: ['Which app?'] });
    expect(notes).toEqual(expect.arrayContaining(['Which app?', 'Fill in: [your city]', expect.stringMatching(/request is short/i)]));
  });

  it('builds a proposal bound to its base draft and reports kept details', () => {
    const proposal = buildImproveProposal({
      source: 'Fix "exact words" in report.pdf. No tables.',
      raw: 'Fix the wording in the file.\nAmbiguities:\n- Which tone?',
      actionId: 'better',
    });
    expect(proposal.baseText).toBe('Fix "exact words" in report.pdf. No tables.');
    expect(proposal.actionId).toBe('better');
    expect(proposal.keptDetails).toBe(true);
    expect(proposal.text).toContain('Keep these details unchanged:');
    expect(proposal.text).toContain('report.pdf');
    expect(proposal.text).toContain('Keep these limits: No tables');
    expect(proposal.ambiguities).toEqual(['Which tone?']);
    expect(isProposalStale(proposal.baseText, proposal.baseText)).toBe(false);
    expect(isProposalStale(proposal.baseText, `${proposal.baseText} more`)).toBe(true);
  });
});

describe('Image prompt presets', () => {
  const foxes = 'two red foxes in snow, no buildings';

  it('splits the subject from its exclusions', () => {
    expect(splitImagePrompt(foxes)).toEqual({ subject: 'two red foxes in snow', exclusions: ['No buildings'] });
  });

  it('gives the plan wording for Realistic, Cartoon and Anime', () => {
    const realistic = 'Two red foxes in snow, natural winter light, fine fur detail, eye-level wildlife photograph. No buildings.';
    const cartoon = 'Two red foxes in snow, rounded silhouettes, expressive faces, clean outlines and flat warm colors. No buildings.';
    const anime = 'Two red foxes in snow, fine linework, cel shading, blue reflected light and a painted winter landscape. No buildings.';
    expect(resolveImagePrompt({ text: foxes, style: 'realistic' })).toBe(realistic);
    expect(resolveImagePrompt({ text: foxes, style: 'cartoon' })).toBe(cartoon);
    expect(resolveImagePrompt({ text: foxes, style: 'anime' })).toBe(anime);
  });

  it('keeps count, action, composition and exclusions for other pictures', () => {
    const out = resolveImagePrompt({ text: '3 red cats jumping over a fence at sunset, without text, no people', style: 'cartoon' });
    expect(out).toMatch(/^3 red cats jumping over a fence at sunset, /);
    expect(out).toContain('rounded silhouettes, expressive faces, clean outlines and flat warm colors');
    expect(out).toMatch(/Without text\. No people\.$/);
  });

  it('keeps the original text unchanged for Original', () => {
    expect(resolveImagePrompt({ text: '  red fox  ', style: 'original' })).toBe('red fox');
  });

  it('fills the Custom preset and keeps subject and exclusions even without placeholders', () => {
    expect(resolveImagePrompt({ text: foxes, style: 'custom' })).toBe(
      'Two red foxes in snow, cinematic lighting, rich detail, sharp focus. No buildings.',
    );
    const plain = resolveImagePrompt({ text: foxes, style: 'custom', customTemplate: 'watercolor painting' });
    expect(plain).toBe('Two red foxes in snow, watercolor painting. No buildings.');
    const withoutExclusions = resolveImagePrompt({ text: 'a lighthouse at dusk', style: 'custom', customTemplate: '{subject}, ink drawing' });
    expect(withoutExclusions).toBe('A lighthouse at dusk, ink drawing.');
  });

  it('stores an editable Custom preset per image model', () => {
    const presets = withCustomImagePreset(undefined, 'img-1', 'oil painting, thick brush strokes');
    expect(presets).toEqual({ 'img-1': 'oil painting, thick brush strokes' });
    expect(customImagePreset(presets, 'img-1')).toBe('oil painting, thick brush strokes');
    expect(customImagePreset(presets, 'img-2')).toBe(DEFAULT_CUSTOM_IMAGE_PRESET);
    expect(withCustomImagePreset(presets, 'img-1', '')).toEqual({});
  });
});

describe('Applied image prompt marker', () => {
  beforeEach(() => clearAppliedImagePrompts());

  it('skips a second enhancement once for the exact approved wording, then forgets it', () => {
    markAppliedImagePrompt('Two red foxes in snow, cinematic. No buildings.');
    expect(consumeAppliedImagePrompt('Two red foxes in snow, cinematic. No buildings.')).toBe(true);
    expect(consumeAppliedImagePrompt('Two red foxes in snow, cinematic. No buildings.')).toBe(false);
  });

  it('forgets the marker when the draft changes before sending', () => {
    markAppliedImagePrompt('approved words');
    forgetAppliedImagePrompt('approved words');
    expect(consumeAppliedImagePrompt('approved words')).toBe(false);
  });
});

describe('Composer input growth', () => {
  it('starts at one line, grows with content and stops at the scrollable maximum', () => {
    expect(composerInputHeight(0)).toBe(MIN_COMPOSER_INPUT_HEIGHT);
    expect(composerInputHeight(Number.NaN)).toBe(MIN_COMPOSER_INPUT_HEIGHT);
    expect(composerInputHeight(92)).toBe(92);
    expect(composerInputHeight(9999)).toBe(MAX_COMPOSER_INPUT_HEIGHT);
  });
});
