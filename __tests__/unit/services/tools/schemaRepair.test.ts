import { argumentProblem, openAIFunctionSchema, repairToolArguments, toolJsonSchema, type NestedToolParameter } from '../../../../src/services/tools/schemaRepair';
import type { ToolDefinition } from '../../../../src/services/tools/types';

const nestedTool = {
  id: 'nested_demo', name: 'nested_demo', displayName: 'Nested demo', icon: 'box', description: 'Nested schema demo.',
  parameters: {
    target: {
      type: 'object', description: 'Where to write', required: true,
      properties: {
        path: { type: 'string', description: 'File path', required: true },
        options: {
          type: 'object', description: 'Write options',
          properties: { append: { type: 'boolean', description: 'Append' }, lines: { type: 'integer', description: 'Max lines' } },
        },
      },
    },
    tags: { type: 'array', description: 'Tags', items: { type: 'string', enum: ['a', 'b'] } },
    limit: { type: 'number', description: 'Limit' },
    dry_run: { type: 'boolean', description: 'Dry run' },
    mode: { type: 'string', description: 'Mode', enum: ['fast', 'safe'], required: true },
  },
} as unknown as ToolDefinition;

describe('tool JSON schemas keep nested structure and types', () => {
  it('builds OpenAI function schemas with nested properties, items, enums and required keys', () => {
    const schema = openAIFunctionSchema(nestedTool);
    expect(schema.type).toBe('function');
    expect(schema.function.name).toBe('nested_demo');
    expect(schema.function.parameters.required).toEqual(['target', 'mode']);
    const target = schema.function.parameters.properties?.target;
    expect(target?.type).toBe('object');
    expect(target?.properties?.path).toMatchObject({ type: 'string', description: 'File path' });
    expect(target?.required).toEqual(['path']);
    expect((target?.properties?.options as NestedToolParameter)?.properties?.append).toMatchObject({ type: 'boolean' });
    expect((target?.properties?.options as NestedToolParameter)?.properties?.lines).toMatchObject({ type: 'integer' });
    expect(schema.function.parameters.properties?.tags).toMatchObject({ type: 'array', items: { type: 'string', enum: ['a', 'b'] } });
    expect(schema.function.parameters.additionalProperties).toBe(false);
  });

  it('every declared tool in the app produces a valid object schema', () => {
    const { AVAILABLE_TOOLS } = require('../../../../src/services/tools/registry') as typeof import('../../../../src/services/tools/registry');
    for (const tool of AVAILABLE_TOOLS) {
      const schema = toolJsonSchema(tool);
      expect(schema.type).toBe('object');
      for (const key of schema.required ?? []) expect(Object.keys(schema.properties ?? {})).toContain(key);
      for (const property of Object.values(schema.properties ?? {})) expect(typeof property.type).toBe('string');
    }
  });
});

describe('malformed tool arguments are parsed and repaired without guessing', () => {
  it('parses JSON-text arguments and keeps nested objects and arrays intact', () => {
    const raw = JSON.stringify({ target: { path: 'notes.txt', options: { append: true, lines: 3 } }, tags: ['a'], mode: 'safe' });
    const fixed = repairToolArguments(raw, nestedTool);
    expect(fixed.errors).toEqual([]);
    expect(fixed.notes).toContain('Parsed arguments from JSON text.');
    expect(fixed.args.target).toEqual({ path: 'notes.txt', options: { append: true, lines: 3 } });
    expect(fixed.args.tags).toEqual(['a']);
    expect(argumentProblem(fixed.args, nestedTool)).toBeNull();
  });

  it('repairs a JSON-written nested object or array only when the declared type matches', () => {
    const fixed = repairToolArguments({
      target: '{"path":"a.txt","options":{"append":"true","lines":"5"}}', tags: '["a","b"]', mode: 'fast',
    }, nestedTool);
    expect(fixed.errors).toEqual([]);
    expect(fixed.args.target).toEqual({ path: 'a.txt', options: { append: true, lines: 5 } });
    expect(fixed.args.tags).toEqual(['a', 'b']);
    expect(fixed.notes.join(' ')).toMatch(/Repaired type of "target"/);
  });

  it('coerces numeric and boolean text and maps declared aliases', () => {
    const tool = { parameters: { path: { type: 'string', description: 'Path', required: true }, content: { type: 'string', description: 'Text' }, limit: { type: 'integer', description: 'Limit' }, dry_run: { type: 'boolean', description: 'Dry' } } } as unknown as Pick<ToolDefinition, 'parameters'>;
    const fixed = repairToolArguments({ filename: 'a.md', text: 'hello', limit: '7', dry_run: 'true' }, tool);
    expect(fixed.errors).toEqual([]);
    expect(fixed.args).toMatchObject({ path: 'a.md', content: 'hello', limit: 7, dry_run: true });
    expect(fixed.notes.join(' ')).toMatch(/Mapped "filename" to "path"/);
  });

  it('never guesses a value: unclear types, missing required fields and bad JSON stay errors', () => {
    const notNumber = repairToolArguments({ target: { path: 'a.txt' }, limit: 'many', mode: 'fast' }, nestedTool);
    expect(notNumber.args.limit).toBe('many');
    expect(notNumber.errors.join(' ')).toMatch(/\$\.limit: expected number/);

    const missing = repairToolArguments({ target: { path: 'a.txt' } }, nestedTool);
    expect(missing.errors.join(' ')).toMatch(/\$\.mode: required/);

    const badNested = repairToolArguments({ target: { options: { lines: 'x' } }, mode: 'fast' }, nestedTool);
    expect(badNested.errors.join(' ')).toMatch(/target\.properties\.path|target\.path/);

    const badJson = repairToolArguments('{not json', nestedTool);
    expect(badJson.errors[0]).toMatch(/not a valid JSON object/);
    expect(badJson.args).toEqual({});

    const extra = repairToolArguments({ target: { path: 'a.txt' }, mode: 'fast', mystery: 1 }, nestedTool);
    expect(extra.errors.join(' ')).toMatch(/mystery: not allowed/);
    expect(extra.args.mystery).toBe(1);
    expect(extra.notes.join(' ')).toMatch(/Kept unknown argument "mystery"/);
  });
});
