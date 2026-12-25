/**
 * Agent Reach channels (https://github.com/Panniantong/Agent-Reach, MIT).
 * In-app channels work on Android, web and Windows with no setup. Channels that need an account use the
 * local Agent-Reach CLI through the Windows app helper, so logins stay on the person's PC.
 */
export type AgentReachChannel =
  | 'web' | 'github' | 'youtube' | 'v2ex' | 'bilibili'
  | 'reddit' | 'xiaohongshu' | 'xueqiu' | 'boss' | 'xiaoyuzhou' | 'linkedin'
  | 'twitter' | 'facebook' | 'instagram';

export type AgentReachChannelInfo = {
  id: AgentReachChannel;
  label: string;
  /** in-app = Atlas does the search itself. cli = Agent-Reach CLI on Windows, with the person's own login. */
  mode: 'in-app' | 'cli';
  needsLogin: boolean;
  experimental?: boolean;
  /** Extra words added to a web search for an in-app site channel (v2ex, bilibili). */
  site?: string;
  note: string;
};

export const AGENT_REACH_CHANNELS: AgentReachChannelInfo[] = [
  { id: 'web', label: 'Web', mode: 'in-app', needsLogin: false, note: 'General web search with the provider chosen in Tools.' },
  { id: 'github', label: 'GitHub', mode: 'in-app', needsLogin: false, note: 'Public repositories and owners. Uses your GitHub token when one is saved.' },
  { id: 'youtube', label: 'YouTube', mode: 'in-app', needsLogin: false, site: 'site:youtube.com', note: 'Video search, and captions when you give a video link.' },
  { id: 'v2ex', label: 'V2EX', mode: 'in-app', needsLogin: false, site: 'site:v2ex.com', note: 'Public V2EX threads, found through web search.' },
  { id: 'bilibili', label: 'Bilibili', mode: 'in-app', needsLogin: false, site: 'site:bilibili.com', note: 'Public Bilibili videos and pages, found through web search.' },
  { id: 'reddit', label: 'Reddit', mode: 'cli', needsLogin: true, note: 'Posts and comments. Needs the Agent-Reach CLI and a Reddit login on the PC.' },
  { id: 'xiaohongshu', label: 'Xiaohongshu', mode: 'cli', needsLogin: true, note: 'Notes and search results. Needs the Agent-Reach CLI and a Xiaohongshu login on the PC.' },
  { id: 'xueqiu', label: 'Xueqiu', mode: 'cli', needsLogin: true, note: 'Stocks and posts. Needs the Agent-Reach CLI and a Xueqiu login on the PC.' },
  { id: 'boss', label: 'BOSS Zhipin', mode: 'cli', needsLogin: true, note: 'Job listings. Needs the Agent-Reach CLI and a login on the PC.' },
  { id: 'xiaoyuzhou', label: 'Xiaoyuzhou', mode: 'cli', needsLogin: true, note: 'Podcast episodes. Needs the Agent-Reach CLI and a Xiaoyuzhou login on the PC.' },
  { id: 'linkedin', label: 'LinkedIn', mode: 'cli', needsLogin: true, note: 'Public posts and jobs. Needs the Agent-Reach CLI and a LinkedIn login on the PC.' },
  { id: 'twitter', label: 'X (Twitter)', mode: 'cli', needsLogin: true, experimental: true, note: 'Experimental Agent-Reach channel. Needs the CLI and a login on the PC.' },
  { id: 'facebook', label: 'Facebook', mode: 'cli', needsLogin: true, experimental: true, note: 'Experimental Agent-Reach channel. Needs the CLI and a login on the PC.' },
  { id: 'instagram', label: 'Instagram', mode: 'cli', needsLogin: true, experimental: true, note: 'Experimental Agent-Reach channel. Needs the CLI and a login on the PC.' },
];

export const AGENT_REACH_CHANNEL_IDS: string[] = AGENT_REACH_CHANNELS.map((channel) => channel.id);

/** Channel details by id, or undefined when the name is not a channel. Pure. */
export function channelInfo(id: string): AgentReachChannelInfo | undefined {
  return AGENT_REACH_CHANNELS.find((channel) => channel.id === id);
}
