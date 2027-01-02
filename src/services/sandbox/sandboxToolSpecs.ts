/** Tool definitions for the code playground: run_checks and check_page. Behaviour lives in src/services/sandbox/sandboxTools.ts. */
import { ToolDefinition } from '../tools/types';

export const SANDBOX_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'check_page', name: 'check_page', displayName: 'Check a web page', icon: 'eye',
    description: 'Load a web page you wrote (complete HTML with its CSS and JavaScript) in the playground with network access, and report any errors it throws, the text a person would see and whether each control does something. Use it before you give a page to the person: write it, check it, fix what it reports, check again.',
    parameters: { html: { type: 'string', description: 'The complete HTML document to load', required: true } },
  },
  {
    id: 'run_checks', name: 'run_checks', displayName: 'Run checks', icon: 'check-circle',
    description: 'Run a build or test check on code you wrote: a saved suite by name, or a JSON list of cases [{"name","code","input"}] given as tests. Each case runs on its own in the sandbox with network access and a time limit per case; output is captured. Ends with CHECKS PASSED or CHECKS FAILED. Fix what fails and run the checks again until they pass.',
    parameters: {
      suite: { type: 'string', description: 'The name of a saved suite to run' },
      tests: { type: 'string', description: 'JSON list of up to 20 cases: [{"name":"...","code":"...","input":"..."}]' },
    },
  },
];
