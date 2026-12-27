/** New agent template picker: every template shows and tapping Accountant fills its skills. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

it('lists the templates and passes the chosen template to the form', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentTemplatePicker } = require('../../../src/agents/AgentTemplatePicker');
  const { AGENT_TEMPLATES } = require('../../../src/agents/agentTemplates');
  const onPick = jest.fn();
  const view = rtl.render(React.createElement(AgentTemplatePicker, { onPick }));
  expect(view.getByTestId('agent-templates')).toBeTruthy();
  for (const template of AGENT_TEMPLATES) {
    expect(view.getByTestId(`agent-template-${template.id}`)).toBeTruthy();
  }
  const accountant = view.getByTestId('agent-template-accountant');
  expect(String(accountant.props.children ?? '')).toBeTruthy();
  rtl.fireEvent.press(accountant);
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onPick.mock.calls[0][0]).toMatchObject({
    id: 'accountant',
    name: 'Accountant',
    skills: ['bank-statement-to-csv', 'expense-categorization', 'monthly-close', 'tax-prep'],
  });
  view.unmount();
});
