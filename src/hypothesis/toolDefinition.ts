/** How "test a question with public data" is offered to the assistant. */
import type { ToolDefinition } from '../services/tools/types';

export const HYPOTHESIS_TOOL: ToolDefinition = {
  id: 'test_hypothesis',
  name: 'test_hypothesis',
  displayName: 'Test with public data',
  description: 'Test a question against real public data: it finds the series (Our World in Data), joins them by date, runs a time-ordered test and reports the correlation and result. Use it when asked whether one thing predicts, affects or relates to another, for example "Does inflation affect unemployment in Canada?". The data and result are saved in the Statistics and Hypothesis Lab.',
  icon: 'activity',
  requiresNetwork: true,
  parameters: {
    question: { type: 'string', description: 'The question, naming the two things and the place', required: true },
  },
};
