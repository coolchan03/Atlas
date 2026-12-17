/**
 * The full-screen chat route (a chat opened from Home, an agent, a project or a link). On phones it is exactly the chat
 * screen. On tablets and unfolded foldables the chat gets the side panel next to it, so previews, artifacts and documents
 * opened from it show beside the chat (spec part 11), and in book or tabletop posture nothing sits across the fold.
 */
import React, { useEffect } from 'react';
import { ChatScreen } from '../screens/ChatScreen';
import { AdaptivePanes } from './AdaptivePanes';
import { ContextPane } from './ContextPane';
import { closeBeside, useWorkspace } from './workspaceStore';

export const TabletChatRoute: React.FC = () => {
  const hasContext = useWorkspace((s) => !!s.beside);
  // What was opened beside this chat belongs to it: leaving the chat closes it.
  useEffect(() => closeBeside, []);
  return <AdaptivePanes testID="chat-route" hasMain hasContext={hasContext} main={<ChatScreen />} context={<ContextPane />} />;
};
