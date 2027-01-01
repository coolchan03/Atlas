/** Accessibility labels and states on the offline emergency tools. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { seedApp } from '../../harness/monkeySeed';

it('labels the emergency menu and checklist controls for screen readers', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  seedApp('full');
  const { AtlasEmergencyTools } = require('../../../src/components/AtlasEmergencyTools');
  const view = rtl.render(React.createElement(AtlasEmergencyTools, { visible: true, onClose: jest.fn() }));

  expect(view.getByText('Emergency tools').props.accessibilityRole).toBe('header');
  expect(view.getByLabelText('Back').props.accessibilityRole).toBe('button');
  const checklists = view.getByLabelText(/^Kit checklists\./);
  expect(checklists.props.accessibilityRole).toBe('button');
  rtl.fireEvent.press(checklists);

  expect(view.getByLabelText('New checklist item')).toBeTruthy();
  expect(view.getByLabelText('Add checklist item').props.accessibilityState).toMatchObject({ disabled: true });
  rtl.fireEvent.changeText(view.getByLabelText('New checklist item'), 'Matches');
  expect(view.getByLabelText('Add checklist item').props.accessibilityState).toMatchObject({ disabled: false });
});
