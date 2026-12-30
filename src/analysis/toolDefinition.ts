/** How the analysis methods are offered to the assistant. */
import type { ToolDefinition } from '../services/tools/types';

export const ANALYSIS_TOOL: ToolDefinition = {
  id: 'analysis',
  name: 'analysis',
  displayName: 'Analysis tools',
  description: 'Business and statistics analysis computed in code. method: sensitivity, decision, npv, delphi, cpm, linear, eoq, queue, simulation, abtest, forecast, cluster, classify, chisquare, regression, did (difference in differences) or iv (two-stage least squares). Call with only method to get the inputs it needs, then call again with inputs as a JSON object of text values. Use this instead of estimating any of these yourself.',
  icon: 'bar-chart-2',
  parameters: {
    method: { type: 'string', description: 'Which method', required: true },
    inputs: { type: 'string', description: 'JSON object of the method inputs' },
  },
};
