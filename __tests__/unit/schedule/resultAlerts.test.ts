import { NativeModules, Platform } from 'react-native';
import { notifyResult, resultNotice, useResultAlerts, PREVIEW_CHARS } from '../../../src/schedule/resultAlerts';
import { useQuietHours, DEFAULT_QUIET_HOURS } from '../../../src/schedule/quietHours';

const postAlert = jest.fn(async () => true);
beforeEach(() => {
  postAlert.mockClear();
  (NativeModules as any).AtlasTaskAlarms = { postAlert };
  (Platform as any).OS = 'android';
  useResultAlerts.setState({ enabled: true });
  useQuietHours.setState({ quiet: DEFAULT_QUIET_HOURS });
});

it('shows the start of what was found, with markdown taken out', () => {
  const n = resultNotice('Watch: prices', '## Change\n\n**Price** dropped to $40. See [the page](https://x.test).\n```js\ncode\n```');
  expect(n.title).toBe('Atlantis: Watch: prices');
  expect(n.body).toBe('Change Price dropped to $40. See the page.');
  expect(resultNotice('T', 'x'.repeat(400)).body).toHaveLength(PREVIEW_CHARS);
  expect(resultNotice('T', '   ').body).toMatch(/ready/);
});

it('posts a notice, and stays quiet when switched off or in quiet hours', async () => {
  await expect(notifyResult('Briefing', 'Three things today.')).resolves.toBe(true);
  expect(postAlert).toHaveBeenCalledWith(expect.stringMatching(/^result-/), 'Atlantis: Briefing', 'Three things today.');
  useResultAlerts.setState({ enabled: false });
  await expect(notifyResult('Briefing', 'x')).resolves.toBe(false);
  useResultAlerts.setState({ enabled: true });
  useQuietHours.setState({ quiet: { enabled: true, startMinute: 0, endMinute: 1439 } });
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  await expect(notifyResult('Briefing', 'x', noon.getTime())).resolves.toBe(false);
  expect(postAlert).toHaveBeenCalledTimes(1);
});
