/**
 * Connected Projects on the Windows host: Aera, Taxora and other protected accounting workspaces.
 * The host blocks broad shell, file and database access to a connected folder and allows only read or proposal
 * calls through its local MCP connection. The accounting app still asks the person before posting a change.
 */
import { callDesktop, desktopExtrasAvailable } from './host';

export interface ConnectedProject {
  id: string;
  name: string;
  kind: 'aera' | 'taxora' | 'project' | string;
  root: string;
  protected: true;
  mcp?: { command?: string; args?: string[]; workspaceId?: string };
}

export interface ConnectedAuditEntry {
  at: string;
  principal: string;
  client: string;
  workspaceId: string | null;
  tool: string;
  contentHash: string;
  decision: 'allow' | 'deny';
  reason?: string;
}

export const connectedProjectsAvailable = (): boolean => desktopExtrasAvailable();

export async function listConnectedProjects(): Promise<ConnectedProject[]> {
  const list = await callDesktop<ConnectedProject[]>('connected:list');
  return Array.isArray(list) ? list : [];
}

export async function saveConnectedProject(input: Omit<ConnectedProject, 'protected'>): Promise<ConnectedProject> {
  const id = String(input.id || '').trim();
  const root = String(input.root || '').trim();
  if (!id) throw new Error('A connected project needs an id.');
  if (!root) throw new Error('Choose the project folder.');
  const result = await callDesktop<{ project: ConnectedProject }>('connected:save', {
    id, name: String(input.name || id).trim(), kind: String(input.kind || 'project').trim(), root, ...(input.mcp ? { mcp: input.mcp } : {}),
  });
  return result.project;
}

export async function removeConnectedProject(id: string): Promise<boolean> {
  const result = await callDesktop<{ removed: boolean }>('connected:remove', { id });
  return result?.removed === true;
}

export async function connectedProjectAudit(): Promise<ConnectedAuditEntry[]> {
  const list = await callDesktop<ConnectedAuditEntry[]>('connected:audit');
  return Array.isArray(list) ? list : [];
}

/** Ask for the local OCR package and return the honest host status. Never downloads without `consent: true`. */
export async function provisionLocalOcr(engine?: string, consent = false): Promise<{ ok?: boolean; reason?: string; ready?: boolean; source?: string }> {
  return callDesktop('ocr:provision', { consent: consent === true, ...(engine ? { engine } : {}) });
}

export async function localOcrReadiness(language?: string, engine?: string): Promise<{ ready: boolean; source: string; reason?: string; error?: string }> {
  return callDesktop('ocr:provisioning', { ...(language ? { language } : {}), ...(engine ? { engine } : {}) });
}
