/** Audit A12 UI: a Windows user consents before Atlantis asks where a skill's program is. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('asks for consent, checks one program, records it and shows the result', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const ext = jest.fn(async (_channel: string, req: { name: string }) => ({
    name: req.name, supported: true, available: true, detail: 'Found node at C:\\Program Files\\nodejs\\node.exe.',
  }));
  (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', ext };
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  const { useProgramChecks } = require('../../../src/skills/programChecks');
  useProgramChecks.setState({ programs: {} });
  useAcceptanceStore.setState({ receipts: [] });
  useSkills.setState({
    skills: [{
      name: 'node-skill', description: 'Make a report with Node.', body: 'Run node report.js.', userInvocable: true,
      needs: ['node'], license: 'MIT', enabled: false, addedAt: 1,
    }],
    archived: [], retention: { maxActive: 50, autoArchive: true }, lastArchiveNotice: null,
  });

  const screen = rtl.render(React.createElement(SkillsScreen));
  rtl.fireEvent.press(screen.getByTestId('skill-category-own'));
  rtl.fireEvent.press(screen.getByText(/^\/node-skill$/));
  expect(ext).not.toHaveBeenCalled();
  rtl.fireEvent.press(screen.getByTestId('skill-program-check-node-skill'));
  expect(alert).toHaveBeenCalledTimes(1);
  expect(String((alert as jest.Mock).mock.calls[0][1])).toMatch(/does not install or run anything/);
  expect(ext).not.toHaveBeenCalled();

  const buttons = (alert as jest.Mock).mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
  expect(buttons.map((button) => button.text)).toEqual(['Cancel', 'Check']);
  await rtl.act(async () => { buttons.find((button) => button.text === 'Check')?.onPress?.(); });
  await rtl.waitFor(() => expect(screen.getByTestId('skill-program-result-node-skill')).toBeTruthy());
  expect(ext).toHaveBeenCalledWith('program:check', { name: 'node' });
  expect(useProgramChecks.getState().programs.node).toMatchObject({ present: true });
  expect(screen.getByTestId('skill-program-result-node-skill-node').props.children).toMatch(/node: present/);
  expect(screen.getByTestId('skill-setup-node-skill').props.children.join('')).toMatch(/Kind: Executable/);

  alert.mockRestore();
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});
