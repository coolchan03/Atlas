/**
 * A draft the AI prepares waits in Approvals. Nothing is sent until the person taps Approve, which opens the share sheet.
 * Fakes only the share sheet (the device boundary).
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('keeps a drafted message until the person shares it, and sends nothing itself', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Share } = require('react-native');
  const { queueForApproval } = require('../../../src/services/approvals/approvalQueue');
  const { ApprovalsScreen } = require('../../../src/screens/ApprovalsScreen');
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });

  const reply = queueForApproval({ title: 'Reply to Sam', body: 'Thursday works for me.' });
  expect(reply).toContain('Nothing was sent');
  expect(share).not.toHaveBeenCalled();

  const view = rtl.render(React.createElement(ApprovalsScreen));
  const row = view.getByText('Thursday works for me.');
  expect(row).toBeTruthy();

  const { useApprovalQueue } = require('../../../src/services/approvals/approvalQueue');
  const approveId = useApprovalQueue.getState().items[0].id;
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`approval-approve-${approveId}`)); });
  expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: 'Thursday works for me.' }));
  expect(view.queryByText('Thursday works for me.')).toBeNull();
  expect(view.getByTestId('approvals-empty')).toBeTruthy();
  expect(view.getAllByText('Open Chats').length).toBeGreaterThan(0);
});
