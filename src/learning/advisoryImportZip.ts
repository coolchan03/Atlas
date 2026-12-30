/**
 * The file side of the the earlier advisory app import. It reads the app's files as the app keeps them: the the earlier advisory app folder itself
 * (on Windows, or copied to the phone), a ZIP of that folder, or the knowledge ZIP the app's dashboard exports. It shows what it
 * found, then adds it after a yes. Nothing on the the app side is changed or needed.
 */
import { Alert } from 'react-native';
import RNFS from 'react-native-fs';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { discardStage, stageZip } from './zipStaging';
import { learningKnowledgeDb } from './knowledgeDb';
import { importLedger } from './knowledgePorting';
import { describeAdvisoryImport, planAdvisoryImport } from './advisoryImport';
import { newItem, useLearningStore } from './store';

/** Only the files the import reads: model files, logs and everything else are left alone. */
export const ADVISORY_WANTED = /((^|\/)records\/[0-9a-f]{64}\.json|(^|\/)manifest\.json|lifecycle-index\.json|feedback\/outcomes\.jsonl|evolution\/[^/]*ledger[^/]*\.json|street-school\.json|methodology(\.default)?\.json|agent-guides\/[^/]+\.md)$/i;
/** Folders the walk never enters: models, runtimes, OpenClaw state, logs, backups and other programs' files. */
export const ADVISORY_SKIP_DIR = /^(\..*|node_modules|runtime|models?|ollama.*|openclaw.*|hostarchive|.*backups?|logs?|cache|te?mp|whisper.*|python.*|node|git|shortcuts)$/i;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_WANTED = 20000;

const confirm = (summary: string, topic: string): Promise<boolean> => new Promise((resolve) => {
  Alert.alert('Add the earlier advisory app\'s knowledge?', `Into "${topic}": ${summary}.\n\nNothing arrives as verified: findings and market facts wait for your review, and lessons start unscored.`, [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Add it', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) });
});

/** Plans the import, asks, then writes it in one transaction and adds the approved questions. Null when the person backed out. */
async function applyAdvisoryFiles(files: Record<string, string>, agentId: string, topic: string): Promise<string | null> {
  const plan = planAdvisoryImport(files, topic);
  const said = describeAdvisoryImport(plan.counts);
  if (!(await confirm(said, topic))) return null;
  const result = importLedger(learningKnowledgeDb, plan.records);
  const store = useLearningStore.getState();
  const known = new Set(store.get(agentId).bank.map((b) => b.q.toLowerCase()));
  const fresh = plan.questions.filter((q) => !known.has(q.toLowerCase()));
  if (fresh.length) store.addItems(agentId, fresh.map((q) => newItem(q, store.get(agentId).round, 'approved')));
  const already = result.skipped ? ` ${result.skipped} were already here.` : '';
  const left = plan.skipped.length ? ` ${plan.skipped.length} item${plan.skipped.length === 1 ? ' was' : 's were'} left out (not accepted in the earlier advisory app, or unreadable).` : '';
  return `Added ${result.added} record${result.added === 1 ? '' : 's'} and ${fresh.length} study question${fresh.length === 1 ? '' : 's'} from: ${said}.${already}${left}`;
}

type FolderFs = Pick<typeof RNFS, 'readDir'> & { readFile: (path: string, encoding: 'utf8') => Promise<string> };

/** Walks a folder for the app's knowledge files and reads only those. Paths come back relative to the folder picked. */
export async function readAdvisoryFolder(dir: string, fs: FolderFs = RNFS): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  let count = 0;
  const walk = async (path: string, rel: string, depth: number): Promise<void> => {
    if (depth > 10) return;
    for (const it of await fs.readDir(path)) {
      const name = `${rel}${it.name}`;
      if (it.isDirectory()) {
        if (!ADVISORY_SKIP_DIR.test(it.name)) await walk(it.path, `${name}/`, depth + 1);
      } else if (ADVISORY_WANTED.test(name) && (Number(it.size) || 0) <= MAX_FILE_BYTES) {
        count += 1;
        if (count > MAX_WANTED) throw new Error('That folder holds more the app files than Atlantis reads at once. Pick the AdvisoryData folder inside it.');
        files[name] = await fs.readFile(it.path, 'utf8');
      }
    }
  };
  await walk(dir.replace(/\/+$/, ''), '', 0);
  return files;
}

/** Pick the the earlier advisory app folder (or the AdvisoryData folder inside it) and import from it. */
export async function pickFolderAndImportAdvisory(agentId: string, topic: string): Promise<string | null> {
  const { pickAnyFolder } = require('../folders/folderAccess') as typeof import('../folders/folderAccess');
  const picked = await pickAnyFolder();
  if (!picked) return null;
  return applyAdvisoryFiles(await readAdvisoryFolder(picked.dir), agentId, topic);
}

/** Pick a ZIP: the knowledge ZIP the app's dashboard exports, or a ZIP of the the earlier advisory app folder. */
export async function pickZipAndImportAdvisory(agentId: string, topic: string): Promise<string | null> {
  const { pick, isErrorWithCode, errorCodes, types } = require('@react-native-documents/picker'); // NOSONAR: loaded lazily like the other pickers
  let file: { uri: string; name?: string | null } | undefined;
  try { [file] = await pick({ mode: 'open', allowMultiSelection: false, type: [types.allFiles] }); }
  catch (e: any) { if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return null; throw e; }
  if (!file) return null;
  if (!/\.zip$/i.test(file.name || '')) throw new Error('Pick a .zip: the knowledge ZIP from the earlier advisory app\'s dashboard, or a ZIP of the the earlier advisory app folder.');
  const staged = await stageZip(await resolvePickedFileUri(file.uri, file.name || 'advisory.zip'));
  try {
    const files: Record<string, string> = {};
    for (const e of staged.entries) {
      if (e.kind === 'unsafe' || !ADVISORY_WANTED.test(e.name) || e.size > MAX_FILE_BYTES) continue;
      files[e.name] = await RNFS.readFile(e.path, 'utf8');
    }
    return await applyAdvisoryFiles(files, agentId, topic);
  } finally { await discardStage(staged); }
}
