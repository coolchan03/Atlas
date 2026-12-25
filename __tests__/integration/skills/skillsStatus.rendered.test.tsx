/** Skills screen status labels and pre-add permissions (audit NBUG-06). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const upload = async (screen: any, fireEvent: any, text: string) => {
  if (!screen.queryByTestId('skill-paste')) fireEvent.press(screen.getByTestId('skill-add-own'));
  fireEvent.changeText(screen.getByTestId('skill-paste'), text);
  fireEvent.press(screen.getByTestId('skill-preview-button'));
};

it('shows Instruction-only, Needs setup and Unavailable labels with exact missing dependencies', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [] });
  const screen = render(React.createElement(SkillsScreen));

  // Ready-made instruction skill: Recipe only and manual workflow.
  fireEvent.press(screen.getByTestId('skill-category-explain'));
  expect(screen.getByTestId('skill-status-summarize').props.children).toBe('Recipe only');
  expect(screen.getByTestId('skill-adapter-summarize').props.children.join('')).toMatch(/Manual workflow/);
  expect(screen.getByTestId('skill-health-summarize').props.children).toMatch(/text instructions only, nothing is run/);
  expect(screen.getByTestId('skill-license-summarize').props.children.join('')).toMatch(/MIT/);

  fireEvent.press(screen.getByTestId('skill-add-own'));

  // Instruction-only preview shows the permission manifest before adding.
  await upload(screen, fireEvent, '---\nname: plain-notes\ndescription: Turn rough notes into short plain notes.\n---\nGroup related items and list them.');
  await waitFor(() => expect(screen.getByTestId('skill-preview')).toBeTruthy());
  expect(screen.getByTestId('skill-preview-status').props.children.join('')).toMatch(/Status: Recipe only/);
  expect(screen.getByTestId('skill-permissions').props.children).toBeTruthy();
  expect(screen.getByText(/Follow the text instructions in SKILL\.md \(plain-notes\)/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('skill-add'));

  // Missing runtime program: Needs setup with exact missing dependency.
  await upload(screen, fireEvent, '---\nname: weather-check\ndescription: Get the forecast for a city.\nmetadata: {"openclaw":{"requires":{"bins":["curl"]}}}\n---\nRun curl to fetch the forecast.');
  await waitFor(() => expect(screen.getByText('Add /weather-check?')).toBeTruthy());
  expect(screen.getByTestId('skill-preview-status').props.children.join('')).toMatch(/Status: Needs setup/);
  expect(screen.getByTestId('skill-preview-missing').props.children.join('')).toMatch(/program curl/);
  fireEvent.press(screen.getByTestId('skill-cancel'));

  // Script-backed pack: Unavailable and never labelled Ready.
  await upload(screen, fireEvent, '---\nname: social-fetch\ndescription: Fetch public social posts for a topic.\n---\nRun scripts/fetch.py to collect public posts.');
  await waitFor(() => expect(screen.getByText('Add /social-fetch?')).toBeTruthy());
  expect(screen.getByTestId('skill-preview-status').props.children.join('')).toMatch(/Status: Unavailable/);
  expect(screen.getByTestId('skill-preview-missing').props.children.join('')).toMatch(/script scripts\/fetch\.py/);
  expect(screen.getByTestId('skill-preview-warning').props.children).toMatch(/Atlantis does not install or run/);
  fireEvent.press(screen.getByTestId('skill-add'));

  // Installed own skills keep the same labels in their list rows.
  fireEvent.press(screen.getByTestId('skill-category-own'));
  expect(screen.getByTestId('skill-status-plain-notes').props.children).toBe('Recipe only');
  expect(screen.getByTestId('skill-status-social-fetch').props.children).toBe('Unavailable');
  expect(screen.getByTestId('skill-missing-social-fetch').props.children.join(' ')).toMatch(/script scripts\/fetch\.py/);
});
