/** Model tool schema for Agent Reach (https://github.com/Panniantong/Agent-Reach). */
import type { ToolDefinition } from '../services/tools/types';
import { AGENT_REACH_CHANNEL_IDS } from './channels';

export const AGENT_REACH_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'agent_reach',
    name: 'agent_reach',
    displayName: 'Agent Reach',
    description: 'Search and read public pages with Agent Reach. Channels that work here on every build: web, github, youtube, v2ex, bilibili. Sign-in channels use the Agent-Reach CLI in the Windows app; on a phone, reddit, linkedin, twitter, facebook and instagram are read in the in-app browser with the person’s own sign-in: reddit, xiaohongshu, xueqiu, boss, xiaoyuzhou, linkedin, twitter, facebook, instagram (last three experimental). Use action=search with a query, or action=read with a url to read a page (YouTube returns captions). Cite the link of every result you use. Never log in, post or change anything on these sites.',
    icon: 'search',
    requiresNetwork: true,
    parameters: {
      channel: {
        type: 'string',
        description: 'Where to search: web, github, youtube, v2ex, bilibili, or a sign-in channel (reddit, xiaohongshu, xueqiu, boss, xiaoyuzhou, linkedin, twitter, facebook, instagram).',
        required: true,
        enum: AGENT_REACH_CHANNEL_IDS,
      },
      action: {
        type: 'string',
        description: 'search (default) finds results; read opens one url and returns its text',
        enum: ['search', 'read'],
      },
      query: {
        type: 'string',
        description: 'Search words (required for action=search)',
      },
      url: {
        type: 'string',
        description: 'Web page or YouTube link (required for action=read)',
      },
      limit: {
        type: 'string',
        description: 'Most results to return, 1 to 10 (default 5)',
      },
    },
  },
];
