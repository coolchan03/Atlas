import React from 'react';
import { useRoute } from '@react-navigation/native';
import { useChatStore } from '../stores/chatStore';
import { useTeamStore } from '../teams/store';
import { ChatScreen as SoloChatScreen } from './ChatScreen';
import { TeamChatScreen } from './TeamChatScreen';

/** The chat route: a team chat shows the team's screen; every other chat is the ordinary one. */
export const ChatScreen: React.FC = () => {
  const params = useRoute().params as { conversationId?: string; starter?: string } | undefined;
  const asked = params?.conversationId;
  const teamId = useChatStore((s) => {
    const conv = s.conversations.find((c) => c.id === (asked ?? s.activeConversationId));
    return conv && !conv.pinVerifier ? conv.teamId : undefined;
  });
  const team = useTeamStore((s) => (teamId ? s.teams.find((t) => t.id === teamId) : undefined));
  return team && asked ? <TeamChatScreen conversationId={asked} team={team} starter={params?.starter} /> : <SoloChatScreen />;
};
