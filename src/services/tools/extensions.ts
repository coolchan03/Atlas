import type { ToolCall, ToolResult, ToolDefinition } from './types';

export interface ToolExtensionContext { conversationId?: string; projectId?: string; taskId?: string }

export interface ToolExtension {
  id: string;
  getSystemPromptHint(context?: ToolExtensionContext): string;
  getOpenAISchemas?(context?: ToolExtensionContext): any[];
  // Tools that should surface in the main ToolPickerSheet (toggled via the core
  // enabledTools setting), as opposed to MCP which has its own picker.
  getToolDefinitions?(): ToolDefinition[];
  parseToolCalls(text: string): ToolCall[];
  stripFromVisibleText(text: string): string;
  canHandle(toolName: string, context?: ToolExtensionContext): boolean;
  execute(call: ToolCall): Promise<ToolResult>;
  enabledToolCount(context?: ToolExtensionContext): number;
}

const extensions: ToolExtension[] = [];

export function registerToolExtension(ext: ToolExtension): void {
  if (!extensions.some(e => e.id === ext.id)) extensions.push(ext);
}

export function getToolExtensions(): ToolExtension[] {
  return extensions;
}

export function _clearExtensionsForTesting(): void {
  extensions.length = 0;
}
