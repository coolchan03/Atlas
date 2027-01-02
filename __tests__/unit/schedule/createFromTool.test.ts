import { createScheduledTask, parseClock } from '../../../src/schedule/createFromTool';
import { useSchedule } from '../../../src/schedule/store';
import { useProjectStore } from '../../../src/stores/projectStore';

beforeEach(() => useSchedule.setState({ tasks: [] }));

describe('making a scheduled task from what you say', () => {
  it('understands the ways a time is written', () => {
    expect(parseClock('07:30')).toEqual({ hour: 7, minute: 30 });
    expect(parseClock('7am')).toEqual({ hour: 7, minute: 0 });
    expect(parseClock('7 pm')).toEqual({ hour: 19, minute: 0 });
    expect(parseClock('12am')).toEqual({ hour: 0, minute: 0 });
    expect(parseClock('25:00')).toBeNull();
    expect(parseClock('soon')).toBeNull();
  });
  it('saves a repeating task and says what it did', () => {
    const said = createScheduledTask({ task: 'Read me the top tech news', time: '7am', repeat: 'weekdays', name: 'Tech news' });
    expect(said).toContain('Tech news');
    expect(said).toContain('weekdays at 07:00');
    expect(said).toMatch(/^Saved the schedule/);
    expect(said).not.toMatch(/notification/i); // saving a schedule says nothing about whether a notification will appear
    expect(useSchedule.getState().tasks[0]).toMatchObject({ name: 'Tech news', kind: 'prompt', repeat: 'weekdays', hour: 7, minute: 0, enabled: true });
  });
  it('makes a daily briefing task without a prompt, and a weekly one on its day', () => {
    createScheduledTask({ kind: 'briefing', time: '08:15', repeat: 'daily' });
    createScheduledTask({ task: 'Weekly review', time: '18:00', repeat: 'weekly', weekday: 'Sunday' });
    const [brief, weekly] = useSchedule.getState().tasks;
    expect(brief).toMatchObject({ kind: 'briefing', prompt: '', name: 'Daily briefing' });
    expect(weekly).toMatchObject({ repeat: 'weekly', weekday: 0 });
  });
  it('asks for what is missing instead of saving half a task', () => {
    expect(createScheduledTask({ task: 'x', time: 'whenever', repeat: 'daily' })).toMatch(/time was not clear/);
    expect(createScheduledTask({ task: 'x', time: '9:00', repeat: 'weekly' })).toMatch(/which day/);
    expect(createScheduledTask({ time: '9:00', repeat: 'daily' })).toMatch(/what the task should do/);
    expect(useSchedule.getState().tasks).toHaveLength(0);
  });
  it('saves a daily lead check with its kind, area and Business project', () => {
    useProjectStore.setState({ projects: [
      { id: 'p1', name: 'Practice', kind: 'business', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
      { id: 'notes', name: 'Notes', kind: 'personal', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
    ] as never });
    const said = createScheduledTask({ kind: 'leads', task: 'bookkeeping for trades', lead_kind: 'clients', area: 'leeds', project_id: 'p1', time: '08:00', repeat: 'daily' });
    expect(said).toMatch(/lead/i);
    expect(useSchedule.getState().tasks[0]).toMatchObject({ kind: 'leads', prompt: 'bookkeeping for trades', lead: { kind: 'clients', area: 'leeds', projectId: 'p1' } });
    expect(createScheduledTask({ kind: 'leads', time: '08:00', repeat: 'daily' })).toMatch(/what the task should do/);
  });
  it('uses the current Business project from chat context and refuses a non-Business or locked one named explicitly', () => {
    useProjectStore.setState({ projects: [
      { id: 'biz', name: 'Practice', kind: 'business', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
      { id: 'notes', name: 'Notes', kind: 'personal', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
      { id: 'locked', name: 'Locked', kind: 'business', pinVerifier: 'hash', protectedBlob: 'sealed', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
    ] as never });
    createScheduledTask({ kind: 'leads', task: 'bookkeeping for trades', time: '08:00', repeat: 'daily' }, Date.now(), 'biz');
    expect(useSchedule.getState().tasks[0].lead).toMatchObject({ kind: 'clients', projectId: 'biz' });
    createScheduledTask({ kind: 'leads', task: 'bookkeeping for trades', time: '08:00', repeat: 'daily' }, Date.now(), 'notes');
    expect(useSchedule.getState().tasks[1].lead?.projectId).toBeUndefined();
    expect(createScheduledTask({ kind: 'leads', task: 'bookkeeping', project_id: 'notes', time: '08:00', repeat: 'daily' })).toMatch(/existing Business project/);
    expect(createScheduledTask({ kind: 'leads', task: 'bookkeeping', project_id: 'locked', time: '08:00', repeat: 'daily' })).toMatch(/Unlock that Business project/);
    expect(useSchedule.getState().tasks).toHaveLength(2);
  });
  it('a one-time task is set for the next time that clock reading comes round', () => {
    const now = new Date(2026, 10, 4, 9, 0).getTime();
    createScheduledTask({ task: 'Call the bank', time: '8am', repeat: 'once' }, now);
    expect(useSchedule.getState().tasks[0].onceAt).toBe(new Date(2026, 10, 5, 8, 0).getTime());
  });
});
