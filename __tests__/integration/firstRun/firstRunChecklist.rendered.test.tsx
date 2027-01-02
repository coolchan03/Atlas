/**
 * The first-run checklist on screen: each step is listed until the phone has it (a project, a backup, a paired
 * phone) or the person skips it, and the card goes away when nothing is left. The sync service is the device boundary.
 */
import React from 'react';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';
import { FirstRunChecklist } from '../../../src/components/firstRun/FirstRunChecklist';
import { useFirstRunStore } from '../../../src/stores/firstRunStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useBackupReminder } from '../../../src/atlasTools/backupReminder';
import { useAppStore } from '../../../src/stores/appStore';
import { useSkills } from '../../../src/skills/skillsStore';

const mockRefreshPeers = jest.fn(async (): Promise<Array<{ id: string; address: string }>> => []);
jest.mock('../../../src/services/nearbySync', () => ({
  nearbySync: { refreshPeers: (...args: unknown[]) => (mockRefreshPeers as (...a: unknown[]) => Promise<unknown>)(...args) },
}));

beforeEach(() => {
  mockRefreshPeers.mockReset();
  mockRefreshPeers.mockResolvedValue([]);
  useFirstRunStore.setState({ skipped: [] });
  useBackupReminder.setState({ lastBackupAt: null });
  useAppStore.setState({ downloadedModels: [] });
  useSkills.setState({ skills: [] });
  useProjectStore.setState({ projects: useProjectStore.getState().projects.filter((p) => p.id.startsWith('default-')) });
});

describe('first-run checklist', () => {
  it('lists the five steps, and each one disappears when it is done or skipped', async () => {
    const onStepPress = jest.fn();
    const screen = render(<FirstRunChecklist onStepPress={onStepPress} />);
    for (const id of ['pickModel', 'addProject', 'trySkill', 'pairDevice', 'backupLocation']) {
      expect(screen.getByTestId(`first-run-${id}`)).toBeTruthy();
    }

    // A project the person creates: the add-a-project step leaves the list.
    act(() => { useProjectStore.getState().createProject({ name: 'Taxes', description: '', systemPrompt: '', icon: '#1D4ED8' }); });
    expect(screen.queryByTestId('first-run-addProject')).toBeNull();

    // A backup taken: the backup step leaves the list.
    act(() => { useBackupReminder.getState().markBackedUp(); });
    expect(screen.queryByTestId('first-run-backupLocation')).toBeNull();

    // A skill added: the try-a-skill step leaves the list.
    act(() => { useSkills.setState({ skills: [{ name: 'plain-helper', description: 'Help', body: 'Answer.', enabled: true, addedAt: 1 } as any] }); });
    expect(screen.queryByTestId('first-run-trySkill')).toBeNull();

    // A phone paired over the local network is found when the checklist opens: that step leaves too.
    mockRefreshPeers.mockResolvedValue([{ id: 'peer-1', address: '192.168.1.5' }]);
    screen.unmount();
    const again = render(<FirstRunChecklist onStepPress={onStepPress} />);
    await waitFor(() => expect(again.queryByTestId('first-run-pairDevice')).toBeNull());

    // Skipping the model step hides it for good; it is the only step left, so the card goes too.
    fireEvent.press(again.getByLabelText('Skip Pick a model'));
    expect(useFirstRunStore.getState().skipped).toEqual(['pickModel']);
    expect(again.queryByTestId('first-run-checklist')).toBeNull();
  });

  it('opens the screen for a step when the step is pressed', () => {
    const onStepPress = jest.fn();
    const screen = render(<FirstRunChecklist onStepPress={onStepPress} />);
    fireEvent.press(screen.getByText('Add a project'));
    expect(onStepPress).toHaveBeenCalledWith('addProject');
    fireEvent.press(screen.getByText('Try a skill'));
    expect(onStepPress).toHaveBeenCalledWith('trySkill');
  });
});
