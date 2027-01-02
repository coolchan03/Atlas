/** Pure search, filter and needs-setup helpers for the Skills screen. */
import {
  collectSetupNeeded, entryMatches, filterSetupNeeded, matchesSkillFilter, matchesSkillQuery,
  screenStateFor, skillFilterActive,
} from '../../../src/skills/skillScreenFilter';
import { skillActivationCheck } from '../../../src/skills/skillGate';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
import type { Skill as InstalledSkill } from '../../../src/skills/skillsStore';

const base = (name: string, more: Partial<ParsedSkill> = {}): ParsedSkill => ({
  name, description: `${name} task description`, body: 'Answer in two sentences.',
  userInvocable: true, needs: [], license: 'MIT', ...more,
});
const installed = (name: string, enabled: boolean, more: Partial<ParsedSkill> = {}): InstalledSkill => ({
  ...base(name, more), enabled, addedAt: 1,
});

describe('skill screen search and filter helpers', () => {
  it('matches search words in the skill name, description and source pack title', () => {
    const skill = base('trip-planner', { description: 'Plan a day out with a budget.' });
    expect(matchesSkillQuery(skill, '')).toBe(true);
    expect(matchesSkillQuery(skill, 'trip')).toBe(true);
    expect(matchesSkillQuery(skill, 'BUDGET day')).toBe(true);
    expect(matchesSkillQuery(skill, 'trip budget')).toBe(true);
    expect(matchesSkillQuery(skill, 'trip invoice')).toBe(false);
    expect(matchesSkillQuery(skill, 'openaccountant', 'OpenAccountant')).toBe(true);
  });

  it('classifies installed, ready, off and needs-setup skills', () => {
    const ready = installed('plain', true);
    const off = installed('paused', false);
    const blocked = installed('blocked', false, { requiresSecrets: ['OPENAI_API_KEY'] });
    expect(screenStateFor({ skill: ready, installed: ready }, skillActivationCheck(ready))).toEqual({
      installed: true, allowed: true, off: false, needsSetup: false, ready: true,
    });
    expect(screenStateFor({ skill: off, installed: off })).toEqual({
      installed: true, allowed: true, off: true, needsSetup: false, ready: false,
    });
    expect(screenStateFor({ skill: blocked, installed: blocked })).toMatchObject({
      installed: true, allowed: false, off: false, needsSetup: true, ready: false,
    });
    expect(screenStateFor({ skill: base('offered') })).toEqual({
      installed: false, allowed: true, off: false, needsSetup: false, ready: true,
    });
  });

  it('matches each filter chip with its own rule', () => {
    const ready = { skill: base('plain'), installed: installed('plain', true) };
    const off = { skill: base('paused'), installed: installed('paused', false) };
    const blocked = { skill: base('blocked', { requiresSecrets: ['OPENAI_API_KEY'] }), installed: installed('blocked', false, { requiresSecrets: ['OPENAI_API_KEY'] }) };
    const offeredBlocked = { skill: base('offered-blocked', { requiresSecrets: ['OPENAI_API_KEY'] }) };
    const offered = { skill: base('offered') };

    expect(matchesSkillFilter(blocked, 'all')).toBe(true);
    expect(matchesSkillFilter(offered, 'installed')).toBe(false);
    expect(matchesSkillFilter(off, 'installed')).toBe(true);
    expect(matchesSkillFilter(ready, 'ready')).toBe(true);
    expect(matchesSkillFilter(offered, 'ready')).toBe(true);
    expect(matchesSkillFilter(off, 'ready')).toBe(false);
    expect(matchesSkillFilter(blocked, 'needs-setup')).toBe(true);
    expect(matchesSkillFilter(offeredBlocked, 'needs-setup')).toBe(true);
    expect(matchesSkillFilter(off, 'needs-setup')).toBe(false);
    expect(matchesSkillFilter(off, 'off')).toBe(true);
    expect(matchesSkillFilter(blocked, 'off')).toBe(false);
  });

  it('combines query and filter in entryMatches and filterSetupNeeded', () => {
    const skill = installed('blocked-writer', false, { description: 'Write with an API key.', requiresSecrets: ['OPENAI_API_KEY'] });
    const entry = { skill, installed: skill };
    expect(entryMatches(entry, 'writer', 'needs-setup')).toBe(true);
    expect(entryMatches(entry, 'writer', 'ready')).toBe(false);
    expect(entryMatches(entry, 'invoice', 'needs-setup')).toBe(false);
    const setup = collectSetupNeeded([skill], [base('offered-blocked', { requiresSecrets: ['ANTHROPIC_API_KEY'] }), base('offered-ready')]);
    expect(setup.map((item) => item.skill.name)).toEqual(['blocked-writer', 'offered-blocked']);
    expect(setup[0].missing).toContain('API key OPENAI_API_KEY');
    expect(filterSetupNeeded(setup, 'offered', 'needs-setup').map((item) => item.skill.name)).toEqual(['offered-blocked']);
    expect(filterSetupNeeded(setup, '', 'ready')).toEqual([]);
    expect(skillFilterActive('', 'all')).toBe(false);
    expect(skillFilterActive(' x ', 'all')).toBe(true);
    expect(skillFilterActive('', 'off')).toBe(true);
  });
});
