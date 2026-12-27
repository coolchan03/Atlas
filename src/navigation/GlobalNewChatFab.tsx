import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useChatStore } from '../stores';
import { useAgentStore } from '../stores/agentStore';
import { FloatingAddButton } from '../components/FloatingAddButton';
import { NAV_ITEMS } from '../utils/navBar';

/** Tracks the active main tab and says when the anchored phone/tablet New chat button must show. */
export function useMainTabFab(visible: string[], hasPage: (id: string) => boolean, desktop: boolean) {
  const initialTab = (NAV_ITEMS.find((i) => visible.includes(i.id) && hasPage(i.id)) ?? NAV_ITEMS[0]).route;
  const [activeTab, setActiveTab] = useState(initialTab);
  return { initialTab, show: !desktop && activeTab !== 'ChatsTab', onTabFocus: (name: string) => setActiveTab(name) };
}

/** The anchored New chat button for phone and tablet main pages other than Chats. */
export const GlobalNewChatFab: React.FC<{ show: boolean; bottom: number }> = ({ show, bottom }) => {
  const navigation = useNavigation<any>();
  if (!show) return null;
  const fabStyle = { bottom };
  const openNewChat = () => {
    useAgentStore.getState().setActiveAgent(null);
    useChatStore.getState().setActiveConversation(null);
    navigation.navigate('Chat', {});
  };
  return <FloatingAddButton onPress={openNewChat} label="New chat" testID="global-new-chat-fab" style={fabStyle} />;
};
