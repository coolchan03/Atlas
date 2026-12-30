/** Skills screen: browse, search, add and gate skills from the 14 bundled packs. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

async function openPacks() {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useSkills.setState({ skills: [], archived: [], retention: { maxActive: 600, autoArchive: true }, lastArchiveNotice: null });
  useAcceptanceStore.setState({ receipts: [] });
  const screen = rtl.render(React.createElement(SkillsScreen));
  rtl.fireEvent.press(screen.getByTestId('skill-packs-toggle'));
  await rtl.waitFor(() => expect(screen.getByTestId('skill-pack-summary')).toBeTruthy(), { timeout: 20000 });
  return { ...rtl, screen, useSkills, React };
}

it('browses the packs, adds a ready pack skill, switches it off and lists it with its pack source', async () => {
  const { screen, fireEvent, useSkills } = await openPacks();
  // Only what this version can run is counted: skills that need scripts or programs are not listed on a phone.
  expect(screen.getByText(/\d+ skills in 15 packs work on this version/)).toBeTruthy();
  expect(screen.queryByText(/589 skills/)).toBeNull();
  expect(screen.getByTestId('skill-pack-filter-all')).toBeTruthy();

  fireEvent.press(screen.getByTestId('skill-pack-filter-openaccountant'));
  expect(screen.getByTestId('skill-pack-add-all-openaccountant')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('skill-pack-search'), 'break-even-calc');
  expect(screen.getByTestId('pack-skill-row-break-even-calc')).toBeTruthy();
  expect(String(screen.getByTestId('pack-skill-source-break-even-calc').props.children)).toMatch(/Bundled pack: OpenAccountant/);
  expect(screen.getByTestId('pack-skill-status-break-even-calc')).toBeTruthy();

  fireEvent.press(screen.getByTestId('pack-skill-add-break-even-calc'));
  expect(useSkills.getState().skills.find((s: { name: string }) => s.name === 'break-even-calc')).toMatchObject({ enabled: true, license: 'MIT' });
  expect(screen.getByTestId('pack-skill-switch-break-even-calc')).toBeTruthy();
  fireEvent(screen.getByTestId('pack-skill-switch-break-even-calc'), 'valueChange', false);
  expect(useSkills.getState().skills.find((s: { name: string }) => s.name === 'break-even-calc').enabled).toBe(false);

  // The installed skill is listed in its own installed section with its pack and source, not as "My own skills".
  expect(screen.getByTestId('skill-installed-packs-card')).toBeTruthy();
  expect(screen.queryByTestId('skill-category-own')).toBeNull();
  fireEvent.press(screen.getByTestId('skill-installed-packs-toggle'));
  expect(screen.getByTestId('skill-break-even-calc')).toBeTruthy();
  expect(String(screen.getByTestId('skill-source-break-even-calc').props.children)).toMatch(/Bundled pack: OpenAccountant/);
});

it('keeps a blocked pack skill off until its requirement is ready', async () => {
  const { screen, fireEvent, useSkills } = await openPacks();
  fireEvent.changeText(screen.getByTestId('skill-pack-search'), 'canva');
  expect(screen.getByTestId('pack-skill-row-canva')).toBeTruthy();
  expect(screen.getByTestId('pack-skill-status-canva').props.children).not.toBe('Ready');
  expect(screen.getByTestId('pack-skill-missing-canva')).toBeTruthy();
  fireEvent.press(screen.getByTestId('pack-skill-add-canva'));
  expect(useSkills.getState().skills.find((s: { name: string }) => s.name === 'canva')).toMatchObject({ enabled: false });
  const toggle = screen.getByTestId('pack-skill-switch-canva');
  expect(toggle.props.disabled === true || toggle.props.accessibilityState?.disabled === true).toBe(true);
});

it('asks before adding every skill from one pack', async () => {
  const { screen, fireEvent, useSkills } = await openPacks();
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    const buttons = args[2] as Array<{ text?: string; onPress?: () => void }> | undefined;
    buttons?.find((button) => button.text?.startsWith('Add '))?.onPress?.();
  });
  fireEvent.press(screen.getByTestId('skill-pack-filter-b2boutreach'));
  expect(screen.getByTestId('skill-pack-add-all-b2boutreach')).toBeTruthy();
  fireEvent.press(screen.getByTestId('skill-pack-add-all-b2boutreach'));
  expect(alert).toHaveBeenCalled();
  expect(useSkills.getState().skills.map((s: { name: string }) => s.name)).toContain('b2b-outreach-suite');
  alert.mockRestore();
});
