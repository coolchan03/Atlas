import RNFS from 'react-native-fs';
import { workspaceDir } from '../atlasTools/deviceTools';
import { writeDocx, type DocumentStyle } from '../services/docxExport';
import { localUniqueId } from '../utils/uniqueId';
import { artifactExtension, artifactFileName, type Artifact } from './model';
import { isPublicPinSource,livePinScope } from '../pins/privacy';

/** Export is an explicit copy, outside the versioned library; never overwrite another export. */
/** `word` exports a Word document in the chosen look (plain unless asked); otherwise the text is copied as it is. */
export async function exportArtifact(artifact: Artifact, revisionId: string, out: { word?: boolean; look?: DocumentStyle } = {}): Promise<string> {
  const { word = false, look = 'plain' } = out;
  if(artifact.source&&!isPublicPinSource(artifact.source.conversationId,livePinScope())) throw new Error('The original source is protected or cannot be verified.');
  const revision = artifact.revisions.find(r=>r.id===revisionId);
  if (!revision) throw new Error('That revision no longer exists.');
  if (word && artifact.format !== 'markdown' && artifact.format !== 'text') throw new Error('Word export supports Markdown or plain text.');
  const dir = `${await workspaceDir()}/Artifacts`;
  await RNFS.mkdir(dir);
  const stamp = localUniqueId('export');
  const ext = word ? 'docx' : artifactExtension(artifact);
  // A code file named "cart.ts" exports as "cart-<stamp>.ts", not "cart.ts-<stamp>.ts".
  const base = artifact.format === 'code' ? artifact.title.replace(new RegExp(`\\.${ext}$`, 'i'), '') : artifact.title;
  const target = `${dir}/${artifactFileName(base,{ext},stamp)}`;
  if (await RNFS.exists(target)) throw new Error('Export already exists. Please try again.');
  if (word) {
    const temp = await writeDocx(`${artifact.title} ${stamp}`, revision.text, look);
    try { await RNFS.copyFile(temp,target); } finally { await RNFS.unlink(temp).catch(()=>undefined); }
  } else await RNFS.writeFile(target,revision.text,'utf8');
  return target;
}
