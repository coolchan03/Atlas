/**
 * Accessibility on the chat input, rendered: the icon-only controls (attach, quick settings, full-screen editor, and the
 * voice button) carry a screen reader label. Real mounted ChatScreen; only the native boundary is faked (see harness/chatHarness).
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

describe('chat input icon-only buttons have a screen reader label (rendered)', () => {
  it('attach, quick settings, full-screen editor and the voice button are labelled', async () => {
    const h = await setupChatScreen({ engine: 'llama', platform: 'android' });
    h.render();
    const view = h.view!;
    expect(view.getByTestId('attach-button').props.accessibilityLabel).toBe('Attach');
    expect(view.getByTestId('quick-settings-button').props.accessibilityLabel).toBe('Quick settings');
    expect(view.getByTestId('composer-expand').props.accessibilityLabel).toBe('Open full-screen editor');
    const voice = view.queryByTestId('voice-record-button-audio') ?? view.queryByTestId('voice-record-button-unavailable');
    expect(voice?.props.accessibilityLabel).toBeTruthy();
  }, 30000);
});
