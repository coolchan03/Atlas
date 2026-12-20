/** A tool the person's own message clearly asks for can run without a second question; other messages stay gated. */
import { isImplicitlyRequested, toolsImplicitlyRequested } from '../../../src/services/tools/implicitApproval';

describe('implicit tool requests', () => {
  it('matches plain asks for searching, links, drafts and pages', () => {
    expect(isImplicitlyRequested('web_search', 'Search the web for cheap flights to Lisbon')).toBe(true);
    expect(isImplicitlyRequested('read_url', 'Read https://example.com/guide and sum it up')).toBe(true);
    expect(isImplicitlyRequested('draft_message', 'Draft an email to Sam about the move')).toBe(true);
    expect(isImplicitlyRequested('remember', 'Remember that I am allergic to peanuts')).toBe(true);
    expect(isImplicitlyRequested('create_web_page', 'Build me a web page for my bakery')).toBe(true);
    expect(isImplicitlyRequested('coding_task', 'Write a small game in JavaScript')).toBe(true);
  });

  it('still asks before adding a calendar event or a reminder, even when the message asks for one', () => {
    expect(isImplicitlyRequested('add_calendar_event', 'Add a dentist appointment to my calendar on Friday')).toBe(false);
    expect(isImplicitlyRequested('schedule_task', 'Remind me in an hour to check the oven')).toBe(false);
  });

  it('does not match a message that asked for something else or nothing at all', () => {
    expect(toolsImplicitlyRequested('Write a short poem about rain')).toEqual([]);
    expect(toolsImplicitlyRequested('')).toEqual([]);
    expect(toolsImplicitlyRequested(undefined)).toEqual([]);
    expect(isImplicitlyRequested('web_search', 'Summarise this sentence')).toBe(false);
    expect(isImplicitlyRequested('browse_click', 'Open the link')).toBe(false);
  });

  it('leaves a slash call to the tool gate, which checks the offered tools, skills and risk', () => {
    expect(toolsImplicitlyRequested('/web_search cheap flights')).toEqual([]);
    expect(toolsImplicitlyRequested('/write_file notes.txt')).toEqual([]);
    expect(isImplicitlyRequested('web_search', '/web_search cheap flights')).toBe(false);
  });

  it('never auto-allows send tools', () => {
    for (const message of ['Send the email to Sam now', 'Post this on GitHub and merge it', 'Click the buy button']) {
      const tools = toolsImplicitlyRequested(message);
      expect(tools).not.toContain('draft_message');
      expect(tools.some((t) => /browse_click|github/.test(t))).toBe(false);
    }
  });
});
