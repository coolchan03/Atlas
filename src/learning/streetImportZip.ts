/** The file side of the Street Advisory import: pick the export zip, check and unpack it, show what is in it, then add it after a yes. */
import { Alert } from 'react-native';
import RNFS from 'react-native-fs';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { discardStage, stageZip } from './zipStaging';
import { learningKnowledgeDb } from './knowledgeDb';
import { importLedger } from './knowledgePorting';
import { describeStreetImport, planStreetImport } from './streetImport';
import { newItem, useLearningStore } from './store';

/** Only the files the import reads, and never a large one: model files, logs and anything else in the zip are left alone. */
const WANTED = /(knowledge\/records\/[0-9a-f]{64}\.json|lifecycle-index\.json|feedback\/outcomes\.jsonl|evolution\/[^/]*ledger[^/]*\.json|street-school\.json|methodology(\.default)?\.json|agent-guides\/[^/]+\.md)$/i;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const confirm = (summary: string, topic: string): Promise<boolean> => new Promise((resolve) => {
  Alert.alert('Add Street Advisory\'s knowledge?', `Into "${topic}": ${summary}.\n\nNothing arrives as verified: findings and market facts wait for your review, and lessons start unscored.`, [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Add it', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) });
});

/** Returns what was added, or null when the person backed out. */
export async function pickAndImportStreet(agentId: string, topic: string): Promise<string | null> {
  const { pick, isErrorWithCode, errorCodes, types } = require('@react-native-documents/picker'); // NOSONAR: loaded lazily like the other pickers
  let file: { uri: string; name?: string | null } | undefined;
  try { [file] = await pick({ mode: 'open', allowMultiSelection: false, type: [types.allFiles] }); }
  catch (e: any) { if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return null; throw e; }
  if (!file) return null;
  if (!/\.zip$/i.test(file.name || '')) throw new Error('Pick the .zip that Street Advisory\'s "Export for Atlas" made.');
  const staged = await stageZip(await resolvePickedFileUri(file.uri, file.name || 'street.zip'));
  try {
    const files: Record<string, string> = {};
    for (const e of staged.entries) {
      if (e.kind === 'unsafe' || !WANTED.test(e.name) || e.size > MAX_FILE_BYTES) continue;
      files[e.name] = await RNFS.readFile(e.path, 'utf8');
    }
    const plan = planStreetImport(files, topic);
    const said = describeStreetImport(plan.counts);
    if (!(await confirm(said, topic))) return null;
    const result = importLedger(learningKnowledgeDb, plan.records);
    const store = useLearningStore.getState();
    const known = new Set(store.get(agentId).bank.map((b) => b.q.toLowerCase()));
    const fresh = plan.questions.filter((q) => !known.has(q.toLowerCase()));
    if (fresh.length) store.addItems(agentId, fresh.map((q) => newItem(q, store.get(agentId).round, 'approved')));
    const already = result.skipped ? ` ${result.skipped} were already here.` : '';
    const left = plan.skipped.length ? ` ${plan.skipped.length} item${plan.skipped.length === 1 ? ' was' : 's were'} left out (not accepted in Street Advisory, or unreadable).` : '';
    return `Added ${result.added} record${result.added === 1 ? '' : 's'} and ${fresh.length} study question${fresh.length === 1 ? '' : 's'} from: ${said}.${already}${left}`;
  } finally { await discardStage(staged); }
}
