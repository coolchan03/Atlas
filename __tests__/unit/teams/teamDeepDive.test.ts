/** Teams take turns only, and the code deep-dive preset has a lead plus focused reviewers. */
import { TEAM_PRESETS, instantiatePreset } from '../../../src/teams/presets';

describe('team presets after parallel removal', () => {
  it('offers no parallel workstream preset and no parallel settings', () => {
    expect(TEAM_PRESETS.some((p) => p.id === 'parallel-workstreams')).toBe(false);
    for (const preset of TEAM_PRESETS) {
      expect((preset as unknown as Record<string, unknown>).mode).toBeUndefined();
      for (const member of preset.members) {
        expect((member as unknown as Record<string, unknown>).teamRole).toBeUndefined();
      }
    }
  });

  it('offers a code deep dive with a lead who writes first and reviewers for bugs, security, speed, tests and readability', () => {
    const preset = TEAM_PRESETS.find((p) => p.id === 'code-deep-dive');
    expect(preset).toBeDefined();
    expect(preset!.name).toBe('Code deep dive');
    expect(preset!.members[0].name).toBe('Lead reviewer');
    expect(preset!.members[0].rolePrompt).toMatch(/Write the first full review/);
    expect(preset!.members.map((m) => m.name)).toEqual(['Lead reviewer', 'Bug hunter', 'Security reviewer', 'Speed reviewer', 'Test and readability reviewer']);
    expect(preset!.members.slice(1).every((m) => /Quote the exact file/.test(m.rolePrompt))).toBe(true);
    expect(preset!.members.every((m) => m.tools.includes('run_code') && m.tools.includes('search_code'))).toBe(true);
    expect(preset!.roundLimit).toBe(2);

    let n = 0;
    const team = instantiatePreset(preset!, () => `id-${++n}`, new Date().toISOString());
    expect(team.members.map((m) => m.name)).toEqual(preset!.members.map((m) => m.name));
    expect(team.members.every((m) => typeof m.id === 'string' && m.id.length > 0)).toBe(true);
    expect((team as unknown as Record<string, unknown>).mode).toBeUndefined();
  });

  it('puts the chair first in every roundtable team so the chair writes first', () => {
    const business = TEAM_PRESETS.find((p) => p.id === 'business-round-table')!;
    expect(business.members[0].name).toBe('CEO');
    expect(business.members[0].rolePrompt).toMatch(/Write the first full answer/);
    expect(business.members.slice(1).every((m) => /Review the draft/.test(m.rolePrompt))).toBe(true);
  });
});
