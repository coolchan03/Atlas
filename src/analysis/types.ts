/**
 * One shape for every analysis method, so the screen and the assistant tool offer the same inputs and show the
 * same answer. Every input is text, checked by the method itself. All numbers are worked out in code.
 */
export interface Field {
  id: string;
  label: string;
  help: string;
  /** A working sample: every method must run on its examples. */
  example: string;
  multiline?: boolean;
  optional?: boolean;
}

export interface Table { title: string; columns: string[]; rows: string[][] }

export interface Output {
  /** The answer in one or two sentences. */
  headline: string;
  tables: Table[];
  /** Assumptions and warnings the person needs before relying on the answer. */
  notes: string[];
  /** Pictures of the same numbers, added after the method runs. */
  charts?: import('../study/chart').ChartSpec[];
}

export type Values = Record<string, string>;

export type MethodGroup = 'Decisions' | 'Operations' | 'Statistics' | 'Econometrics' | 'Science' | 'Maths';

export interface Method {
  id: string;
  title: string;
  group: MethodGroup;
  /** For Science methods: the branch of science the method belongs to, such as Physics or Astronomy. */
  branch?: string;
  summary: string;
  fields: Field[];
  run: (values: Values) => Output;
}
