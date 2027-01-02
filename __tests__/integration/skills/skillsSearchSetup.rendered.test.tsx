/** Skills screen search, filter chips and the Needs setup group. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => { throw new Error('cancelled'); }),
  types: { allFiles: '*/*' },
  keepLocalCopy: jest.fn(async () => []),
  isErrorWithCode: () => false,
  errorCodes: {},
}));
jest.mock('react-native-zip-archive', () => ({ unzip: jest.fn(async () => undefined) }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const skill = (name: string, more: Record<string, unknown> = {}) => ({
  name, description: `${name} task description`, body: 'Answer in two sentences.',
  userInvocable: true, needs: [], license: 'MIT', enabled: true, addedAt: 1, ...more,
});

const resetStores = (skills: unknown[]) => {
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useSkills.setState({ skills, archived: [], retention: { maxActive: 600, autoArchive: true }, lastArchiveNotice: null });
  useAcceptanceStore.setState({ receipts: [] });
  return useSkills;
};

it('searches installed and built-in skills, clears the search, and shows an empty result state', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  resetStores([
    skill('plain-helper', { description: 'Write a short plain answer about gardening.' }),
    skill('paused-helper', { description: 'Summarize a garden plan while paused.', enabled: false }),
  ]);

  const screen = rtl.render(React.createElement(SkillsScreen));
  const input = screen.getByTestId('skill-search-input');
  expect(input.props.accessibilityLabel).toBe('Search skills');
  expect(input.props.returnKeyType).toBe('search');
  expect(input.props.autoCorrect).toBe(false);
  expect(screen.getByTestId('skill-filter-all').props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.queryByTestId('skill-search-clear')).toBeNull();

  rtl.fireEvent.changeText(input, 'gardening');
  expect(screen.getByTestId('skill-search-clear')).toBeTruthy();
  expect(screen.getByTestId('skill-plain-helper')).toBeTruthy();
  expect(screen.queryByTestId('skill-paused-helper')).toBeNull();
  expect(screen.getByTestId('skill-filter-summary').props.children).toMatch(/1 of \d+ installed and built-in skills match/);

  rtl.fireEvent.press(screen.getByTestId('skill-search-clear'));
  expect(screen.getByTestId('skill-search-input').props.value).toBe('');
  expect(screen.queryByTestId('skill-search-clear')).toBeNull();
  expect(screen.queryByTestId('skill-plain-helper')).toBeNull();

  rtl.fireEvent.changeText(screen.getByTestId('skill-search-input'), 'no-such-skill-anywhere');
  await rtl.waitFor(() => expect(screen.getByTestId('skills-filter-empty')).toBeTruthy(), { timeout: 20000 });
  rtl.fireEvent.press(screen.getByTestId('skill-filter-reset'));
  expect(screen.getByTestId('skill-search-input').props.value).toBe('');
  expect(screen.queryByTestId('skills-filter-empty')).toBeNull();
});

it('filters installed, ready, off and needs setup skills with clear selected states', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  resetStores([
    skill('plain-helper', { description: 'Write a short plain answer.' }),
    skill('paused-helper', { description: 'Give a paused summary.', enabled: false }),
    skill('blocked-helper', { description: 'Use a keyed service.', enabled: false, requiresSecrets: ['OPENAI_API_KEY'] }),
  ]);

  const screen = rtl.render(React.createElement(SkillsScreen));

  rtl.fireEvent.press(screen.getByTestId('skill-filter-off'));
  expect(screen.getByTestId('skill-filter-off').props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByTestId('skill-paused-helper')).toBeTruthy();
  expect(screen.queryByTestId('skill-plain-helper')).toBeNull();
  expect(screen.queryByTestId('skill-setup-card')).toBeNull();

  rtl.fireEvent.press(screen.getByTestId('skill-filter-ready'));
  expect(screen.getByTestId('skill-plain-helper')).toBeTruthy();
  expect(screen.queryByTestId('skill-paused-helper')).toBeNull();
  expect(screen.getByTestId('library-skill-summarize')).toBeTruthy();

  rtl.fireEvent.press(screen.getByTestId('skill-filter-installed'));
  expect(screen.getByTestId('skill-paused-helper')).toBeTruthy();
  expect(screen.getByTestId('skill-plain-helper')).toBeTruthy();
  expect(screen.queryByTestId('library-skill-summarize')).toBeNull();

  rtl.fireEvent.press(screen.getByTestId('skill-filter-needs-setup'));
  expect(screen.getByTestId('skill-setup-card')).toBeTruthy();
  expect(screen.getByTestId('skill-setup-item-blocked-helper')).toBeTruthy();
  expect(String(screen.getByTestId('skill-setup-needs-blocked-helper').props.children)).toMatch(/API key OPENAI_API_KEY/);
  expect(screen.queryByTestId('skill-plain-helper')).toBeNull();
  expect(screen.queryByTestId('skill-category-explain')).toBeNull();

  rtl.fireEvent.press(screen.getByTestId('skill-filter-reset'));
  expect(screen.getByTestId('skill-filter-all').props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByTestId('skill-category-own')).toBeTruthy();
  expect(screen.queryByTestId('skills-filter-empty')).toBeNull();
});

it('opens the Needs setup group, shows what a blocked skill needs, and offers details, key link and readiness check', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Linking } = require('react-native');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  resetStores([
    skill('blocked-helper', { description: 'Use a keyed service.', enabled: false, requiresSecrets: ['OPENAI_API_KEY'] }),
  ]);

  const screen = rtl.render(React.createElement(SkillsScreen));
  expect(screen.getByTestId('skill-setup-card')).toBeTruthy();
  expect(screen.queryByTestId('skill-setup-item-blocked-helper')).toBeNull();
  expect(screen.getByTestId('skill-setup-toggle').props.accessibilityState).toMatchObject({ expanded: false });

  rtl.fireEvent.press(screen.getByTestId('skill-setup-toggle'));
  expect(screen.getByTestId('skill-setup-toggle').props.accessibilityState).toMatchObject({ expanded: true });
  expect(screen.getByTestId('skill-setup-item-blocked-helper')).toBeTruthy();
  expect(String(screen.getByTestId('skill-setup-needs-blocked-helper').props.children)).toMatch(/Needs API key OPENAI_API_KEY/);

  rtl.fireEvent.press(screen.getByTestId('setup-skill-key-link-blocked-helper'));
  expect(openURL).toHaveBeenCalledWith('https://platform.openai.com/api-keys');

  rtl.fireEvent.press(screen.getByLabelText('Show blocked-helper'));
  expect(screen.getByTestId('setup-skill-readiness-check-blocked-helper')).toBeTruthy();
  expect(screen.getByTestId('setup-skill-details-switch-blocked-helper')).toBeTruthy();
  openURL.mockRestore();
});

it('searches bundled pack skills from the top search box and filters pack results', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  resetStores([]);

  const screen = rtl.render(React.createElement(SkillsScreen));
  expect(screen.queryByTestId('pack-skill-row-break-even-calc')).toBeNull();
  rtl.fireEvent.changeText(screen.getByTestId('skill-search-input'), 'break-even-calc');
  await rtl.waitFor(() => expect(screen.getByTestId('pack-skill-row-break-even-calc')).toBeTruthy(), { timeout: 20000 });
  expect(screen.getByTestId('skill-pack-count').props.children).toMatch(/No bundled pack skill matches|Showing/);
  expect(screen.queryByTestId('skill-pack-search')).toBeNull();
  expect(screen.queryByTestId('skills-filter-empty')).toBeNull();

  rtl.fireEvent.changeText(screen.getByTestId('skill-search-input'), 'zzzz-no-pack-skill');
  await rtl.waitFor(() => expect(String(screen.getByTestId('skill-pack-count').props.children)).toMatch(/No bundled pack skill matches your search/), { timeout: 20000 });
  await rtl.waitFor(() => expect(screen.getByTestId('skills-filter-empty')).toBeTruthy(), { timeout: 20000 });
  expect(screen.queryByTestId('pack-skill-row-break-even-calc')).toBeNull();
});
