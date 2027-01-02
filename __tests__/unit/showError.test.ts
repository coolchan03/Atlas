import { Alert } from 'react-native';

jest.mock('../../src/atlasTools/supportReport', () => ({ shareErrorReport: jest.fn(async () => true) }));

import { showError } from '../../src/utils/showError';
import { shareErrorReport } from '../../src/atlasTools/supportReport';

it('offers Share details that sends the redacted error plus logs', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const err = new Error('network unreachable');
  showError('Import failed', err);
  expect(alert).toHaveBeenCalledTimes(1);
  const buttons = alert.mock.calls[0][2] as Array<{ text?: string; onPress?: () => void }>;
  const share = buttons.find((button) => button.text === 'Share details');
  expect(share).toBeTruthy();
  share?.onPress?.();
  expect(shareErrorReport).toHaveBeenCalledWith('Import failed', err);
  alert.mockRestore();
});
