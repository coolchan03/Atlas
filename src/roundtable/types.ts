export interface Role {
  id: string;
  name: string;
  persona: string;
  /** The person takes this role: the session waits for them at its steps. */
  human?: boolean;
  /** This role's turns can be drawn as a picture (a narrator's scene), when the person turns pictures on. */
  draws?: boolean;
}

type StepKind = 'say' | 'player' | 'hidden';

export interface Step {
  role: string;
  kind: StepKind;
  instruction: string;
  /** A reply that matches this ends the discussion early: the session jumps to its closing step. */
  endsIf?: string;
  /** The closing step: where "wrap up" and an early end land. */
  closing?: boolean;
  /** Most sentences the speaker may use. */
  sentences?: number;
  /** This turn can be drawn when pictures are on, whatever its role (a tutor's example, a memory written up). */
  draws?: boolean;
  /** A second-pass check: this step's role reviews the latest turn of the role named here. Its reply begins APPROVED, or lists what is still wrong. */
  reviews?: string;
}

export type { RequiredPoint } from './requiredPoints';

/** How long each spoken answer may be. */
export type AnswerLength = 'brief' | 'standard' | 'detailed';

/** One web result kept for a side, with its own query so the two sides stay independent. */
export interface RoundtableSource {
  title: string;
  url?: string;
  snippet: string;
  query: string;
  retrievedAt: number;
}

export interface RoundtableFormat {
  id: string;
  label: string;
  blurb: string;
  /** What to type in the topic box. */
  topicHint: string;
  roles: (topic: string) => Role[];
  /** `seated` is who the person put at the table, in formats that let them choose (`seats`). */
  plan: (rounds: number, seated?: Role[]) => Step[];
  /** The person chooses who is at the table; this role id chairs and cannot leave it. */
  seats?: { chair: string };
  /** Rules every role follows in this format. */
  rules: string;
  defaultRounds: number;
  maxRounds: number;
  /** A shared state kept by a hidden role and shown to the others (a game's inventory and place). */
  state?: boolean;
}

