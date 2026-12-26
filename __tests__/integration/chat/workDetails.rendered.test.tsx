/**
 * S2-03 full ChatScreen: a finished calculator turn folds its tool call and result into one Work details line. Tapping
 * the line opens the real tool rows; advanced AI usage details open them from the start.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('S2-03 Work details in chat', () => {
  it('folds completed tool work into one expandable Work details line and opens it on tap', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('calculator');
    h.render();

    await h.send('what is 2 + 2', {
      toolCalls: [{ name: 'calculator', arguments: { expression: '2+2' } }],
      content: 'The answer is 4.',
    });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/The answer is 4\./)).not.toBeNull(); });

    const toggle = await h.rtl.waitFor(() => h.view!.getByTestId('work-details-toggle'));
    expect(h.view!.getByTestId('work-details-label')).toHaveTextContent('Work details · 1 step');
    expect(h.view!.queryByTestId('tool-result-label-calculator')).toBeNull();

    h.rtl.fireEvent.press(toggle);
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('tool-result-label-calculator')).not.toBeNull(); });
    expect(h.view!.getByTestId('work-details-content')).toBeTruthy();
    expect(h.view!.getByTestId('tool-call-message')).toBeTruthy();
  });

  it('shows the tool rows already open when advanced AI usage details are on', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('calculator');
    h.enableGenerationDetailsViaUI();
    h.render();

    await h.send('what is 2 + 2', {
      toolCalls: [{ name: 'calculator', arguments: { expression: '2+2' } }],
      content: 'The answer is 4.',
    });
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('tool-result-label-calculator')).not.toBeNull(); });
    expect(h.view!.getByTestId('work-details-content')).toBeTruthy();
  });
});
