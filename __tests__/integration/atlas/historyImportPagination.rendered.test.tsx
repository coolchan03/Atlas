/**
 * History import review: pages through records beyond the 100-row preview and keeps "Select all new" separate from
 * "Select filtered". Every selectable record has a distinct id even when titles repeat.
 */
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { HistoryImportSection } from '../../../src/components/settings/HistoryImportSection';
import { useAuthStore } from '../../../src/stores/authStore';
import { useChatStore } from '../../../src/stores/chatStore';

const mockPick = jest.fn(), mockSave = jest.fn();
jest.mock('../../../src/imports/readExternalHistory', () => ({
  pickExternalHistory: (...args: unknown[]) => mockPick(...args),
  saveExternalHistory: (...args: unknown[]) => mockSave(...args),
}));

function makeChats(count: number, titleFor: (index: number) => string = () => 'Same title') {
  return Array.from({ length: count }, (_, index) => ({
    provider: 'claude' as const,
    key: `import-claude-key-${String(index).padStart(3, '0')}`,
    title: titleFor(index),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    turns: [{ role: 'user' as const, content: `Message ${index}`, timestamp: 1 }],
  }));
}
const previewOf = (chats: ReturnType<typeof makeChats>) => ({ provider: 'claude' as const, chats, skipped: 0, omittedBlocks: 0 });
const importTitle = (screen: any) => screen.getByTestId('history-import').props.accessibilityLabel;

async function openPreview(screen: any) {
  fireEvent.press(screen.getByTestId('history-provider-claude'));
  fireEvent.press(screen.getByTestId('history-pick'));
  await waitFor(() => expect(screen.getByTestId('history-import')).toBeTruthy());
}

function confirmImport(alerts: jest.SpyInstance) {
  const buttons = alerts.mock.calls.at(-1)?.[2] as Array<{ text?: string; onPress?: () => void }> | undefined;
  buttons?.find((button) => button.text === 'Import')?.onPress?.();
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ isEnabled: false, isLocked: false });
  useChatStore.setState({ conversations: [] });
  mockSave.mockReturnValue(1);
});

describe('history import pagination and selection', () => {
  it('pages 101 same-title records with distinct ids and lets both selection buttons reach every page', async () => {
    const parsed = previewOf(makeChats(101));
    mockPick.mockResolvedValue(parsed);
    const alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    try {
      const screen = render(<HistoryImportSection />);
      await openPreview(screen);

      expect(screen.getByTestId('history-page-label')).toHaveTextContent('Page 1 of 2 · 101 records (1–100)');
      expect(screen.getByTestId('history-select-import-claude-key-000')).toBeTruthy();
      expect(screen.queryByTestId('history-select-import-claude-key-100')).toBeNull();
      expect(screen.getByTestId('history-page-prev').props.accessibilityState).toMatchObject({ disabled: true });

      fireEvent.press(screen.getByTestId('history-page-next'));
      expect(screen.getByTestId('history-page-label')).toHaveTextContent('Page 2 of 2 · 101 records (101–101)');
      expect(screen.getByTestId('history-select-import-claude-key-100')).toHaveTextContent(/Message 100/);
      expect(screen.queryByTestId('history-select-import-claude-key-000')).toBeNull();
      expect(screen.getByTestId('history-page-next').props.accessibilityState).toMatchObject({ disabled: true });
      fireEvent.press(screen.getByTestId('history-page-prev'));
      expect(screen.getByTestId('history-page-label')).toHaveTextContent(/Page 1 of 2/);

      fireEvent.press(screen.getByTestId('history-clear-selection'));
      expect(importTitle(screen)).toBe('Import 0 selected');
      fireEvent.press(screen.getByTestId('history-select-all-new'));
      expect(importTitle(screen)).toBe('Import 101 selected');
      fireEvent.press(screen.getByTestId('history-import'));
      confirmImport(alerts);
      expect(mockSave).toHaveBeenCalledTimes(1);
      const savedSet = mockSave.mock.calls[0][1] as Set<string>;
      expect(savedSet.size).toBe(101);
      expect(savedSet.has('import-claude-key-000')).toBe(true);
      expect(savedSet.has('import-claude-key-100')).toBe(true);

      await openPreview(screen);
      fireEvent.press(screen.getByTestId('history-clear-selection'));
      fireEvent.press(screen.getByTestId('history-select-filtered'));
      expect(importTitle(screen)).toBe('Import 101 selected');
      fireEvent.press(screen.getByTestId('history-import'));
      confirmImport(alerts);
      const filteredSet = mockSave.mock.calls[1][1] as Set<string>;
      expect(filteredSet.size).toBe(101);
      expect(filteredSet.has('import-claude-key-000')).toBe(true);
      expect(filteredSet.has('import-claude-key-100')).toBe(true);
    } finally {
      alerts.mockRestore();
    }
  });

  it('separates Select filtered from Select all new across pages and skips already imported ids', async () => {
    const parsed = previewOf(makeChats(150, (index) => (index < 120 ? 'Audit role' : 'Other role')));
    mockPick.mockResolvedValue(parsed);
    useChatStore.setState({ conversations: [{ id: 'import-claude-key-000' } as never] });
    const alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    try {
      const screen = render(<HistoryImportSection />);
      await openPreview(screen);

      expect(screen.getByTestId('history-page-label')).toHaveTextContent('Page 1 of 2 · 150 records (1–100)');
      expect(importTitle(screen)).toBe('Import 149 selected');
      expect(screen.getByTestId('history-select-import-claude-key-000').props.accessibilityState).toMatchObject({ disabled: true });

      fireEvent.changeText(screen.getByTestId('history-filter'), 'audit');
      expect(screen.getByTestId('history-page-label')).toHaveTextContent('Page 1 of 2 · 120 records (1–100)');
      fireEvent.press(screen.getByTestId('history-select-filtered'));
      expect(importTitle(screen)).toBe('Import 119 selected');
      fireEvent.press(screen.getByTestId('history-page-next'));
      expect(screen.getByTestId('history-page-label')).toHaveTextContent('Page 2 of 2 · 120 records (101–120)');
      expect(screen.getByTestId('history-select-import-claude-key-119')).toHaveTextContent(/Audit role/);
      expect(screen.queryByTestId('history-select-import-claude-key-120')).toBeNull();
      fireEvent.press(screen.getByTestId('history-import'));
      confirmImport(alerts);
      const filteredSet = mockSave.mock.calls[0][1] as Set<string>;
      expect(filteredSet.size).toBe(119);
      expect(filteredSet.has('import-claude-key-000')).toBe(false);
      expect(filteredSet.has('import-claude-key-001')).toBe(true);
      expect(filteredSet.has('import-claude-key-119')).toBe(true);
      expect(filteredSet.has('import-claude-key-120')).toBe(false);

      await openPreview(screen);
      fireEvent.changeText(screen.getByTestId('history-filter'), 'nomatch');
      expect(screen.getByTestId('history-page-label')).toHaveTextContent('Page 1 of 1 · 0 records');
      expect(screen.getByTestId('history-no-matches')).toBeTruthy();
      expect(screen.getByTestId('history-select-filtered').props.accessibilityState).toMatchObject({ disabled: true });
      fireEvent.press(screen.getByTestId('history-select-all-new'));
      expect(importTitle(screen)).toBe('Import 149 selected');
    } finally {
      alerts.mockRestore();
    }
  });
});
