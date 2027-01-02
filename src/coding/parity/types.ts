/** Shared types for the coding parity tools. All external effects go through injectable runners or fetch. */

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
  truncated?: boolean;
}

export interface CommandOptions {
  cwd?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface CommandRunner {
  /** Runs one program with an argv array. Callers never pass a shell string. */
  run(command: string, args: string[], options?: CommandOptions): Promise<CommandResult>;
}

export type ParityErrorCode = 'bad-request' | 'invalid-path' | 'not-allowed' | 'requires-approval' | 'not-found' | 'failed';

export interface HttpResult {
  ok: boolean;
  status: number;
  text: string;
}

/** Minimal HTTP boundary so review, CI and connector tests never touch the network. */
export interface HttpClient {
  request(method: string, url: string, options?: { headers?: Record<string, string>; body?: string }): Promise<HttpResult>;
}

export interface Sleep {
  (ms: number): Promise<void>;
}
