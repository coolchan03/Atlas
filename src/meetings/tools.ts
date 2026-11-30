/** The AI's meeting tool: minutes from a pasted transcript or a saved recording, saved as a document and (optionally) its action items listed. */
import { useArtifacts } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { buildMinutes, minutesMarkdown, parseTranscript } from './minutes';

export const MEETING_TOOLS: ToolSpec[] = [
  { name: 'meeting_minutes', description: 'Make meeting or lecture minutes from a transcript ("Name: words" lines) or from a saved recording by its id: who spoke and for how long, decisions, action items with owners and dates, open questions and the main topics. Saved as a document.', tags: ['meeting', 'minutes', 'transcript', 'action items', 'lecture notes', 'recording', 'decisions', 'summary of meeting', 'notes'],
    input: { title: { type: 'string', description: 'Meeting name', required: true, maxLength: 80 }, transcript: { type: 'string', description: 'The transcript text', maxLength: 200_000 }, recordingId: { type: 'string', description: 'Id of a saved recording instead of a transcript' } },
    output: 'The minutes (markdown), the document id and the action items.', permissions: ['compute'],
    run: (a) => {
      let parsed: ReturnType<typeof parseTranscript>;
      if (a.recordingId) {
        const rec = require('../atlasRecorder/store').useRecordings.getState().recordings.find((r: { id: string }) => r.id === a.recordingId);
        if (!rec?.utterances?.length) throw new Error('That recording has no transcript yet.');
        parsed = { utterances: rec.utterances, names: rec.speakerNames ?? {} };
      } else if (typeof a.transcript === 'string' && a.transcript.trim()) parsed = parseTranscript(a.transcript);
      else throw new Error('Give a transcript, or the id of a saved recording.');
      const minutes = buildMinutes(parsed.utterances, parsed.names);
      const text = minutesMarkdown(String(a.title).trim(), minutes);
      const doc = useArtifacts.getState().create({ kind: 'document', title: `Minutes: ${String(a.title).trim().slice(0, 60)}`, data: JSON.stringify({ text }) });
      return { documentId: doc.id, minutes: text, actionItems: minutes.actionItems };
    } },
];
