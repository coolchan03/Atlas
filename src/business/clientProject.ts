/**
 * Client projects: one folder per client, nested inside the main Business project. A client project is an ordinary
 * nested project (parentId) with kind 'business'. This module holds the starting words, the description and the
 * validation, so the form and its tests share one source. Pure.
 */

/** The route template that opens the new-project form as a client project inside a business folder. */
export const CLIENT_PROJECT_TEMPLATE = 'business-client' as const;

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

/** Limits for a client project name. */
export const CLIENT_NAME_MAX = 120;

export interface ClientParentLike {
  id?: string;
  name?: string;
  kind?: string;
}

/** True when a Business project page should offer the "new client project" action. Pure. */
export function canAddClientProject(project: { kind?: string } | null | undefined): boolean {
  return project?.kind === 'business';
}

/** Clean, human description for a client folder inside a business project. Pure. */
export function clientProjectDescription(parentName?: string): string {
  const parent = clean(parentName) || 'your business folder';
  return `Client project inside ${parent}. Keeps one client's work in its own folder.`;
}

export interface ClientProjectNotesInput {
  parentName?: string;
  businessName?: string;
}

/**
 * Starting notes for a client project's chats. It says where the folder sits, what is the source of truth and what
 * the assistant must not do. Pure.
 */
export function clientProjectNotes(input: ClientProjectNotesInput = {}): string {
  const parent = clean(input.parentName) || 'your business folder';
  const business = clean(input.businessName) || 'this business';
  return [
    `You are working inside a client project folder for one client of ${business}. This folder sits inside the main business project "${parent}".`,
    'Use the saved Business Profile and the parent business folder\'s documents as the source of truth. Read them before giving advice or drafting anything. Ask for missing or conflicting client facts instead of guessing.',
    'Keep this client\'s decisions, deliverables, deadlines, notes and files in this client folder so the main business stays overview and this folder holds the detail.',
    'Do not fabricate client history, outcomes, figures, pricing, credentials, statistics, testimonials or service claims. Label estimates clearly.',
    'Do not contact the client, send messages or change client records without explicit approval. Parent folder sharing rules apply to documents shared down from the business folder.',
  ].join('\n');
}

export interface ClientProjectPrefill {
  description: string;
  systemPrompt: string;
}

/** Prefill for the new-project form, or null when the chosen folder is not a Business project. Pure. */
export function clientProjectPrefill(parent: ClientParentLike | null | undefined, businessName?: string): ClientProjectPrefill | null {
  if (!parent || parent.kind !== 'business') return null;
  const parentName = clean(parent.name) || 'your business folder';
  return {
    description: clientProjectDescription(parentName),
    systemPrompt: clientProjectNotes({ parentName, businessName }),
  };
}

export interface ClientProjectValidationInput {
  name?: string;
  parentId?: string;
  parent?: ClientParentLike | null;
}

export interface ClientProjectValidation {
  ok: boolean;
  name: string;
  error?: string;
}

/** Checks the client project form before saving. A client project needs a name and a Business parent folder. Pure. */
export function validateClientProject(input: ClientProjectValidationInput): ClientProjectValidation {
  const name = clean(input.name);
  if (!name) return { ok: false, name, error: 'Enter the client name or company name.' };
  if (name.length > CLIENT_NAME_MAX) return { ok: false, name, error: `Keep the client name to ${CLIENT_NAME_MAX} characters or fewer.` };
  if (!clean(input.parentId)) return { ok: false, name, error: 'Choose the business folder for this client project.' };
  if (!input.parent) {
    return { ok: false, name, error: 'The business folder was not found. Open your Business project and add the client from there.' };
  }
  if (input.parent.kind !== 'business') {
    return { ok: false, name, error: 'Client projects can only be added inside a Business project.' };
  }
  return { ok: true, name };
}

/** True when the edit route opens the new-client-project template for a project that does not exist yet. Pure. */
export function isClientProjectRequest(existingProject: unknown, template?: string): boolean {
  return !existingProject && template === CLIENT_PROJECT_TEMPLATE;
}

/** Page title for the project form. Pure. */
export function projectFormTitle(existingProject: unknown, clientRequest: boolean): string {
  if (existingProject) return 'Edit Project';
  return clientRequest ? 'New client project' : 'New Project';
}

/** Label, placeholder and accessibility label for the project name field. Pure. */
export function clientNameFieldCopy(clientRequest: boolean): { label: string; placeholder: string; accessibilityLabel: string } {
  return clientRequest
    ? { label: 'Client name *', placeholder: 'Client name (for example Acme Ltd)', accessibilityLabel: 'Client name' }
    : { label: 'Name *', placeholder: 'e.g., Spanish Learning, Code Review', accessibilityLabel: 'Project name' };
}

/** Looks up the chosen parent folder, if any. Pure. */
export function parentProjectFor<T extends ClientParentLike>(
  getProject: (id: string) => T | undefined,
  parentId?: string,
): T | undefined {
  return parentId ? getProject(parentId) : undefined;
}

export interface ClientSaveCheckInput {
  clientRequest: boolean;
  name?: string;
  parentId?: string;
  parent?: ClientParentLike | null;
}

/** The error to show before saving, or null when the form may save. Pure. */
export function clientSaveError(input: ClientSaveCheckInput): string | null {
  if (!clean(input.name)) {
    return input.clientRequest ? 'Please enter a name for the client project' : 'Please enter a name for the project';
  }
  if (!input.clientRequest) return null;
  const check = validateClientProject(input);
  return check.ok ? null : check.error || 'Check the client project details';
}
