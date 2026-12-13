import React from 'react';
import { SideRail } from '../components/SideRail';
import { navigationRef } from '../utils/navigationRef';
import { ACTION_HANDLERS } from './shortcutActions';

/**
 * The Windows app's chat list: new chat, projects, coding mode and recent chats down the left side, like a desktop chat app. It sits beside
 * the tab rail and is shown by WideNavLayout only in the desktop shell on a wide window. Phones and tablets never get it. New chat and coding
 * mode run the same handlers as the keyboard shortcuts, so a chat starts the same way from every place.
 */
const open = (screen: string, params?: object): void => {
  if (navigationRef.isReady()) navigationRef.navigate(screen, params);
};

export const DesktopSidebar: React.FC = () => (
  <SideRail
    onNewChat={() => ACTION_HANDLERS.newChat?.()}
    onOpenChat={(conversationId) => open('Chat', { conversationId })}
    onOpenProjects={() => open('Main', { screen: 'ProjectsTab' })}
    onCodingMode={() => ACTION_HANDLERS.newCodingChat?.()}
  />
);
