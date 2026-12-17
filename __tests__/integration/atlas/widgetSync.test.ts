/**
 * The home-screen widget: whatever the app sets is handed to the phone's widget, and again on every change. Fakes only the
 * native module (the device boundary).
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

it('hands the widget its content at start, and again each time the content changes', async () => {
  const { NativeModules } = require('react-native');
  const setContent = jest.fn(async () => true);
  NativeModules.AtlasWidgets = { setContent };
  const { useWidgetContent } = require('../../../src/widgets/store');
  const { startWidgetSync } = require('../../../src/widgets/sync');

  startWidgetSync();
  expect(setContent).toHaveBeenLastCalledWith(JSON.stringify({ title: 'Atlantis', lines: [] }));

  useWidgetContent.getState().setContent({ title: 'Today', lines: ['Walk the dog', 'Call Mom'] });
  expect(setContent).toHaveBeenLastCalledWith(JSON.stringify({ title: 'Today', lines: ['Walk the dog', 'Call Mom'] }));
});

it('does nothing and does not fail on a phone with no widget support', async () => {
  const { NativeModules } = require('react-native');
  delete NativeModules.AtlasWidgets;
  const { pushWidget } = require('../../../src/widgets/sync');
  await expect(pushWidget({ title: 'Atlantis', lines: [] })).resolves.toBe(false);
});
