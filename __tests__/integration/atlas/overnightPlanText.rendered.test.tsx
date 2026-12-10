/**
 * The overnight plan can be edited as plain text: the steps show as lines, and Apply keeps the steps it can read and says which
 * lines it could not. Mounts the real plan builder; the stores are the real ones.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

it('shows the plan as lines, applies edited lines, and names the line it cannot read', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { PlanBuilder } = require('../../../src/overnight/PlanBuilder');
  const onChange = jest.fn();
  const view = rtl.render(React.createElement(PlanBuilder, { items: [{ kind: 'briefing' }], onChange, disabled: false }));

  rtl.fireEvent.press(view.getByTestId('plan-text-open'));
  expect(view.getByTestId('plan-text').props.value).toBe('briefing');

  rtl.fireEvent.changeText(view.getByTestId('plan-text'), 'briefing at 07:30\nvacation: French\nmusic: rain');
  rtl.fireEvent.press(view.getByTestId('plan-text-apply'));

  expect(onChange).toHaveBeenLastCalledWith([{ kind: 'briefing', notBefore: '07:30' }, { kind: 'vacation', language: 'French' }]);
  expect(view.getAllByTestId('plan-text-problem')[0].props.children).toContain('start the line with');
});
