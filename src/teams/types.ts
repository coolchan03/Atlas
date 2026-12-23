/**
 * Teams: two or more members work on a project. In the default review mode the first member writes, the others review it,
 * deterministic checks run before any model vote, and the author answers each finding. In parallel mode the members do
 * separate subtasks at the same time, a reviewer resolves conflicting changes, and one deliverable is saved.
 * Pure types, no store or model.
 */
export interface MemberScope {
  /** Files this member may read or change. Unset = no file restriction (older teams). An empty list = no files. */
  files?: string[];
  /** True only when this member may use tools that go online or send data. Off by default. */
  network?: boolean;
  /** Names of allowed secrets. Team members never receive secret values in prompts or shared artifacts. */
  secrets?: string[];
  /** Limits for one member turn. */
  budget?: { maxSteps?: number; maxSeconds?: number };
}

export interface TeamMember {
  id: string;
  name: string;
  /** An existing agent (its system prompt is used). Unset = a new member defined only by rolePrompt. */
  agentId?: string;
  rolePrompt: string;
  /** Tool names this member may use. Each is checked against the policy and the member's scope before it runs. */
  tools: string[];
  /** What this member may reach and spend. Unset keeps the older behaviour: no network and no step limit change. */
  scope?: MemberScope;
  /** Parallel mode: workers do subtasks, the reviewer resolves conflicts and checks the merged result. */
  teamRole?: 'worker' | 'reviewer';
}

export type TeamCheck =
  | { id: string; kind: 'outline'; name: string; items: string[] }
  | { id: string; kind: 'banned'; name: string; words: string[] }
  | { id: string; kind: 'documents'; name: string; required: string[] }
  | { id: string; kind: 'phrase'; name: string; phrase: string };

export type TeamMode = 'review' | 'parallel';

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
  /** 'review' (default): one draft and review rounds. 'parallel': separate workstreams merged by a reviewer. */
  mode?: TeamMode;
  /** Most workstreams that run at the same time in parallel mode. */
  maxParallel?: number;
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
  kind: 'draft' | 'checks' | 'review' | 'reply' | 'revision' | 'workstream';
  text: string;
}

/** One test or check result on the final deliverable. */
export interface TeamTestResult {
  name: string;
  passed: boolean;
  detail?: string;
}

/** A file an artifact carries after a merge. */
export interface TeamArtifact {
  path: string;
  content: string;
  /** The member whose version this is, after any reviewer resolution. */
  from?: string;
}

/** The final product of a team run: what was made, how it was checked and what is still open. */
export interface TeamDeliverable {
  id: string;
  kind: 'document' | 'diff' | 'report';
  title: string;
  content: string;
  /** Starts at 1 and goes up with each resolved merge or revision of the final product. */
  revision: number;
  status: 'verified' | 'partial' | 'blocked';
  verifiedBy: 'checks' | 'reviewer' | 'none';
  tests: TeamTestResult[];
  openFindings: string[];
  artifacts: TeamArtifact[];
  createdAt: string;
}

/** One saved tool call receipt for a team member, used to prevent repeating a change after a restart. */
export interface TeamReceipt {
  id: string;
  key: string;
  memberId: string;
  tool: string;
  argsHash: string;
  risk: 'read' | 'edit' | 'execute' | 'sensitive-read' | 'write' | 'network' | 'send';
  status: 'ok' | 'error' | 'refused';
  at: string;
  resultPreview: string;
  /** Full result text kept for replay by the legacy adapter. */
  resultContent?: string;
}

export type TeamPhase = 'thinking' | 'running' | 'awaiting_permission' | 'paused' | 'failed' | 'done' | 'idle';

/** A summary of one parallel workstream. */
export interface WorkstreamSummary {
  id: string;
  title: string;
  memberId: string;
  memberName: string;
  dependsOn: string[];
  status: 'pending' | 'done' | 'failed';
  report?: string;
  files: string[];
  error?: string;
}

/** Live state saved as a team run goes, so a restart can show it and resume it. */
export interface TeamCheckpoint {
  phase: TeamPhase;
  round: number;
  transcript: TranscriptEntry[];
  findings: Finding[];
  receipts: TeamReceipt[];
  stepsDone: number;
  activeMemberId?: string;
  activeTool?: string;
  activeModel?: string;
  updatedAt: string;
  deliverable?: TeamDeliverable;
  workstreams?: WorkstreamSummary[];
  error?: string;
}

export interface TeamRunResult {
  status: 'clean' | 'open' | 'error';
  rounds: number;
  transcript: TranscriptEntry[];
  findings: Finding[];
  openFindings: Finding[];
  error?: string;
  /** The final product with revision, tests and open findings. Present on every finished run (old saved runs have none). */
  deliverable?: TeamDeliverable;
  receipts?: TeamReceipt[];
  phase?: TeamPhase;
  paused?: boolean;
  workstreams?: WorkstreamSummary[];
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
