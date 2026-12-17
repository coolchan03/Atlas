/**
 * Full-screen routes on tablets and unfolded foldables get a pane beside them: the chat (opened from Home, an agent, a
 * project or a link), documents, artifacts, the data grid, calculators, the code sandbox and the task center. Something can
 * then be opened next to them (document beside a table, code beside its output, the assistant beside a document), with
 * no chat needed (addendum part 4). On phones each route is exactly its screen, as before.
 *
 * The screen stays in the same slot whatever opens beside it and however the window folds or turns, so its state is kept.
 */
import React, { useEffect } from 'react';
import { useRoute } from '@react-navigation/native';
import { ChatScreen } from '../screens/ChatScreen';
import { AdaptivePanes } from './AdaptivePanes';
import { ContextPane, OpenBesideButton } from './ContextPane';
import { closeBeside } from './workspaceStore';

function useRouteKey(fallback: string): string {
  try { return useRoute().key; } catch { return fallback; }
}

/** Wraps a full-screen route so something can open beside it on a wide or unfolded screen. */
export function withBeside<P extends object>(Screen: React.ComponentType<P>, name: string, kind: 'chat' | 'tool' = 'tool'): React.FC<P> {
  const Wrapped: React.FC<P> = (props) => {
    const host = `${name}:${useRouteKey(name)}`;
    // What was opened beside this screen belongs to it: leaving the screen closes it.
    useEffect(() => () => closeBeside(host), [host]);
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
