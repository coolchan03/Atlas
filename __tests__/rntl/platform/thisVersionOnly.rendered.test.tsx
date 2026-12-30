/** A version lists only what it can run: skills, connections and settings cards. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SkillsScreen } from '../../../src/skills/SkillsScreen';
import { ConnectionsAutomationHubScreen } from '../../../src/hubs/ConnectionsAutomationHubScreen';
import { useSkills } from '../../../src/skills/skillsStore';
import { runsOnThisBuild, skillsForThisBuild } from '../../../src/skills/skillsHere';
import { catalogSkills, findCatalogSkill } from '../../../src/skills/catalog';
import type { ParsedSkill } from '../../../src/skills/parseSkill';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => {} }),
  useIsFocused: () => true,
  useRoute: () => ({ params: {} }),
}));

const skill = (name: string, more: Partial<ParsedSkill> = {}): ParsedSkill => ({ name, description: 'd', body: 'Write it plainly.', userInvocable: true, needs: [], ...more });

it('leaves out skills that need scripts, and programs everywhere but Windows', () => {
  const plain = skill('plain');
  const script = skill('script', { body: 'Run `scripts/make.py` to make it.' });
  const program = skill('program', { needs: ['python'] });
  const windowsOnly = skill('pc', { platforms: ['windows'] });
  const all = [plain, script, program, windowsOnly];
  expect(skillsForThisBuild(all, 'android').map((s) => s.name)).toEqual(['plain']);
  expect(skillsForThisBuild(all, 'web').map((s) => s.name)).toEqual(['plain']);
  expect(skillsForThisBuild(all, 'windows').map((s) => s.name)).toEqual(['plain', 'program', 'pc']);
  // Nothing is removed from the catalog itself.
  expect(catalogSkills().length).toBeGreaterThan(skillsForThisBuild(catalogSkills(), 'windows').length);
});

it('hides an added built-in skill that cannot run, and keeps the person\'s own', () => {
  const dead = findCatalogSkill('easel-ai-image-gen')!;
  expect(runsOnThisBuild(dead)).toBe(false);
  useSkills.setState({ skills: [] });
  useSkills.getState().add(dead);
  useSkills.getState().add(skill('mine-with-script', { body: 'Run scripts/mine.sh first.' }));
  render(<SkillsScreen />);
  expect(screen.queryByText(/easel-ai-image-gen/)).toBeNull();
  fireEvent.press(screen.getByTestId('skill-category-own'));
  expect(screen.getByTestId('skill-mine-with-script')).toBeTruthy();
  expect(useSkills.getState().skills.map((s) => s.name)).toContain('easel-ai-image-gen');
});

it('lists no Windows-only connection on the phone', () => {
  render(<ConnectionsAutomationHubScreen />);
  expect(screen.getByTestId('connection-mcp-no-key')).toBeTruthy();
  for (const id of ['hooks', 'local-api', 'sandbox-backends', 'mcp-local-command', 'telegram-bot']) expect(screen.queryByTestId(`connection-${id}`)).toBeNull();
  expect(screen.queryByText(/only in the Windows app/i)).toBeNull();
});
