/** Plan the days: with a trip started, add places (typed and AI-suggested), pick a city, see days with times and what did not fit, and add packing suggestions to the Trip kit list without repeats. */
import { installNativeBoundary, GB, MB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav }));

it('builds days from places, takes AI ideas, and adds packing items once', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { useTrips } = require('../../src/trip/store');
  const { ItineraryScreen } = require('../../src/trip/ItineraryScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * MB);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * MB })], activeModelId: 'llm' });
  useTrips.setState({ trips: [], activeId: null });
  const empty = rtl.render(React.createElement(ItineraryScreen));
  expect(empty.getByTestId('it-no-trip')).toBeTruthy();
  empty.unmount();

  const id = useTrips.getState().start('Paris', 'fr-FR', 'EUR');
  const view = rtl.render(React.createElement(ItineraryScreen));
  rtl.fireEvent.changeText(view.getByTestId('it-city'), 'paris');
  rtl.fireEvent.press(view.getByTestId('it-city-Paris'));
  expect(useTrips.getState().trips[0].destination).toMatchObject({ name: 'Paris' });

  rtl.fireEvent.changeText(view.getByTestId('it-place'), 'Louvre');
  rtl.fireEvent.changeText(view.getByTestId('it-minutes'), '480');
  rtl.fireEvent.press(view.getByTestId('it-add'));
  rtl.fireEvent.press(view.getByTestId('it-days-down')); rtl.fireEvent.press(view.getByTestId('it-days-down')); rtl.fireEvent.press(view.getByTestId('it-days-down')); // 3 -> 1 day (never below 1)
  expect(view.getByTestId('it-days').props.children.join('')).toBe('1 day');
  expect(view.getByTestId('it-day-1')).toBeTruthy();
  expect(view.getByText(/^09:00-17:00 +Louvre/)).toBeTruthy();

  boundary.llama!.scriptCompletion({ text: 'Sure, here you go:\n1. Eiffel Tower | 120\n2. Musee d\'Orsay | 180' });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('it-suggest')); });
  rtl.fireEvent.press(await view.findByTestId('it-idea-Eiffel Tower'));
  expect(useTrips.getState().trips[0].places.map((p: { name: string }) => p.name)).toEqual(['Louvre', 'Eiffel Tower']);
  expect(view.getByTestId('it-left-out').props.children.join('')).toMatch(/Eiffel Tower/); // 8 + 2 hours do not fit in a 9 hour day

  rtl.fireEvent.press(view.getByTestId('it-activity-city'));
  rtl.fireEvent.press(view.getByTestId('it-pack'));
  expect(useTrips.getState().trips[0].packing.some((p: { text: string }) => p.text === 'Day bag')).toBe(true);
  expect(useTrips.getState().trips[0].packing.filter((p: { text: string }) => p.text === 'Passport or ID')).toHaveLength(1); // already on the starter list
  rtl.fireEvent.press(view.getByTestId('it-pack'));
  expect(view.getByTestId('it-note').props.children).toMatch(/^0 items added/);
  expect(id).toBeTruthy();
}, 60000);
