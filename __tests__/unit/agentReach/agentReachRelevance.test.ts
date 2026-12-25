/** Agent Reach is offered for its channel names in a normal chat, and stays off unrelated messages. */
import { relevantTools } from '../../../src/services/tools/relevantTools';

const enabled = ['agent_reach', 'calculator'];

describe('agent_reach relevance trigger', () => {
  it.each([
    'search github issues about login bugs',
    'find boss jobs in Shanghai',
    'recent twitter posts about batteries',
    'facebook events this weekend',
    'reddit threads about water filters',
    'bilibili videos on cooking',
    'v2ex talks about mechanical keyboards',
    'youtube video about rust',
    'xiaohongshu notes about travel',
    'xueqiu posts about banks',
    'xiaoyuzhou podcasts on history',
    'linkedin jobs for nurses',
    'instagram posts about plants',
    'use agent reach to find reviews',
  ])('offers agent_reach for: %s', (message) => {
    expect(relevantTools(message, enabled)).toContain('agent_reach');
  });

  it('does not offer agent_reach for a plain sum', () => {
    expect(relevantTools('what is 2 + 2', enabled)).not.toContain('agent_reach');
  });
});
