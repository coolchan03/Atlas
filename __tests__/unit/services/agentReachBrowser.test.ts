/** On a phone, social sites are read in the in-app browser with the person's own sign-in. */
import { Platform } from 'react-native';
import { runAgentReachTool } from '../../../src/agentReach/agentReach';

it('sends a Facebook search on a phone to the in-app browser', async () => {
  Platform.OS = 'android';
  const out = await runAgentReachTool({ channel: 'facebook', query: 'local bakery' });
  expect(out).toContain('https://www.facebook.com/search/top?q=local%20bakery');
  expect(out).toContain('never type their password');
});

it('still explains what a channel needs when the site has no search page here', async () => {
  Platform.OS = 'android';
  await expect(runAgentReachTool({ channel: 'xueqiu', query: 'x' })).rejects.toThrow('Agent-Reach CLI');
});
