import React from 'react';
import { agentModeOffered } from '../platform/agentScope';
import { SideRail } from '../components/SideRail';
import { navigationRef } from '../utils/navigationRef';
import { useChatStore } from '../stores';
import { ACTION_HANDLERS } from './shortcutActions';
import { ContextMenu } from '../windowsHost/ContextMenu';
import { SidebarActivity } from '../windowsHost/SidebarExtras';
import { showTab } from '../windowsHost/workspaceActions';

/**
 * The chat list inside the Windows app's sidebar (DesktopNav): new chat, coding mode, agent mode, the recent chats and a short line on what is
 * running. Tools is its own destination above, so it is not repeated here. New chat, coding mode and agent mode run the same handlers as the keyboard shortcuts and the menu, so a chat
 * starts the same way from every place. Each chat has a right-click menu. Phones and tablets never get it.
 */
const open = (screen: string, params?: object): void => {
  if (navigationRef.isReady()) navigationRef.navigate(screen, params);
};

const chatMenu = (conversationId: string) => {
  const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  return [
    { label: 'Open', onPress: () => showTab({ kind: 'chat', id: conversationId }) },
    { label: chat?.isPinned ? 'Unpin' : 'Pin to top', onPress: () => useChatStore.getState().setConversationPinned(conversationId, !chat?.isPinned) },
  ];
};

export const DesktopSidebar: React.FC = () => (
  <SideRail
    embedded
    onNewChat={() => ACTION_HANDLERS.newChat?.()}
    onOpenChat={(conversationId) => showTab({ kind: 'chat', id: conversationId })}
    onOpenProjects={() => open('Main', { screen: 'ProjectsTab' })}
    onCodingMode={() => ACTION_HANDLERS.newCodingChat?.()}
    onAgentMode={agentModeOffered() ? () => ACTION_HANDLERS.newAgentChat?.() : undefined}
    wrapChat={(id, row) => <ContextMenu items={() => chatMenu(id)}>{row}</ContextMenu>}
    footer={<SidebarActivity open={open} />}
  />
);
