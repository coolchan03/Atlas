/** Starting a page watch from the Earnings page or Competitor pricing idea: the form opens as a watch with a prompt that says what counts as a change, and saves once an address is typed. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('opens a watch with the earnings prompt and saves it when a web address is typed', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ScheduleScreen } = require('../../../src/schedule/ScheduleScreen');
  const { useSchedule } = require('../../../src/schedule/store');
  useSchedule.setState({ tasks: [] });
  const view = rtl.render(React.createElement(ScheduleScreen));

  rtl.fireEvent.press(view.getByTestId('idea-earnings-page'));
  expect(view.getByTestId('task-name').props.value).toBe('Earnings page');
  expect(view.getByTestId('task-prompt').props.value).toContain('"was X, now Y"');

  rtl.fireEvent.changeText(view.getByTestId('task-url'), 'https://investors.example.com/results');
  rtl.fireEvent.press(view.getByTestId('task-save'));
  expect(useSchedule.getState().tasks[0]).toMatchObject({ name: 'Earnings page', kind: 'watch', url: 'https://investors.example.com/results', repeat: 'daily', hour: 8 });
});

it('offers the competitor pricing idea with its own prompt', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ScheduleScreen } = require('../../../src/schedule/ScheduleScreen');
  const view = rtl.render(React.createElement(ScheduleScreen));
  rtl.fireEvent.press(view.getByTestId('idea-competitor-pricing'));
  expect(view.getByTestId('task-prompt').props.value).toContain('plan whose price');
});
