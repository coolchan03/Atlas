/**
 * Private-data-safe diagnostics for model requests. Only counts, section names, profile and latency are kept.
 * Prompt text, tool schemas, user messages and model output never enter this store.
 */
import { create } from 'zustand';

export interface PromptSectionSize { label: string; chars: number }
export interface PromptDiagnostics {
  at: number;
  provider: string;
  profile: string;
  systemMessages: number;
  sections: PromptSectionSize[];
  systemChars: number;
  historyMessages: number;
  toolCount: number;
  toolSchemaChars: number;
  totalChars: number;
  approxTokens: number;
  mergedSystems: number;
  latencyMs?: number;
  note?: string;
}

export interface PromptDiagnosticsInput {
  provider: string;
  profile?: string;
  messages: Array<{ role?: string; content?: unknown; toolCalls?: unknown[] }>;
  tools?: unknown[] | number;
  mergedSystems?: number;
  latencyMs?: number;
  note?: string;
}

const MAX_HISTORY = 20;

function textOf(content: unknown): string {
  return typeof content === 'string' ? content : '';
}

/** Splits the composed system prompt by its predictable "## Section" headers. */
export function promptSections(systemText: string): PromptSectionSize[] {
  const sections: PromptSectionSize[] = [];
  const matches = [...systemText.matchAll(/^## ([^\n]+)\n?/gm)];
  if (!matches.length) return systemText.trim() ? [{ label: 'System prompt', chars: systemText.length }] : [];
  for (let i = 0; i < matches.length; i += 1) {
    const label = (matches[i][1] ?? 'Section').trim();
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? systemText.length) : systemText.length;
    sections.push({ label, chars: Math.max(0, end - start) });
  }
  return sections;
}

function schemaChars(tools: unknown[] | number | undefined): { count: number; chars: number } {
  if (typeof tools === 'number') return { count: tools, chars: 0 };
  if (!Array.isArray(tools)) return { count: 0, chars: 0 };
  let chars = 0;
  try { chars = JSON.stringify(tools).length; } catch { chars = 0; }
  return { count: tools.length, chars };
}

function activeProfileLabel(): string {
  try {
    const { activeModelBudgetProfile } = require('./models/activeModelBudget') as typeof import('./models/activeModelBudget');
    const { resolveCapabilityProfile } = require('./models/modelCapability') as typeof import('./models/modelCapability');
    const app = require('../stores/appStore').useAppStore.getState();
    const remote = require('../stores/remoteServerStore').useRemoteServerStore.getState();
    const info = app.activeModelInfo;
    const active = activeModelBudgetProfile({
      activeModel: app.downloadedModels.find((m: { id?: string }) => m.id === app.activeModelId),
      ...(info ? { activeModelInfo: info } : {}),
      remoteModelActive: !!(remote.activeServerId && remote.activeRemoteTextModelId),
    });
    return resolveCapabilityProfile(active.model, active.remote).label;
  } catch {
    return 'Unknown';
  }
}

/** Builds a diagnostics record from the final messages. No content is copied into the result. */
export function buildPromptDiagnostics(input: PromptDiagnosticsInput): PromptDiagnostics {
  const systems = input.messages.filter((m) => m.role === 'system');
  const systemText = systems.map((m) => textOf(m.content)).join('\n\n');
  const history = input.messages.filter((m) => m.role !== 'system');
  const historyChars = history.reduce((sum, m) => sum + textOf(m.content).length, 0);
  const tools = schemaChars(input.tools);
  const totalChars = systemText.length + historyChars + tools.chars;
  return {
    at: Date.now(),
    provider: input.provider,
    profile: input.profile || activeProfileLabel(),
    systemMessages: systems.length,
    sections: promptSections(systemText),
    systemChars: systemText.length,
    historyMessages: history.length,
    toolCount: tools.count,
    toolSchemaChars: tools.chars,
    totalChars,
    approxTokens: Math.ceil(totalChars / 4),
    mergedSystems: input.mergedSystems ?? 0,
    ...(typeof input.latencyMs === 'number' ? { latencyMs: Math.max(0, Math.round(input.latencyMs)) } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
}

interface PromptDiagnosticsState {
  last: PromptDiagnostics | null;
  history: PromptDiagnostics[];
  record: (input: PromptDiagnosticsInput) => PromptDiagnostics;
  clear: () => void;
}

export const usePromptDiagnostics = create<PromptDiagnosticsState>((set, get) => ({
  last: null,
  history: [],
  record: (input) => {
    const record = buildPromptDiagnostics(input);
    set({ last: record, history: [record, ...get().history].slice(0, MAX_HISTORY) });
    return record;
  },
  clear: () => set({ last: null, history: [] }),
}));

/** One short line for settings and tests. Never includes prompt text. */
export function describePromptDiagnostics(d: PromptDiagnostics | null): string {
  if (!d) return 'No model request has been measured yet.';
  const tools = d.toolCount === 1 ? '1 tool' : `${d.toolCount} tools`;
  const latency = typeof d.latencyMs === 'number' ? `, ${d.latencyMs} ms` : '';
  return `${d.provider} · ${d.profile} · ${d.systemMessages} system message${d.systemMessages === 1 ? '' : 's'} · ${d.systemChars} system chars · ${d.historyMessages} history messages · ${tools} (${d.toolSchemaChars} schema chars) · about ${d.approxTokens} tokens${latency}`;
}
