/**
 * Live detail for a coding model call: which file the reply is writing, how many characters have arrived and the last
 * piece of text. It lets a person see that the model is still working or has stopped sending new output.
 */
import { formatCount } from '../services/progress/streamActivity';

const MAX_DETAIL = 170;
const PATH = /"path"\s*:\s*"([^"\\]{1,120})"/g;

/** Turns the raw JSON-like model text so far into one readable line. */
export function formatCodingStreamDetail(text: string): string {
  const chars = text.length;
  const cleaned = text.replace(/\\n/g, ' ').replace(/\\t/g, ' ').replace(/\\"/g, '"').replace(/\s+/g, ' ').trim();
  const paths = text.match(PATH);
  const last = paths && paths.length ? paths[paths.length - 1] : '';
  const path = last ? /"path"\s*:\s*"([^"\\]{1,120})"/.exec(last)?.[1] ?? '' : '';
  const lead = path ? `Writing ${path}` : 'Choosing the files';
  if (!chars) return 'Waiting for the model';
  const head = `${lead} · ${formatCount(chars)} characters`;
  if (!cleaned) return head.slice(0, MAX_DETAIL);
  const room = MAX_DETAIL - head.length - 6;
  if (room < 12) return head.slice(0, MAX_DETAIL);
  const tail = cleaned.length > room ? cleaned.slice(-room) : cleaned;
  return `${head} · ...${tail}`;
}

export interface StreamActivity {
  /** Starts a new model reply, so the next detail counts from zero. */
  reset(): void;
  /** Adds a token and reports at most once per `everyMs`, so the screen stays smooth. */
  push(token: string): void;
}

/** Throttled reporter for one streaming model call. The first token reports at once. */
export function createStreamActivity(update: (detail: string) => void, everyMs = 350): StreamActivity {
  let text = '';
  let lastAt = 0;
  return {
    reset() {
      text = '';
      lastAt = 0;
      update('Waiting for the model');
    },
    push(token: string) {
      text += token;
      const now = Date.now();
      if (lastAt && now - lastAt < everyMs) return;
      lastAt = now;
      update(formatCodingStreamDetail(text));
    },
  };
}
