import React from 'react';
import { useRoute } from '@react-navigation/native';
import { useChatStore } from '../stores/chatStore';
import { useTeamStore } from '../teams/store';
import { ChatScreen as SoloChatScreen } from './ChatScreen';
import { TeamChatScreen } from './TeamChatScreen';

/** The chat route: a team chat shows the team's screen; every other chat is the ordinary one, given what this was given. */
export const ChatScreen: React.FC<object> = (props) => {
  const params = useRoute().params as { conversationId?: string; starter?: string } | undefined;
  const asked = params?.conversationId;
  const conversationId = useChatStore((s) => asked ?? s.activeConversationId);
  const teamId = useChatStore((s) => {
    const conv = s.conversations.find((c) => c.id === conversationId);
    return conv && !conv.pinVerifier ? conv.teamId : undefined;
  });
  const team = useTeamStore((s) => (teamId ? s.teams.find((t) => t.id === teamId) : undefined));
  return team && conversationId ? <TeamChatScreen conversationId={conversationId} team={team} starter={params?.starter} /> : <SoloChatScreen {...props} />;
};
