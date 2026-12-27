import { mustUseWebResearch, relevantTools, webResearchDirective } from '../../src/services/tools/relevantTools';

const TOOLS = ['web_search', 'read_url', 'deep_research', 'calculator', 'get_current_datetime'];

describe('explicit web research requests are routed to web tools', () => {
  it('recognizes clear requests to use the web, including wording without a time word', () => {
    for (const message of [
      'Research this online and tell me what you find.',
      'Use web search for the current VAT rate in Ireland.',
      'Find sources about the new packaging rules.',
      'Check online whether this company is still active.',
      'Look this up on the internet, please.',
      'Verify this with sources.',
      'Fact-check this online.',
      'Browse the web for that filing deadline.',
    ]) expect(mustUseWebResearch(message)).toBe(true);
  });

  it('does not treat ordinary chat as a web request', () => {
    for (const message of [
      'Write a poem about the sea.', 'Explain how a web server handles a request.', 'Summarize this email.',
      'Research paper structure for my essay.', 'What is 15% of 240?', 'Tell me a story about a robot.',
    ]) expect(mustUseWebResearch(message)).toBe(false);
  });

  it('offers web_search for an explicit research request and never for small talk', () => {
    const picked = relevantTools('Research this online for me', TOOLS);
    expect(picked).toContain('web_search');
    expect(picked).not.toContain('calculator');
    expect(relevantTools('Write me a poem about the sea', TOOLS)).not.toContain('web_search');
    expect(relevantTools('Find sources about the new packaging rules', TOOLS)).toContain('web_search');
  });

  it('tells the model to call the research tool first, with a precise failure instead of refusal', () => {
    const message = 'Use web search to check the current filing fee.';
    const directive = webResearchDirective(message, TOOLS);
    expect(directive).toContain('WEB RESEARCH REQUEST');
    expect(directive).toContain('must call');
    expect(directive).toContain('"web_search"');
    expect(directive).toContain('"deep_research"');
    expect(directive).toMatch(/report the exact tool failure/);
    expect(webResearchDirective(message, ['calculator'])).toBe('');
    expect(webResearchDirective('Write a poem', TOOLS)).toBe('');
  });

  it('keeps the same routing for every search provider', () => {
    const { PROVIDERS, useSearchSettings } = require('../../src/services/tools/webSearchProviders') as typeof import('../../src/services/tools/webSearchProviders');
    const message = 'Search the internet for the current tax deadline.';
    for (const provider of PROVIDERS) {
      useSearchSettings.setState({ provider: provider.id });
      expect(relevantTools(message, TOOLS)).toContain('web_search');
      expect(webResearchDirective(message, TOOLS)).toContain('WEB RESEARCH REQUEST');
    }
    useSearchSettings.setState({ provider: 'meta' });
  });
});
