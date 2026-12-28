/** Context and model storage helpers: usage split, editable summaries, size totals and duplicate detection. */
export interface ContextPart { id: string; label: string; chars: number }
export interface ContextUsage { totals: { chars: number; tokens: number; percent: number }; parts: Array<ContextPart & { tokens: number; percent: number }> }
const tokensOf = (chars: number): number => Math.ceil(Math.max(0, chars) / 4);

export function contextUsage(input: { contextTokens: number; attachments: ContextPart[]; memory: ContextPart[]; conversation: ContextPart[] }): ContextUsage {
  const all = [...input.attachments, ...input.memory, ...input.conversation];
  const chars = all.reduce((sum, p) => sum + Math.max(0, p.chars), 0);
  const tokens = tokensOf(chars);
  const limit = Math.max(1, input.contextTokens || 1);
  const parts = all.map((p) => {
    const t = tokensOf(p.chars);
    return { ...p, tokens: t, percent: Math.round((t / limit) * 1000) / 10 };
  });
  return { totals: { chars, tokens, percent: Math.round((tokens / limit) * 1000) / 10 }, parts };
}

export function editConversationSummary(summary: string, next: string): string {
  return next.trim().slice(0, 4000);
}

export function supportingFileTotals(files: Array<{ name: string; size: number }>): { count: number; totalBytes: number; largest: string | null } {
  return {
    count: files.length,
    totalBytes: files.reduce((sum, f) => sum + Math.max(0, f.size), 0),
    largest: files.length ? [...files].sort((a, b) => b.size - a.size)[0].name : null,
  };
}

/** Duplicate files by same lower-case name and size, or same content hash when both have one. */
export function findDuplicateFiles(files: Array<{ name: string; size: number; hash?: string }>): Array<{ keep: string; duplicates: string[] }> {
  const groups = new Map<string, string[]>();
  for (const file of files) {
    const key = file.hash ? `h:${file.hash}` : `n:${file.name.trim().toLowerCase()}|${file.size}`;
    groups.set(key, [...(groups.get(key) ?? []), file.name]);
  }
  return [...groups.values()].filter((names) => names.length > 1).map((names) => ({ keep: names[0], duplicates: names.slice(1) }));
}
