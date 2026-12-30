import type { ToolDefinition } from './types';

/** The public data tool as the model sees it. The services themselves are in publicData.ts. */
export const PUBLIC_DATA_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'public_data',
    name: 'public_data',
    displayName: 'Public data',
    description: 'Look up current facts from free public services. source is one of: exchange_rate (query like "100 USD EUR"), books, research_papers, medical_papers, economy (query like "US inflation"), tech_news, dictionary (one word), us_interest_rates, public_holidays (query like "US 2027"), federal_register (US rules), github_repos, earthquakes, place (a town), crypto_price (a coin), stack_overflow.',
    icon: 'database',
    requiresNetwork: true,
    parameters: {
      source: { type: 'string', description: 'Which service to ask', required: true },
      query: { type: 'string', description: 'What to look for', required: true },
    },
  },
];
