/** How the analysis methods are offered to the assistant. */
import type { ToolDefinition } from '../services/tools/types';

export const ANALYSIS_TOOL: ToolDefinition = {
  id: 'analysis',
  name: 'analysis',
  displayName: 'Analysis tools',
  description: 'Business, statistics, science and maths computed in code. method: summary, t-test, sample-size, element, molar-mass, ph, dilution, half-life, constants, ohms-law, kinematics, escape-velocity, orbital-period, population-growth, dew-point, wind-chill, earthquake-energy, units, equation, percentages, fractions, whole-numbers, geometry, dates, time-value, sensitivity, decision, npv, delphi, cpm, linear, eoq, queue, simulation, abtest, forecast, cluster, classify, chisquare, regression, did (difference in differences) or iv (two-stage least squares). Science methods cover chemistry, physics, astronomy, biology, meteorology and earth science. Call with only method to get the inputs it needs, then call again with inputs as a JSON object of text values. Use this instead of estimating any of these yourself.',
  icon: 'bar-chart-2',
  parameters: {
    method: { type: 'string', description: 'Which method', required: true },
    inputs: { type: 'string', description: 'JSON object of the method inputs' },
  },
};
