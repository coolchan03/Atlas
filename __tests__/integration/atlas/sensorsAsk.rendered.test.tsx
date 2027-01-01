/**
 * The Sensors screen lets the person ask the loaded model about the live readings. Only the device boundary (sensor
 * module and the model call) is faked. Recent readings, GPS height/speed/accuracy and the question reach the model,
 * and its answer or an actionable error shows on the screen.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockAskModel = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

jest.mock('../../../src/study/engine', () => ({
  askModel: (...args: unknown[]) => mockAskModel(...args),
}));

it('sends recent sensor readings to the model and shows the answer or a clear error', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { NativeModules, Platform } = require('react-native');
  Platform.OS = 'android';
  const listeners: Array<(e: any) => void> = [];
  NativeModules.AtlasSensor = {
    listSensors: jest.fn(async () => [
      { type: 5, name: 'Light sensor', vendor: 'Acme', stringType: 'android.sensor.light' },
      { type: 6, name: 'Barometer', vendor: 'Acme', stringType: 'android.sensor.pressure' },
      { type: 4, name: 'Gyro', vendor: 'Acme', stringType: 'android.sensor.gyroscope' },
    ]),
    startSensor: jest.fn(async () => true),
    stopSensor: jest.fn(async () => true),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  Object.defineProperty(require('react-native'), 'NativeEventEmitter', {
    configurable: true,
    value: function FakeNativeEventEmitter() {
      return {
        addListener: (name: string, fn: (e: any) => void) => { if (name === 'AtlasSensorValue') listeners.push(fn); return { remove: jest.fn() }; },
        removeAllListeners: () => undefined,
      };
    },
  });
  const { SensorsScreen } = require('../../../src/sensors/SensorsScreen');
  const { useMaps } = require('../../../src/atlasMaps/maps');
  useMaps.setState({ lastFix: null, imperial: false });

  const view = rtl.render(React.createElement(SensorsScreen));
  expect(await view.findByTestId('sensor-5')).toBeTruthy();

  // No readings yet: the question box says so and the button is off.
  expect(view.getByTestId('sensor-ask-unavailable')).toBeTruthy();
  expect(view.getByTestId('sensor-ask-summary').props.children).toContain('Waiting for sensor readings');
  expect(view.getByTestId('sensor-ask-button').props.accessibilityState.disabled).toBe(true);

  // GPS arrives, and two rounds of sensor events build history (pressure falling, height steady).
  await rtl.act(async () => {
    useMaps.setState({ lastFix: { lat: 45.5, lon: -122.6, accuracy: 8, altitude: 120, speed: 0, time: Date.now() } });
  });
  const send = async (pressure: number, light: number): Promise<void> => {
    await rtl.act(async () => {
      listeners.forEach((fn) => {
        fn({ type: 6, values: [pressure] });
        fn({ type: 5, values: [light] });
        fn({ type: 4, values: [0.1, 0, 0] });
      });
    });
    await rtl.waitFor(() => expect(view.getByTestId('sensor-value-6').props.children).toBe(`${pressure} hPa`));
  };
  await send(1013.2, 300);
  await send(1010.1, 320);
  await rtl.waitFor(() => expect(view.getByTestId('sensor-ask-summary').props.children).toMatch(/3 sensors with up to the last 2 readings each/));
  expect(view.getByTestId('sensor-ask-summary').props.children).toContain('GPS height, speed and accuracy');
  expect(view.getByTestId('sensor-ask-summary').props.children).toContain('pressure height estimate');
  expect(view.getByTestId('sensor-ask-button').props.accessibilityState.disabled).toBe(false);

  mockAskModel.mockResolvedValueOnce('The air pressure is falling while your GPS height stays the same, so you are probably not climbing. Are you in a lift or inside a building?');
  await rtl.act(async () => { rtl.fireEvent.changeText(view.getByTestId('sensor-ask-question'), 'Am I on a plane?'); });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('sensor-ask-button')); });
  await rtl.waitFor(() => expect(view.getByTestId('sensor-ask-answer')).toBeTruthy());
  expect(view.getByTestId('sensor-ask-answer').props.children).toContain('The air pressure is falling while your GPS height stays the same');

  expect(mockAskModel).toHaveBeenCalledTimes(1);
  const [system, user] = mockAskModel.mock.calls[0] as [string, string];
  expect(system).toContain('ONLY from the sensor data');
  expect(system).toContain('Never invent');
  expect(user).toContain('Air pressure: latest 1010.1 hPa; last 2 readings: 1013.2, 1010.1 hPa');
  expect(user).toContain('GPS: height 120 m; speed 0 km/h; accuracy ±8 m');
  expect(user).toMatch(/Air pressure height estimate: \d+ m above sea level/);
  expect(user).toContain('Question: Am I on a plane?');
  expect(user).not.toMatch(/latitude|longitude|\blat\b|\blon\b/i);
  expect(user).not.toContain('45.5');
  expect(user).not.toContain('122.6');

  // A failure is shown with what to do next.
  mockAskModel.mockRejectedValueOnce(new Error('No model loaded.'));
  await rtl.act(async () => { rtl.fireEvent.changeText(view.getByTestId('sensor-ask-question'), 'What changed?'); });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('sensor-ask-button')); });
  await rtl.waitFor(() => expect(view.getByTestId('sensor-ask-error')).toBeTruthy());
  expect(view.getByTestId('sensor-ask-error').props.children).toContain('No model loaded.');
  expect(view.getByTestId('sensor-ask-error').props.children).toContain('Make sure a text model is loaded in Models');
  expect(view.queryByTestId('sensor-ask-answer')).toBeNull();
});
