/** Rendered Chat integration: optional visual-novel stage over an existing conversation, guide switch and exit. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

describe('ChatScreen visual-novel presentation', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('shows the latest reply on the guide stage, keeps messages and settings, and hides the mode in coding chats', async () => {
    const h = await setupChatScreen({ engine: 'llama', platform: 'android' });
    // The harness resets the module registry, so use the store instance the freshly mounted screen sees.
    const vn = require('../../../src/visualNovel/store') as typeof import('../../../src/visualNovel/store');
    const useVisualNovelStore = vn.useVisualNovelStore;
    useVisualNovelStore.setState(vn.initialVisualNovelData());
    h.render();
    await h.send('Explain the water cycle', { text: 'Water moves through evaporation, clouds and rain.' });
    await h.rtl.waitFor(() => {
      expect(h.view!.queryByText(/Water moves through evaporation, clouds and rain\./)).not.toBeNull();
    }, { timeout: 4000 });
    const view = h.view!;
    expect(h.conversationId).toBeTruthy();
    const before = h.useChatStore.getState().getActiveConversation()!;
    const messagesBefore = before.messages.map((message: any) => ({ id: message.id, role: message.role, content: message.content }));
    expect(messagesBefore.some((message: any) => message.role === 'user' && message.content === 'Explain the water cycle')).toBe(true);
    expect(view.queryByTestId('vn-chat-stage')).toBeNull();

    const toggle = async () => {
      const wide = view.queryByTestId('chat-visual-novel-toggle');
      if (wide) { h.rtl.fireEvent.press(wide); return; }
      h.rtl.fireEvent.press(await h.rtl.waitFor(() => view.getByTestId('chat-phone-actions')));
      h.rtl.fireEvent.press(await h.rtl.waitFor(() => view.getByTestId('phone-action-visual-novel')));
    };

    await h.rtl.act(async () => { await toggle(); });
    const stage = await h.rtl.waitFor(() => view.getByTestId('vn-chat-stage'));
    expect(useVisualNovelStore.getState().chatPresentation).toBe(true);
    expect(stage.props.accessibilityLabel).toBe('Visual novel chat with Shelly');
    expect(view.getByTestId('vn-chat-speaker').props.children).toBe('Shelly');
    expect(view.getByTestId('vn-chat-dialogue').props.children).toBe('Water moves through evaporation, clouds and rain.');
    expect(view.queryAllByText(/Explain the water cycle/).length).toBeGreaterThan(0);
    expect(useVisualNovelStore.getState().chatGuideId).toBe('shelly');

    h.rtl.fireEvent.press(view.getByTestId('vn-chat-guide-maya'));
    await h.rtl.waitFor(() => expect(view.getByTestId('vn-chat-speaker').props.children).toBe('Maya'));
    expect(useVisualNovelStore.getState().chatGuideId).toBe('maya');
    expect(view.getByTestId('vn-chat-guide-maya').props.accessibilityState.selected).toBe(true);
    expect(view.getByTestId('vn-chat-portrait').props.accessibilityLabel).toContain('Maya');
    expect(view.getByTestId('vn-chat-dialogue').props.children).toBe('Water moves through evaporation, clouds and rain.');
    const afterGuide = h.useChatStore.getState().getActiveConversation()!;
    expect(afterGuide.messages.map((message: any) => ({ id: message.id, role: message.role, content: message.content }))).toEqual(messagesBefore);

    h.rtl.fireEvent.press(view.getByTestId('vn-chat-exit'));
    await h.rtl.waitFor(() => expect(view.queryByTestId('vn-chat-stage')).toBeNull());
    expect(useVisualNovelStore.getState().chatPresentation).toBe(false);
    expect(view.queryAllByText(/Explain the water cycle/).length).toBeGreaterThan(0);
    expect(view.queryAllByText(/Water moves through evaporation, clouds and rain\./).length).toBeGreaterThan(0);
    const afterExit = h.useChatStore.getState().getActiveConversation()!;
    expect(afterExit.messages.map((message: any) => ({ id: message.id, role: message.role, content: message.content }))).toEqual(messagesBefore);

    await h.rtl.act(async () => { await toggle(); });
    await h.rtl.waitFor(() => view.getByTestId('vn-chat-stage'));
    await h.settle(80);
    const raw = await AsyncStorage.getItem(vn.VISUAL_NOVEL_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).state).toMatchObject({ chatPresentation: true, chatGuideId: 'maya' });

    h.rtl.act(() => {
      h.useChatStore.getState().createConversation('m', 'Coding chat', undefined, false, 'coding');
    });
    await h.rtl.waitFor(() => expect(h.view!.queryByTestId('vn-chat-stage')).toBeNull());
    expect(h.view!.queryByTestId('chat-visual-novel-toggle')).toBeNull();
    if (h.view!.queryByTestId('chat-phone-actions')) {
      h.rtl.fireEvent.press(h.view!.getByTestId('chat-phone-actions'));
      await h.rtl.waitFor(() => expect(h.view!.queryByTestId('phone-action-settings')).not.toBeNull());
      expect(h.view!.queryByTestId('phone-action-visual-novel')).toBeNull();
    }
    expect(h.useChatStore.getState().getActiveConversation()?.kind).toBe('coding');
  });
});
