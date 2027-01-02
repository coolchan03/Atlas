/** Skills screen polish: pack preview clears after add, readiness errors show, retention rejects fractions. */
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

const resetSkills = () => {
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [], archived: [], retention: { maxActive: 20, autoArchive: true }, lastArchiveNotice: null });
  return useSkills;
};

it('closes the pack preview after the person adds the pack', async () => {
  installNativeBoundary({ fs: true });
  requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { render, fireEvent, waitFor } = requireRTL();
  const useSkills = resetSkills();
  const dir = `${RNFS.DocumentDirectoryPath}/polish-pack`;
  await RNFS.writeFile(`${dir}/draft-email.md`, '---\nname: draft-email\ndescription: Write a short, clear email from rough notes.\n---\nAsk who it is for, then write the email.', 'utf8');
  await RNFS.writeFile(`${dir}/tidy-notes.md`, '---\nname: tidy-notes\ndescription: Turn messy notes into a clean list.\n---\nGroup related items and give each a heading.', 'utf8');
  mockPicked = ['draft-email.md', 'tidy-notes.md'].map((name) => ({ uri: `file://${dir}/${name}`, name }));

  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.press(screen.getByTestId('skill-pack-choose'));
  await waitFor(() => expect(screen.getByTestId('skill-pack-preview')).toBeTruthy());
  fireEvent.press(screen.getByTestId('skill-pack-add'));
  expect(screen.queryByTestId('skill-pack-preview')).toBeNull();
  expect(useSkills.getState().skills.map((s: { name: string }) => s.name).sort()).toEqual(['draft-email', 'tidy-notes']);
  mockPicked = null;
});

it('shows a plain error when Check readiness throws instead of an unhandled rejection', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useAcceptanceStore.setState({ receipts: [] });
  const probes = require('../../../src/acceptance/probes');
  const spy = jest.spyOn(probes, 'runSkillReadinessCheck').mockRejectedValueOnce(new Error('probe failed'));
  const useSkills = resetSkills();
  useSkills.setState({
    skills: [{
      name: 'plain-helper', description: 'Write a short plain answer.', body: 'Answer in two sentences.',
      userInvocable: true, needs: [], license: 'MIT', enabled: true, addedAt: 1,
    }],
  });

  const screen = rtl.render(React.createElement(SkillsScreen));
  rtl.fireEvent.press(screen.getByTestId('skill-category-own'));
  rtl.fireEvent.press(screen.getByLabelText('Show plain-helper'));
  rtl.fireEvent.press(screen.getByTestId('skill-readiness-check-plain-helper'));
  await rtl.waitFor(() => {
    expect(String(screen.getByTestId('skill-readiness-result-plain-helper').props.children)).toBe('Readiness check failed: probe failed');
  });
  spy.mockRestore();
});

it('rejects a fractional active limit without changing the stored value', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const useSkills = resetSkills();
  useSkills.setState({ retention: { maxActive: 20, autoArchive: true } });

  const screen = rtl.render(React.createElement(SkillsScreen));
  rtl.fireEvent.changeText(screen.getByTestId('skills-retention-limit'), '1.5');
  rtl.fireEvent.press(screen.getByTestId('skills-retention-apply'));
  expect(alert).toHaveBeenCalledWith('Enter a whole number', expect.stringMatching(/whole number from 1 to 5000/));
  expect(useSkills.getState().retention.maxActive).toBe(20);
  alert.mockRestore();
});
