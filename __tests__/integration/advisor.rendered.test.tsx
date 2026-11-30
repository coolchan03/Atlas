/** The model advisor screen: pick a job, see which of the phone's models suits it and why, load one after being asked. Fakes the device's memory reading. */
import { installNativeBoundary, GB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('recommends the right model for a job, marks what is too big, and loads the chosen one only after a yes', async () => {
  installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 16 * GB, availBytes: 11 * GB } });
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { activeModelService } = require('../../src/services/activeModelService');
  const { AdvisorScreen } = require('../../src/advisor/AdvisorScreen');
  await hardwareService.refreshMemoryInfo();
  const mk = (id: string, gb: number) => createDownloadedModel({ id, name: id, engine: 'llama', filePath: `/m/${id}.gguf`, fileSize: gb * GB });
  useAppStore.setState({ downloadedModels: [mk('small-2b', 1.5), mk('mid-7b', 4.2), mk('huge-30b', 18)], activeModelId: 'small-2b' });
  const load = jest.spyOn(activeModelService, 'loadTextModel').mockResolvedValue(undefined);
  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(((_t: string, _m: unknown, buttons: any) => { buttons?.find((b: any) => b.text === 'Use it')?.onPress?.(); }) as any);

  const screen = rtl.render(React.createElement(AdvisorScreen));
  await rtl.waitFor(() => expect(screen.getByTestId('advisor-spare')).toBeTruthy());
  expect(screen.getByTestId('advisor-fit-small-2b').props.children.join('')).toMatch(/Fits well · loaded now/);
  expect(screen.getByTestId('advisor-fit-huge-30b').props.children.join('')).toMatch(/Too big/);
  expect(screen.getByText(/Best for this: mid-7b/)).toBeTruthy();
  expect(screen.queryByTestId('advisor-use-small-2b')).toBeNull(); // already loaded
  expect(screen.queryByTestId('advisor-use-huge-30b')).toBeNull(); // would not fit

  rtl.fireEvent.press(screen.getByTestId('advisor-job-quick'));
  expect(screen.getByText(/Best for this: small-2b/)).toBeTruthy();
  rtl.fireEvent.press(screen.getByTestId('advisor-job-pictures'));
  expect(screen.getByText(/small-2b has no vision file/)).toBeTruthy();
  expect(screen.getByTestId('advisor-no-model-for-job')).toBeTruthy();
  rtl.fireEvent.press(screen.getByTestId('advisor-job-chat'));
  await rtl.act(async () => { rtl.fireEvent.press(screen.getByTestId('advisor-use-mid-7b')); });
  expect(alert).toHaveBeenCalledWith('Use mid-7b?', expect.stringMatching(/unloaded/), expect.any(Array));
  expect(load).toHaveBeenCalledWith('mid-7b');
  expect(await screen.findByText('mid-7b is ready.')).toBeTruthy();
});

it('says so when there are no models', async () => {
  installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 8 * GB, availBytes: 4 * GB } });
  const rtl = requireRTL();
  const React = require('react');
  require('../../src/stores').useAppStore.setState({ downloadedModels: [], activeModelId: null });
  const screen = rtl.render(React.createElement(require('../../src/advisor/AdvisorScreen').AdvisorScreen));
  expect(screen.getByTestId('advisor-none')).toBeTruthy();
});
