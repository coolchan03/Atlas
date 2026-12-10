import { Linking } from 'react-native';
import { executeToolCall } from '../../../src/services/tools/handlers';

it('opens a draft in the messages app and sends nothing itself', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
  const result = await executeToolCall({ id: 'd1', name: 'draft_message', arguments: { kind: 'text', to: '+15550100', body: 'Running late' } });

  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL.mock.calls[0][0]).toMatch(/^sms:\+15550100\?body=Running%20late$/);
  expect(result.content).toMatch(/Nothing is sent until the user presses send there/);
  openURL.mockRestore();
});
