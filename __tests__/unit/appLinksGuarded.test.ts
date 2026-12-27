/** Audit A15: legacy app links navigate through the guarded navigation helpers, not raw navigation. */
const mockNavigateGuarded = jest.fn(async (..._args: unknown[]) => true);
const mockOpenScreenGuarded = jest.fn(async (..._args: unknown[]) => true);

jest.mock('../../src/navigation/navigateGuarded', () => ({
  navigateGuarded: (...args: unknown[]) => mockNavigateGuarded(...args),
  openScreenGuarded: (...args: unknown[]) => mockOpenScreenGuarded(...args),
}));
jest.mock('../../src/utils/navigationRef', () => ({ navigationRef: { isReady: () => true, navigate: jest.fn() } }));
jest.mock('../../src/stores', () => ({
  useAppStore: { getState: () => ({ activeModelId: null, downloadedModels: [] }) },
  useAuthStore: { getState: () => ({ isEnabled: false, isLocked: false }) },
  useChatStore: { getState: () => ({ createConversation: jest.fn(() => 'chat-1') }) },
}));

import { openAppLink } from '../../src/navigation/appLinks';

beforeEach(() => {
  mockNavigateGuarded.mockClear();
  mockOpenScreenGuarded.mockClear();
});

it('sends restored hub and tool links through the guards and ignores unknown links', () => {
  openAppLink('atlas://app/backup-servers');
  expect(mockNavigateGuarded).toHaveBeenLastCalledWith('ModelHub', { tab: 'backup' });
  openAppLink('atlas://app/settings');
  expect(mockOpenScreenGuarded).toHaveBeenLastCalledWith('Main', { screen: 'SettingsTab' });
  openAppLink('atlas://app/widgets');
  expect(mockNavigateGuarded).toHaveBeenLastCalledWith('WidgetStudio');
  openAppLink('atlas://app/skills');
  expect(mockNavigateGuarded).toHaveBeenLastCalledWith('Skills');
  const calls = mockNavigateGuarded.mock.calls.length + mockOpenScreenGuarded.mock.calls.length;
  openAppLink('atlas://app/delete-everything');
  expect(mockNavigateGuarded.mock.calls.length + mockOpenScreenGuarded.mock.calls.length).toBe(calls);
});
