/** Lets the person choose PDF, Word, text or spreadsheet files and reads their words, so they can be shared with a team or a round table. */
import { pick as pickDocument, keepLocalCopy, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { documentService } from '../services/documentService';

export interface PickedText { name: string; text: string }

/** The chosen files with their words; empty when the person backs out. Throws when a chosen file has no readable words. */
export async function pickTextFiles(): Promise<PickedText[]> {
  try {
    const picked = await pickDocument({ type: [types.pdf, types.docx, types.plainText, types.csv, types.xlsx, types.pptx], mode: 'import', allowMultiSelection: true });
    const read: PickedText[] = [];
    for (const file of picked) {
      const name = file.name ?? 'file';
      const [copy] = await keepLocalCopy({ files: [{ uri: file.uri, fileName: name }], destination: 'documentDirectory' });
      const doc = await documentService.processDocumentFromPath(copy.status === 'success' ? copy.localUri : file.uri, name);
      const text = (doc?.textContent ?? '').trim();
      if (!text) throw new Error(`${name} has no readable words.`);
      read.push({ name, text });
    }
    return read;
  } catch (e) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return [];
    throw e;
  }
}
