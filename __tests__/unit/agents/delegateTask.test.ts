import {
  DELEGATE_MAX_TASKS,
  HELPER_SYSTEM,
  formatDelegationResults,
  helperToolIds,
  mapWithLimit,
  parseDelegateTasks,
} from '../../../src/agents/delegateTask';

describe('helper agent tasks', () => {
  it('accepts one goal or a JSON task list, with shared context', () => {
    expect(parseDelegateTasks({ goal: 'Check the invoice totals', context: 'Invoice A: 4' })).toEqual([
      { goal: 'Check the invoice totals', context: 'Invoice A: 4' },
    ]);
    const tasks = JSON.stringify([
      { goal: 'Research the first option', context: 'Option A' },
      { goal: 'Research the second option' },
    ]);
    expect(parseDelegateTasks({ tasks, context: 'Shared facts' })).toEqual([
      { goal: 'Research the first option', context: 'Option A' },
      { goal: 'Research the second option', context: 'Shared facts' },
    ]);
  });

  it('refuses empty, placeholder, short batch and too many tasks', () => {
    expect(() => parseDelegateTasks({})).toThrow(/Give one task/);
    expect(() => parseDelegateTasks({ tasks: 'not json' })).toThrow(/JSON array/);
    expect(() => parseDelegateTasks({ goal: 'TODO' })).toThrow(/placeholder/);
    expect(() => parseDelegateTasks({ goal: 'Find <file_name>' })).toThrow(/unfilled placeholder/);
    expect(() => parseDelegateTasks({ tasks: JSON.stringify([{ goal: 'short' }, { goal: 'another short one' }]) })).toThrow(/too short/);
    const many = Array.from({ length: DELEGATE_MAX_TASKS + 1 }, (_, i) => ({ goal: `Independent task number ${i}` }));
    expect(() => parseDelegateTasks({ tasks: JSON.stringify(many) })).toThrow(/at most 4/);
  });

  it('gives helpers only read and safe web tools, never changes or asks', () => {
    const ids = helperToolIds(['delegate_task', 'calculator', 'web_search', 'save_skill', 'ask_person', 'run_shell', 'calendar_events', 'github_write', 'manage_document', 'search_chats']);
    expect(ids).toEqual(['calculator', 'web_search', 'calendar_events']);
    expect(HELPER_SYSTEM).toMatch(/Never claim you searched the web/i);
    expect(HELPER_SYSTEM).toMatch(/unless that tool actually ran for this task/i);
  });

  it('runs with a limit in order and reports every answer or failure', async () => {
    let active = 0;
    let peak = 0;
    const order = await mapWithLimit([30, 5, 20, 1], 2, async (ms, index) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, ms));
      active--;
      return index;
    });
    expect(order).toEqual([0, 1, 2, 3]);
    expect(peak).toBe(2);
    const text = formatDelegationResults([
      { goal: 'First', result: 'Answer one' },
      { goal: 'Second', error: 'No answer' },
    ]);
    expect(text).toContain('finished 1 of 2');
    expect(text).toContain('Helper 1: First\nAnswer one');
    expect(text).toContain('Helper 2: Second\nFailed: No answer');
  });
});
