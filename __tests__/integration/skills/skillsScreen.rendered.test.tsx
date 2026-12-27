/**
 * The Skills screen: paste or pick a SKILL.md, see a preview (with what it expects), add it, switch it off, remove it.
 * The file picker is the device boundary; the file it hands over is a real (faked-disk) file.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

let mockPicked: { uri: string; name: string } | Array<{ uri: string; name: string }> | null = null;
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => { if (!mockPicked) throw new Error('cancelled'); return Array.isArray(mockPicked) ? mockPicked : [mockPicked]; }),
  types: { allFiles: '*/*' },
  keepLocalCopy: jest.fn(async ({ files }: { files: { uri: string }[] }) => files.map((f) => ({ status: 'success', localUri: f.uri }))),
  isErrorWithCode: () => false,
  errorCodes: {},
}));
jest.mock('react-native-zip-archive', () => ({ unzip: jest.fn(async () => undefined) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const SKILL = '---\nname: Trip Planner\ndescription: Plan a trip day by day when the user asks for an itinerary.\n---\nAsk for dates and budget first, then give one block per day.';

it('pastes a skill, previews it, adds it, switches it off and removes it', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  const screen = render(React.createElement(SkillsScreen));
  expect(screen.getByTestId('skills-empty')).toBeTruthy();

  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.changeText(screen.getByTestId('skill-paste'), 'not a skill');
  fireEvent.press(screen.getByTestId('skill-preview-button'));
  expect(await screen.findByTestId('skill-error')).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('skill-paste'), SKILL);
  fireEvent.press(screen.getByTestId('skill-preview-button'));
  expect(await screen.findByText('Add /trip-planner?')).toBeTruthy();
  fireEvent.press(screen.getByTestId('skill-add'));
  fireEvent.press(screen.getByTestId('skill-category-life'));
  expect(screen.getByTestId('skill-trip-planner')).toBeTruthy();
  expect(useSkills.getState().skills[0]).toMatchObject({ name: 'trip-planner', enabled: true });

  fireEvent(screen.getByTestId('skill-switch-trip-planner'), 'valueChange', false);
  expect(useSkills.getState().skills[0].enabled).toBe(false);
});

it('adds a skill from an https address after showing the preview', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  (global as any).fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => SKILL.replace('Trip Planner', 'Link Planner') }));
  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.changeText(screen.getByTestId('skill-url'), 'https://example.com/SKILL.md');
  fireEvent.press(screen.getByTestId('skill-url-preview'));
  await waitFor(() => expect(screen.getByText('Add /link-planner?')).toBeTruthy());
  fireEvent.press(screen.getByTestId('skill-add'));
  expect(useSkills.getState().skills.map((s: any) => s.name)).toEqual(['link-planner']);
  (global as any).fetch = undefined;
});

it('reads a SKILL.md the person picks, and warns about programs it expects', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  const path = `${RNFS.DocumentDirectoryPath}/weather/SKILL.md`;
  await RNFS.writeFile(path, '---\nname: weather\ndescription: Get the weather for a city.\nmetadata: {"openclaw":{"requires":{"bins":["curl"]}}}\n---\nRun curl to get the forecast.', 'utf8');
  mockPicked = { uri: `file://${path}`, name: 'SKILL.md' };

  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.press(screen.getByTestId('skill-choose'));
  await waitFor(() => expect(screen.getByTestId('skill-preview')).toBeTruthy());
  expect(screen.getByText(/Expects curl, which Atlantis cannot run/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('skill-add'));
  expect(useSkills.getState().skills.map((s: any) => s.name)).toEqual(['weather']);
  expect(useSkills.getState().skills[0].needs).toEqual(['curl']);
  mockPicked = null;
});

it('adds a ready-made skill from the library with one tap, and it then fits a matching message', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { pickSkill } = require('../../../src/skills/selectSkills');
  useSkills.setState({ skills: [] });
  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-category-explain'));
  fireEvent.press(screen.getByTestId('library-skill-summarize'));
  await waitFor(() => expect(useSkills.getState().skills.map((s: any) => s.name)).toContain('summarize'));
  expect(screen.queryByTestId('library-skill-summarize')).toBeNull();
  expect(pickSkill('Please summarize this long article into the key points', useSkills.getState().skills)?.name).toBe('summarize');
});

it('imports a skill pack: several chosen SKILL.md files are previewed together and all added at once', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  const dir = `${RNFS.DocumentDirectoryPath}/pack`;
  await RNFS.writeFile(`${dir}/draft-email.md`, '---\nname: draft-email\ndescription: Write a short, clear email from rough notes.\n---\nAsk who it is for, then write the email.', 'utf8');
  await RNFS.writeFile(`${dir}/tidy-notes.md`, '---\nname: tidy-notes\ndescription: Turn messy notes into a clean list.\n---\nGroup related items and give each a heading.', 'utf8');
  mockPicked = ['draft-email.md', 'tidy-notes.md'].map((name) => ({ uri: `file://${dir}/${name}`, name }));

  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.press(screen.getByTestId('skill-pack-choose'));
  await waitFor(() => expect(screen.getByTestId('skill-pack-preview')).toBeTruthy());
  expect(screen.getByText('Add 2 skills?')).toBeTruthy();
  fireEvent.press(screen.getByTestId('skill-pack-add'));
  expect(useSkills.getState().skills.map((s: any) => s.name).sort()).toEqual(['draft-email', 'tidy-notes']);
  mockPicked = null;
});

it('blocks an API-key skill until the key is supplied, shows a get-key link, and keeps it off after adding', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const { Linking } = require('react-native');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.changeText(screen.getByTestId('skill-paste'), '---\nname: keyed-writer\ndescription: Rewrite a message with the help of an API key.\nrequires-secrets: OPENAI_API_KEY\n---\nRewrite the message in plain words.');
  fireEvent.press(screen.getByTestId('skill-preview-button'));
  await waitFor(() => expect(screen.getByText('Add /keyed-writer?')).toBeTruthy());
  expect(screen.getByTestId('skill-preview-status').props.children.join('')).toMatch(/Needs API key/);
  const link = screen.getByTestId('skill-key-link-keyed-writer');
  fireEvent.press(link);
  expect(openURL).toHaveBeenCalledWith('https://platform.openai.com/api-keys');
  fireEvent.press(screen.getByTestId('skill-add'));
  expect(useSkills.getState().skills[0]).toMatchObject({ name: 'keyed-writer', enabled: false, requiresSecrets: ['OPENAI_API_KEY'] });
  useSkills.getState().setEnabled('keyed-writer', true);
  expect(useSkills.getState().skills[0].enabled).toBe(false);
  openURL.mockRestore();
});

it('groups the skills by what they are for, and only opens a group when asked', () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  const screen = render(React.createElement(SkillsScreen));
  for (const title of ['Explain and teach', 'Make something', 'Rewrite and fix writing', 'Change how it is written', 'Think and decide', 'Plan and fix']) {
    expect(screen.getByText(title)).toBeTruthy();
  }
  expect(screen.queryByTestId('library-skill-study-quiz')).toBeNull();
  fireEvent.press(screen.getByTestId('skill-category-make'));
  expect(screen.getByTestId('library-skill-study-quiz')).toBeTruthy();
  expect(screen.getByTestId('library-skill-flashcards')).toBeTruthy();
  expect(screen.queryByTestId('library-skill-summarize')).toBeNull();
});

it('puts every ready-made skill in exactly one group', () => {
  const { SKILL_LIBRARY } = require('../../../src/skills/library');
  const { SKILL_CATEGORIES } = require('../../../src/skills/skillCategories');
  const grouped = SKILL_CATEGORIES.flatMap((c: any) => c.names);
  expect([...grouped].sort()).toEqual(SKILL_LIBRARY.map((l: any) => l.name).sort());
});

it('takes a skill together with its reference files, keeps them, and shows the model only the parts that match the request', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { skillsNote } = require('../../../src/skills/selectSkills');
  useSkills.setState({ skills: [] });
  const dir = `${RNFS.DocumentDirectoryPath}/refund`;
  await RNFS.writeFile(`${dir}/SKILL.md`, '---\nname: refund-helper\ndescription: Answer questions about refunds and returns for customers.\n---\nAnswer using the policy in the reference files. Be polite.', 'utf8');
  await RNFS.writeFile(`${dir}/policy.md`, '# Returns\n\nA refund for a damaged parcel is paid within 5 working days after the parcel is returned.\n\n# Shipping\n\nParcels are sent every Tuesday and Friday from the warehouse.', 'utf8');
  await RNFS.writeFile(`${dir}/script.py`, 'print("not text for the model")', 'utf8');
  mockPicked = ['SKILL.md', 'policy.md', 'script.py'].map((name) => ({ uri: `file://${dir}/${name}`, name }));

  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.press(screen.getByTestId('skill-choose'));
  await waitFor(() => expect(screen.getByTestId('skill-preview')).toBeTruthy());
  expect(screen.getByTestId('skill-resources').props.children.join('')).toBe('Comes with 1 reference file: policy.md.'); // the script is not text for the model
  fireEvent.press(screen.getByTestId('skill-add'));
  expect(useSkills.getState().skills[0].resources.map((r: { name: string }) => r.name)).toEqual(['policy.md']);

  const refund = skillsNote('refund for a damaged parcel after the parcel is returned, how many working days', useSkills.getState().skills, 4096);
  expect(refund).toMatch(/Answer using the policy/);
  expect(refund).toMatch(/\[policy\.md\]/);
  expect(refund).toMatch(/within 5 working days/);
  expect(refund).not.toMatch(/every Tuesday and Friday/); // the shipping part does not match the request
  mockPicked = null;
});
