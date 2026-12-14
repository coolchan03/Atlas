import React from 'react';
import { SideRail } from '../components/SideRail';
import { navigationRef } from '../utils/navigationRef';
import { useChatStore } from '../stores';
import { ACTION_HANDLERS } from './shortcutActions';
import { ContextMenu } from '../windowsHost/ContextMenu';
import { useDesktopLayout } from '../windowsHost/desktopLayout';
import { SidebarPlaces, SidebarTools } from '../windowsHost/SidebarExtras';

/**
 * The Windows app's chat list: new chat, projects, coding mode and recent chats down the left side, like a desktop chat app. It sits beside
 * the tab rail and is shown by WideNavLayout only in the desktop shell on a wide window. Phones and tablets never get it. New chat and coding
 * mode run the same handlers as the keyboard shortcuts, so a chat starts the same way from every place. Each chat has a right-click menu.
 */
const open = (screen: string, params?: object): void => {
  if (navigationRef.isReady()) navigationRef.navigate(screen, params);
};

const chatMenu = (conversationId: string) => {
  const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  return [
    { label: 'Open', onPress: () => open('Chat', { conversationId }) },
    { label: 'Open in a new tab', onPress: () => useDesktopLayout.getState().openTab(conversationId) },
    { label: chat?.isPinned ? 'Unpin' : 'Pin to top', onPress: () => useChatStore.getState().setConversationPinned(conversationId, !chat?.isPinned) },
  ];
};

/** With chatFirst (the tab rail hidden) the list also carries the folded Tools and the row of places. */
export const DesktopSidebar: React.FC<{ chatFirst?: boolean }> = ({ chatFirst = false }) => {
  const width = useDesktopLayout((s) => s.sidebarWidth);
  return (
    <SideRail
      width={width}
      onNewChat={() => ACTION_HANDLERS.newChat?.()}
      onOpenChat={(conversationId) => open('Chat', { conversationId })}
      onOpenProjects={() => open('Main', { screen: 'ProjectsTab' })}
      onCodingMode={() => ACTION_HANDLERS.newCodingChat?.()}
      wrapChat={(id, row) => <ContextMenu items={() => chatMenu(id)}>{row}</ContextMenu>}
      extra={chatFirst ? <SidebarTools open={open} /> : undefined}
      footer={chatFirst ? <SidebarPlaces open={open} /> : undefined}
    />
  );
};
