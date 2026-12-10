/**
 * Checks a built-in tool call's arguments against that tool's declared parameters, before the tool runs. The declared list is
 * turned into the schema subset that toolCallSchemaCheck.ts checks. An alias the model used for a parameter (see PARAM_ALIASES)
 * counts as that parameter, the same way arg() reads it, so a valid alias is not refused.
 */
import type { ToolCall, ToolDefinition } from './types';
import { AVAILABLE_TOOLS } from './registry';
import { PARAM_ALIASES } from './toolArgs';
import { checkToolCallAgainstSchema, type ToolSchema } from '../toolCallSchemaCheck';

export function schemaForTool(tool: ToolDefinition): ToolSchema {
  const entries = Object.entries(tool.parameters);
  return {
    type: 'object',
    properties: Object.fromEntries(entries.map(([key, param]) => [key, { type: param.type as ToolSchema['type'], enum: param.enum }])),
    required: entries.filter(([, param]) => param.required).map(([key]) => key),
  };
}

const present = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

/** The arguments with each declared parameter filled from its alias when the model used the alias instead. */
export function argsWithAliases(args: Record<string, unknown>, tool: ToolDefinition): Record<string, unknown> {
  const out: Record<string, unknown> = { ...args };
  for (const key of Object.keys(tool.parameters)) {
    if (present(out[key])) continue;
    const alias = (PARAM_ALIASES[key] ?? []).find((alt) => present(args[alt]));
    if (alias) out[key] = args[alias];
  }
  return out;
}

/** A readable problem list when the call does not match its tool, or null when it may run. Extension tools are not checked here. */
export function toolCallSchemaProblem(call: ToolCall): string | null {
  const tool = AVAILABLE_TOOLS.find((t) => t.name === call.name);
  if (!tool) return null;
  const check = checkToolCallAgainstSchema(argsWithAliases(call.arguments ?? {}, tool), schemaForTool(tool));
  return check.ok ? null : check.errors.join('; ');
}
