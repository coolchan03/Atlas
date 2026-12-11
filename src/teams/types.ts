/**
 * Teams: two or more members talk in rounds on a project. The first member writes a message, the others review it,
 * deterministic checks run before any model vote, and the author answers each finding. Pure types, no store or model.
 */
export interface TeamMember {
  id: string;
  name: string;
  /** An existing agent (its system prompt is used). Unset = a new member defined only by rolePrompt. */
  agentId?: string;
  rolePrompt: string;
  /** Tool names this member may use. Recorded and shown; the single-turn model call does not run tools yet. */
  tools: string[];
}

export type TeamCheck =
  | { id: string; kind: 'outline'; name: string; items: string[] }
  | { id: string; kind: 'banned'; name: string; words: string[] }
  | { id: string; kind: 'documents'; name: string; required: string[] }
  | { id: string; kind: 'phrase'; name: string; phrase: string };

export interface Team {
  id: string;
  name: string;
  presetId?: string;
  projectId?: string;
  /** Number of review rounds before open findings go to the person. */
  roundLimit: number;
  members: TeamMember[];
  /** When on, a run lets its members use tools that change things or go online, in the team's chat. Off by default. */
  memberToolsAllowed?: boolean;
  checks: TeamCheck[];
  createdAt: string;
  updatedAt: string;
}

export interface Finding {
  id: string;
  /** Check findings: the hit key, so the same problem is recognised after a revision. */
  key?: string;
  /** The passage (a sentence or an outline point) the finding is about. */
  passage: string;
  issue: string;
  source: 'check' | 'model';
  status: 'open' | 'closed';
  /** 'check' = a deterministic check passes now; 'reviewer' = the reviewer confirmed it is resolved. */
  closedBy?: 'check' | 'reviewer';
  round: number;
}

export interface TranscriptEntry {
  id: string;
  round: number;
  speakerId: string;
  speakerName: string;
  kind: 'draft' | 'checks' | 'review' | 'reply' | 'revision';
  text: string;
}

export interface TeamRunResult {
  status: 'clean' | 'open' | 'error';
  rounds: number;
  transcript: TranscriptEntry[];
  findings: Finding[];
  openFindings: Finding[];
  error?: string;
}

/** Sends one prompt to one member and returns the text of its reply. Injected so the loop is testable. */
export type MemberCall = (member: TeamMember, prompt: string) => Promise<string>;

/** A hit from a deterministic check on the current draft. `key` identifies the same problem across revisions. */
export interface CheckHit {
  checkId: string;
  key: string;
  passage: string;
  issue: string;
}
