/**
 * Full-screen routes on tablets and unfolded foldables get a pane beside them: the chat (opened from Home, an agent, a
 * project or a link), documents, artifacts, the data grid, calculators, the code sandbox and the task center. Something can
 * then be opened next to them (document beside a table, code beside its output, the assistant beside a document), with
 * no chat needed (addendum part 4). On phones each route is exactly its screen, as before.
 *
 * The screen stays in the same slot whatever opens beside it and however the window folds or turns, so its state is kept.
 */
import React, { useEffect } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ChatScreen } from '../screens/ChatScreen';
import { AdaptivePanes } from './AdaptivePanes';
import { ContextPane, OpenBesideButton } from './ContextPane';
import { closeBeside, useWorkspace } from './workspaceStore';

function useRouteKey(fallback: string): string {
  try { return useRoute().key; } catch { return fallback; }
}

function useNavigationSafe(): ReturnType<typeof useNavigation> | null {
  try { return useNavigation(); } catch { return null; }
}

/**
 * Leaving the screen would drop what is beside it and anything unsaved in either pane, so leaving asks first when
 * something there is unsaved (the same question as closing a tab). Lazy require: unsavedChanges pulls in the widget host.
 */
function useAskBeforeLeaving(host: string): void {
  const navigation = useNavigationSafe() as { addListener?: Function; dispatch?: Function } | null;
  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    return navigation.addListener('beforeRemove', (e: { preventDefault: () => void; data: { action: unknown } }) => {
      const { unsavedItems, confirmDiscard } = require('../shell/unsavedChanges');
      const mine = (id: string) => id.startsWith(`pane:${host}:`);
      if (!unsavedItems(mine).length) return;
      e.preventDefault();
      confirmDiscard({ filter: mine, action: 'Leave', proceed: () => navigation.dispatch?.(e.data.action) });
    });
  }, [navigation, host]);
}


/** Wraps a full-screen route so something can open beside it on a wide or unfolded screen. */
export function withBeside<P extends object>(Screen: React.ComponentType<P>, name: string, kind: 'chat' | 'tool' = 'tool'): React.FC<P> {
  const Wrapped: React.FC<P> = (props) => {
    const host = `${name}:${useRouteKey(name)}`;
    // What was opened beside this screen belongs to it: leaving the screen closes it.
    useEffect(() => () => closeBeside(host), [host]);
    useAskBeforeLeaving(host);
    // The chat route's chat is counted so "Ask about" reuses it instead of opening a second chat screen.
    const countChat = useWorkspace((st) => st.countChat);
    useEffect(() => (kind === 'chat' ? countChat('route') : undefined), [countChat]);
    return (
      <AdaptivePanes
        hostId={host}
        testID={`${name}-route`}
        hasMain
        main={<Screen {...props} />}
        context={<ContextPane kind={kind} />}
        overlay={kind === 'tool' ? <OpenBesideButton /> : undefined}
      />
    );
  };
  Wrapped.displayName = `WithBeside(${name})`;
  return Wrapped;
}

/** The chat route: the chat, with its files, artifacts and anything opened from it beside it on tablets. */
export const TabletChatRoute = withBeside(ChatScreen, 'chat', 'chat');
