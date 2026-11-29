/** What the Windows app offers the page. Present only in the Atlas app for Windows; every other build has none of it. */
export type ControlResult = { ok: true; result: unknown } | { ok: false; error: string };
export interface ControlHost { call: (action: string, args: Record<string, unknown>) => Promise<ControlResult> }

export const controlHost = (): ControlHost | undefined => (globalThis as { atlasHost?: { control?: ControlHost } }).atlasHost?.control;

/** Skill scripts and PC tools work only where this is true. */
export const hasPcControl = (): boolean => !!controlHost();
