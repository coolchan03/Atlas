import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { WidgetDesignerScreen } from '../../../src/widgets/WidgetDesignerScreen';
import { useCustomWidget } from '../../../src/widgets/customStore';
import { DEFAULT_DESIGN } from '../../../src/widgets/design';
import { flattenDesign } from '../../../src/widgets/customWidget';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn() }) }));

beforeEach(() => useCustomWidget.setState({ design: DEFAULT_DESIGN, granted: ['schedule'] }));

test('an element is added, shown in the preview, and moved out of the widget when removed', async () => {
  const { getByTestId, getByText, queryByTestId } = render(<WidgetDesignerScreen />);
  fireEvent.press(getByTestId('widget-add-fixed'));
  fireEvent.changeText(getByTestId('widget-text-2'), 'Water the plants');
  await waitFor(() => expect(getByText('Water the plants')).toBeTruthy());
  fireEvent.press(getByTestId('widget-remove-2'));
  await waitFor(() => expect(queryByTestId('widget-element-2')).toBeNull());
});

test('a source that is not allowed shows why in the preview instead of a blank widget', async () => {
  const { getByTestId, getAllByText } = render(<WidgetDesignerScreen />);
  fireEvent.press(getByTestId('widget-permission-schedule'));
  await waitFor(() => expect(getAllByText(/Blocked: needs permission: schedule/).length).toBeGreaterThan(0));
});

test('a bad background color is replaced, so it never reaches the phone', () => {
  useCustomWidget.getState().setDesign({ background: { color: 'red', opacity: 5 } });
  expect(useCustomWidget.getState().design.background).toEqual({ color: '#000000', opacity: 1 });
});

test('the first text is the title and the rest become the body', () => {
  const payload = flattenDesign(DEFAULT_DESIGN, [
    { kind: 'text', text: 'Next up', size: 'title', color: '#FF0000', align: 'start' },
    { kind: 'list', items: ['08:00  Brief', '09:00  Walk'], color: '#00FF00' },
    { kind: 'blocked', reason: 'no data source named "x"' },
  ]);
  expect(payload.title).toBe('Next up');
  expect(payload.lines).toEqual(['08:00 Brief', '09:00 Walk', 'Blocked: no data source named "x"']);
  expect(payload).toMatchObject({ titleColor: '#FF0000', bodyColor: '#00FF00' });
});

it('the name keeps its spaces as they are typed and can be cleared, and a colour is taken once it is whole', () => {
  const view = render(<WidgetDesignerScreen />);
  const name = view.getByTestId('widget-name');
  fireEvent.changeText(name, '');
  expect(view.getByTestId('widget-name').props.value).toBe('');
  fireEvent.changeText(name, 'My ');
  expect(view.getByTestId('widget-name').props.value).toBe('My ');
  fireEvent.changeText(view.getByTestId('widget-background'), '#12');
  expect(view.getByTestId('widget-background').props.value).toBe('#12');
  fireEvent.changeText(view.getByTestId('widget-background'), '#123456');
  fireEvent(view.getByTestId('widget-background'), 'blur');
  expect(view.getByTestId('widget-background').props.value).toBe('#123456');
});
