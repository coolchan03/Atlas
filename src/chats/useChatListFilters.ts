import { useMemo, useState } from 'react';
import { useAgentStore } from '../stores/agentStore';
import { useProjectStore } from '../stores/projectStore';
import type { Conversation } from '../types';
import { filterChats, filterOptionsFor, NO_CHAT_FILTERS, type ChatFilters } from './chatFilters';

/**
 * The chat list's filter choices. Filters apply only while the search is open; the screen clears them when it closes.
 */
export function useChatListFilters(chats: Conversation[], searchOpen: boolean) {
  const [chatFilters, setChatFilters] = useState<ChatFilters>(NO_CHAT_FILTERS);
  const projects = useProjectStore(s => s.projects);
  const agents = useAgentStore(s => s.agents);
  const activeFilters = searchOpen ? chatFilters : NO_CHAT_FILTERS;
  const filtered = useMemo(() => filterChats(chats, activeFilters), [chats, activeFilters]);
  const choices = useMemo(() => filterOptionsFor(chats, projects, agents), [chats, projects, agents]);
  return { chatFilters, setChatFilters, activeFilters, filtered, choices, reset: () => setChatFilters(NO_CHAT_FILTERS) };
}
