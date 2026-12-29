/** B02: the plain web build must not offer browser automation, and says what works instead. */
import { AGENT_MODE_TOOL_IDS } from '../../../src/services/tools/chatTools';
import {
  BROWSER_TOOL_IDS, agentModeAlternatives, agentModeBannerNote, agentModeLimitations, agentModeSummary, agentModeToolsFor,
  browserAutomationAvailable, browserHelpBody,
} from '../../../src/assistant/agentModeCopy';

describe('web-only limits are explicit (B02)', () => {
  it('has no browser automation on the web build but keeps web reading and search', () => {
    expect(browserAutomationAvailable('web')).toBe(false);
    expect(browserAutomationAvailable('android')).toBe(true);
    expect(browserAutomationAvailable('windows')).toBe(true);
    expect(BROWSER_TOOL_IDS).toContain('browse_resume');
    const web = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web');
    for (const id of BROWSER_TOOL_IDS) expect(web).not.toContain(id);
    expect(web).toEqual(expect.arrayContaining(['web_search', 'read_url', 'deep_research']));
    const android = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android');
    expect(android).toContain('browse_open');
    expect(android).toContain('browse_resume');
    expect(android).toContain('browse_tabs');
    expect(BROWSER_TOOL_IDS).toContain('browse_tabs');
    // The code sandbox tools are in the web/Android agent set so the Coder can run and check code on a phone and the web.
    expect(android).toEqual(expect.arrayContaining(['run_code', 'run_checks']));
    expect(web).toEqual(expect.arrayContaining(['run_code', 'run_checks']));
  });

  it('says what the web build cannot do and names the alternatives', () => {
    expect(agentModeLimitations('web').join(' ')).toMatch(/cannot press buttons or fill in forms on a site/i);
    expect(agentModeLimitations('web').join(' ')).toMatch(/Windows app/);
    expect(agentModeAlternatives('web').join(' ')).toMatch(/web_search/);
    expect(agentModeAlternatives('web').join(' ')).toMatch(/read_url/);
    expect(agentModeAlternatives('web').join(' ')).toMatch(/deep research/);
    expect(agentModeSummary('web')).toMatch(/cannot press buttons or fill in forms/i);
    expect(agentModeSummary('web')).not.toMatch(/browser|websites|fills forms/i);
    expect(agentModeBannerNote('web')).not.toMatch(/browser|websites|fills forms|opens pages/i);
    expect(browserHelpBody('web')).toMatch(/search the web/i);
    expect(browserHelpBody('web')).not.toMatch(/Agent mode|fills forms/i);
    expect(agentModeLimitations('android').join(' ')).toMatch(/Windows app/);
    expect(agentModeLimitations('windows').join(' ')).toMatch(/Android app/);
  });
});
