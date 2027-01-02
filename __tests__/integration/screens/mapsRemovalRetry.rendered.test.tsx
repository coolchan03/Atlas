/** Map deletion: a silent file-delete failure keeps the map row, shows why, and retries (audit finding 30). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { seedApp } from '../../harness/monkeySeed';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => undefined }),
  useRoute: () => ({ params: {} }),
}));

async function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  seedApp('full');
  const rn = require('react-native');
  rn.UIManager.hasViewManagerConfig = () => true;
  jest.spyOn(rn, 'requireNativeComponent').mockImplementation((() => 'AtlasMapView') as never);
  const maps = require('../../../src/atlasMaps/maps');
  jest.spyOn(maps, 'watchPosition').mockImplementation(async () => () => undefined);
  maps.useMaps.setState({ current: null, external: [], lastFix: null, waypoints: [] });
  const RNFS = require('react-native-fs');
  let exists = true;
  (RNFS.exists as jest.Mock).mockImplementation(async () => exists);
  let installed = [{ path: '/docs/maps/state.map', name: 'State', size: 1000 }];
  jest.spyOn(maps, 'installedMaps').mockImplementation(async () => installed);
  jest.spyOn(maps, 'deleteMap').mockImplementation(async () => undefined); // resolves without deleting, like maps.ts
  const { MapsScreen } = require('../../../src/screens/MapsScreen');
  const view = rtl.render(React.createElement(MapsScreen));
  await rtl.act(async () => { await new Promise((r) => setImmediate(r)); });
  return { view, rtl, rn, setExists: (v: boolean) => { exists = v; }, clearInstalled: () => { installed = []; } };
}

it('keeps the map row and error when the file is still there, then removes it on retry', async () => {
  const { view, rtl, rn, setExists, clearInstalled } = await setup();
  const alert = jest.spyOn(rn.Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons?: Array<{ text?: string; onPress?: () => void }>) => {
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();
  }) as any);

  await rtl.act(async () => { rtl.fireEvent.press(view.getByText('Get a map')); });
  await rtl.waitFor(() => expect(view.getByTestId('map-delete-State')).toBeTruthy());

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('map-delete-State')); });
  await rtl.waitFor(() => expect(view.getByTestId('maps-delete-error')).toBeTruthy());
  expect(view.getByTestId('maps-delete-error')).toHaveTextContent(/still on this phone/);
  expect(view.getByTestId('maps-delete-error')).toHaveTextContent(/kept so you can retry/);
  expect(view.getByTestId('map-delete-State')).toBeTruthy();
  const retry = view.getByTestId('maps-delete-retry');
  expect(require('react-native').StyleSheet.flatten(retry.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(retry.props.accessibilityLabel).toBe('Retry deleting map');

  setExists(false);
  clearInstalled();
  await rtl.act(async () => { rtl.fireEvent.press(retry); });
  await rtl.waitFor(() => expect(view.queryByTestId('map-delete-State')).toBeNull());
  expect(view.queryByTestId('maps-delete-error')).toBeNull();
  alert.mockRestore();
});
