/**
 * The four tools the chat is given for calculating, looking up tools and making new ones, and their ids. Kept apart from the code that
 * runs them so the settings and the tool list can read them without loading the sandbox.
 */
import type { ToolDefinition } from '../services/tools/types';

export const COMPUTE_TOOL_IDS = ['find_tools', 'use_tool', 'run_code', 'create_tool'];

export const GATEWAY_DEFINITIONS: ToolDefinition[] = [
  { id: 'find_tools', name: 'find_tools', displayName: 'Find a tool', icon: 'search',
    description: 'Look up tools for a calculation or data job before writing code. Loans, statistics, financial ratios, unit and date maths, tables, text and charts are already there, and so are documents, spreadsheets and slide decks (office_create, office_edit), and tools made earlier. Returns up to 5 matches with their inputs.',
    parameters: { query: { type: 'string', description: 'What you need to do, in a few words', required: true } } },
  { id: 'use_tool', name: 'use_tool', displayName: 'Use a tool', icon: 'tool',
    description: 'Run a tool found with find_tools. The arguments are checked first and any mistake is explained. Exact results: use them instead of estimating.',
    parameters: { name: { type: 'string', description: 'The tool name', required: true }, args: { type: 'object', description: 'The arguments, as an object' }, files: { type: 'array', description: 'Paths of files to let the tool read (the person is asked first)' } } },
  { id: 'run_code', name: 'run_code', displayName: 'Run code', icon: 'terminal',
    description: 'Run a short JavaScript program in a safe sandbox, for a calculation or data job no tool covers. Read data from the variable input (and files); console.log prints; the last expression, or a return, is the result. No network, no files, no classes, no async. It ends after about 2 seconds.',
    parameters: { code: { type: 'string', description: 'The JavaScript', required: true }, input: { type: 'object', description: 'Data the code reads as input' }, files: { type: 'array', description: 'Paths of files to let the code read as files (the person is asked first)' } } },
  { id: 'create_tool', name: 'create_tool', displayName: 'Make a tool', icon: 'plus-square',
    description: 'Save a JavaScript program as a reusable tool. Only when no existing tool does the job. The code reads input and returns a value. Give test cases: it is saved only if they pass. A tool with the same name becomes its next version.',
    parameters: { name: { type: 'string', description: 'Lowercase name with underscores, e.g. mortgage_payment', required: true }, description: { type: 'string', description: 'What it does, in a sentence', required: true }, inputs: { type: 'object', description: 'Input names and types, e.g. {"principal": "number", "years": "number"}' }, code: { type: 'string', description: 'The JavaScript: reads input, returns a value', required: true }, tests: { type: 'array', description: 'Test cases: [{"input": {...}, "expected": ...}]' } } },
];
