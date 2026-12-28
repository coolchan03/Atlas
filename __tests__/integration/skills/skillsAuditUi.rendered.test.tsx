/** Audits 09, 10 and 14: readiness fixtures, gated step runs and the searchable pack preview. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const COLORS = {
  background: '#ffffff', surface: '#ffffff', border: '#cccccc', text: '#000000', textSecondary: '#555555',
  textMuted: '#777777', primary: '#0066ff', error: '#cc0000', success: '#008800',
};

const numberedSkill = (over: Record<string, unknown>) => ({
  userInvocable: true, needs: [], license: 'MIT', addedAt: 1, ...over,
});

it('runs the real calculator fixture from Check readiness and records a passing receipt', async () => {
  installNativeBoundary({ fs: true });
  require('../../../src/services/tools/registry');
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useSkills.setState({ skills: [
    numberedSkill({
      name: 'calc-helper', description: 'Add two numbers with the calculator.', enabled: true,
      body: '1. Read the two numbers.\n2. Use `calculator` to add them.\n3. Report the total.',
    }),
  ] });
  useAcceptanceStore.setState({ receipts: [] });

  const screen = rtl.render(React.createElement(SkillsScreen));
  rtl.fireEvent.press(screen.getByTestId('skill-category-own'));
  expect(screen.getByTestId('skill-steps-calc-helper')).toBeTruthy();
  rtl.fireEvent.press(screen.getByLabelText('Show calc-helper'));
  rtl.fireEvent.press(screen.getByTestId('skill-readiness-check-calc-helper'));

  await rtl.waitFor(() => expect(String(screen.getByTestId('skill-readiness-result-calc-helper').props.children)).toMatch(/Readiness receipt: pass/));
  const receipt = useAcceptanceStore.getState().receipts.find((item: { kind: string; targetId: string }) => item.kind === 'skill' && item.targetId === 'calc-helper');
  expect(receipt).toMatchObject({ status: 'pass', resultType: 'string', evidence: { executed: true } });
  expect(receipt.action).toBe('Evaluate 2 + 2 (skill tool calculator)');
  expect(String(receipt.postcondition.detail)).toMatch(/equals 4|does not end/);
});

it('offers step runs only when the skill is on and allowed, and lets the person switch it off while details are open', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [
    numberedSkill({ name: 'calc-helper', description: 'Add two numbers with the calculator.', enabled: true, body: '1. Read the numbers.\n2. Use `calculator`.\n3. Report the total.' }),
    numberedSkill({ name: 'steps-off', description: 'Plan a short checklist for a task.', enabled: false, addedAt: 2, body: '1. List the tasks.\n2. Order them by priority.\n3. Mark the first done.' }),
    numberedSkill({ name: 'blocked-steps', description: 'Run a blocked checklist.', enabled: false, addedAt: 3, needs: ['curl'], body: '1. First step.\n2. Second step.' }),
  ] });

  const screen = rtl.render(React.createElement(SkillsScreen));
  rtl.fireEvent.press(screen.getByTestId('skill-category-own'));
  expect(screen.getByTestId('skill-steps-calc-helper')).toBeTruthy();
  expect(screen.queryByTestId('skill-steps-steps-off')).toBeNull();
  expect(String(screen.getByTestId('skill-steps-off-steps-off').props.children)).toBe('Turn this skill on to run it in 3 steps.');
  expect(screen.queryByTestId('skill-steps-blocked-steps')).toBeNull();
  expect(String(screen.getByTestId('skill-steps-off-blocked-steps').props.children)).toMatch(/needs its requirement/);

  // Turning the skill on while its details are open shows the step run; turning it off removes it again.
  rtl.fireEvent.press(screen.getByLabelText('Show steps-off'));
  rtl.fireEvent(screen.getByTestId('skill-details-switch-steps-off'), 'valueChange', true);
  expect(useSkills.getState().skills.find((s: { name: string }) => s.name === 'steps-off')?.enabled).toBe(true);
  expect(screen.getByTestId('skill-steps-steps-off')).toBeTruthy();
  rtl.fireEvent(screen.getByTestId('skill-details-switch-steps-off'), 'valueChange', false);
  expect(useSkills.getState().skills.find((s: { name: string }) => s.name === 'steps-off')?.enabled).toBe(false);
  expect(screen.queryByTestId('skill-steps-steps-off')).toBeNull();

  rtl.fireEvent.press(screen.getByLabelText('Show blocked-steps'));
  const blockedSwitch = screen.getByTestId('skill-details-switch-blocked-steps');
  expect(blockedSwitch.props.disabled === true || blockedSwitch.props.accessibilityState?.disabled === true).toBe(true);
});

it('reviews every skill in a large pack with its requirement and lets the person exclude one before adding', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { PackPreview } = require('../../../src/skills/SkillsScreen');
  const pack = Array.from({ length: 13 }, (_, i) => numberedSkill({
    name: `plan-skill-${String(i + 1).padStart(2, '0')}`, description: `Plan routine task ${i + 1}.`, body: 'List the steps.',
  }));
  pack.push(numberedSkill({
    name: 'budget-check', description: 'Check a budget with a local helper.', needs: ['curl'], body: 'Fetch the budget and check it.',
  }));
  const onAdd = jest.fn();
  const screen = rtl.render(React.createElement(PackPreview, { pack, colors: COLORS, onAdd, onCancel: jest.fn() }));

  // The old preview stopped at 12 names; now every skill is reviewable.
  expect(screen.queryByText(/and 2 more/)).toBeNull();
  expect(screen.getByTestId('skill-pack-preview-item-budget-check')).toBeTruthy();
  expect(String(screen.getByTestId('skill-pack-preview-requirement-budget-check').props.children)).toMatch(/program curl/);
  expect(String(screen.getByTestId('skill-pack-preview-requirement-plan-skill-01').props.children)).toMatch(/Instructions only/);

  rtl.fireEvent.changeText(screen.getByTestId('skill-pack-preview-search'), 'budget');
  expect(screen.queryByTestId('skill-pack-preview-item-plan-skill-01')).toBeNull();
  expect(screen.getByTestId('skill-pack-preview-item-budget-check')).toBeTruthy();
  expect(screen.getByText(/Showing 1 of 14 skills/)).toBeTruthy();

  rtl.fireEvent.press(screen.getByTestId('skill-pack-preview-toggle-budget-check'));
  expect(screen.getByText(/1 excluded/)).toBeTruthy();
  expect(screen.getByText('Add 13 of 14 skills?')).toBeTruthy();

  rtl.fireEvent.press(screen.getByTestId('skill-pack-add'));
  expect(onAdd).toHaveBeenCalledTimes(1);
  const added = onAdd.mock.calls[0][0];
  expect(added).toHaveLength(13);
  expect(added.map((s: { name: string }) => s.name)).not.toContain('budget-check');
  expect(added.map((s: { name: string }) => s.name)).toContain('plan-skill-13');
});
