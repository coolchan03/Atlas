/** Branch comparison sheet: readable headings and a clear message when two replies are not available. */
import React from 'react';
import { render } from '@testing-library/react-native';

const mockBranchComparison = jest.fn();

jest.mock('react-native-vector-icons/Feather', () => 'Icon');
jest.mock('../../../../src/components/AppSheet', () => ({
  AppSheet: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../../src/stores/chatStore', () => ({
  useChatStore: (select: (state: { conversations: unknown[] }) => unknown) => select({ conversations: [] }),
}));
jest.mock('../../../../src/stores/projectStore', () => ({
  useProjectStore: (select: (state: { projects: unknown[] }) => unknown) => select({ projects: [] }),
}));
jest.mock('../../../../src/services/chatBranches', () => ({
  branchComparison: (...args: unknown[]) => mockBranchComparison(...args),
}));

import { BranchComparisonSheet } from '../../../../src/screens/ChatScreen/BranchComparisonSheet';

describe('BranchComparisonSheet', () => {
  beforeEach(() => {
    mockBranchComparison.mockReset();
  });

  it('labels the question and both replies as headings', () => {
    mockBranchComparison.mockReturnValue({
      prompt: 'Which plan is safer?',
      original: { model: 'Model A', text: 'Plan A' },
      alternative: { model: 'Model B', text: 'Plan B' },
    });
    const view = render(<BranchComparisonSheet id="chat-1" onClose={jest.fn()} />);
    expect(view.getByTestId('branch-comparison')).toBeTruthy();
    expect(view.getByRole('header', { name: 'Question' })).toBeTruthy();
    expect(view.getByRole('header', { name: 'Original' })).toBeTruthy();
    expect(view.getByRole('header', { name: 'Branch' })).toBeTruthy();
    expect(view.getByText('Which plan is safer?')).toBeTruthy();
    expect(view.getByText('Plan B')).toBeTruthy();
  });

  it('explains when there is no pair of completed replies to compare', () => {
    mockBranchComparison.mockReturnValue(null);
    const view = render(<BranchComparisonSheet id="chat-1" onClose={jest.fn()} />);
    expect(view.getByText(/Two completed replies/)).toBeTruthy();
    expect(view.queryByRole('header', { name: 'Question' })).toBeNull();
  });
});
