/**
 * Teams: two or more members work on a project, one member at a time. The first member writes the first full answer,
 * the others review it in turn, deterministic checks run before any model vote, and the first member answers each
 * finding. Parallel team runs are not offered: one model works on one member turn at a time on the hardware this app
 * targets. Pure types, no store or model.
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
  kind: 'draft' | 'checks' | 'review' | 'reply' | 'revision' | 'workstream';
  text: string;
}

/** Where a test result came from. Only a deterministic check or a real executor receipt counts as evidence. */
export type TeamTestProvenance = 'check' | 'executor' | 'model-claim' | 'worker-claim';

/** One test or check result on the final deliverable. */
export interface TeamTestResult {
  name: string;
  passed: boolean;
  detail?: string;
  /** 'check' and 'executor' are trusted; 'model-claim' and 'worker-claim' come from model text and never verify a deliverable. */
  provenance?: TeamTestProvenance;
  /** True only when a real check or executor ran the test. */
  executed?: boolean;
  /** Captured log or receipt id for an executed test. */
  evidence?: string;
}

/** A durable file written for one artifact during atomic export. */
export interface TeamArtifactFileHandle {
  workspaceRoot: string;
  relativePath: string;
  absolutePath: string;
  checksum: string;
  bytes: number;
  exportedAt: string;
  /** True when this export replaced a file that already existed in the workspace. */
  replaced: boolean;
  /** Backup path inside the export folder used to undo a replaced file. */
  backupPath?: string;
}

/** One atomic artifact export: every handle and the root used for rollback. */
export interface TeamArtifactExport {
  id: string;
  workspaceRoot: string;
  exportRoot: string;
  exportedAt: string;
  handles: TeamArtifactFileHandle[];
  rolledBackAt?: string;
  error?: string;
}

/** A file an artifact carries after a merge. */
export interface TeamArtifact {
  path: string;
  content: string;
  /** The member whose version this is, after any reviewer resolution. */
  from?: string;
  /** Durable file handle after atomic export to the team workspace. */
  fileHandle?: TeamArtifactFileHandle;
}

/** The final product of a team run: what was made, how it was checked and what is still open. */
export interface TeamDeliverable {
  id: string;
  kind: 'document' | 'diff' | 'report';
  title: string;
  content: string;
  /** Starts at 1 and goes up with each resolved merge or revision of the final product. */
  revision: number;
  /** 'verified' needs at least one executed passing check or executor receipt and no open point. */
  status: 'verified' | 'reviewed' | 'unverified' | 'draft' | 'partial' | 'blocked';
  verifiedBy: 'checks' | 'reviewer' | 'none';
  tests: TeamTestResult[];
  openFindings: string[];
  artifacts: TeamArtifact[];
  /** Durable export record when artifacts were written to a scoped workspace. */
  artifactExport?: TeamArtifactExport;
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

/** A summary from an older saved parallel run. New runs never create workstreams. */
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
  /** Legacy: only present on runs saved before parallel teams were removed. */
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

/** Omit applied to each member of the check union (plain Omit would merge the union and lose the variant fields). */
type CheckWithoutId = TeamCheck extends infer C ? (C extends TeamCheck ? Omit<C, 'id'> : never) : never;

/** A starting team. Presets are data: instantiate one to get a team the person can edit or clone. */
export interface TeamPreset {
  id: string;
  name: string;
  description: string;
  members: Omit<TeamMember, 'id'>[];
  checks: CheckWithoutId[];
  roundLimit: number;
}
