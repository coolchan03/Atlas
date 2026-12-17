/**
 * Folders inside the app's own documents folder that hold the person's records: every chat's attachments, protected and
 * project documents, recordings, learning data and logs. File tools run for one chat and must not list or read these,
 * because they would reach other chats, locked projects and private chats without any of those checks.
 * A chat's own attachments are read through their references (manage_document read_attachment), never by path.
 */
export const APP_PRIVATE_FOLDERS = new Set([
  'attachments', 'atlas-protected-docs', 'accounting-vault', 'atlas-project-files', 'atlas-project-snapshots',
  'atlas-recordings', 'atlas-compositions', 'atlas-undo', 'atlas-ocr-checkpoints', 'atlas-coding', 'atlas-exports',
  'learning', 'learned', 'longrun', 'research_libraries', 'read-aloud', 'whisper-models', 'image_models', 'OffgridMobile_Images',
]);

export const APP_PRIVATE_PATH_MESSAGE = "That is Atlantis's own storage, which file tools cannot open. To work with a file from a chat, attach it to this chat.";

/** True for the app documents folder itself, a private folder in it (or anything inside one), a project folder or a log file there. */
export function isAppPrivatePath(path: string, documentsDir: string | undefined): boolean {
  if (!documentsDir) return false;
  const root = documentsDir.replace(/\/+$/, '');
  const clean = path.replace(/\/+$/, '');
  if (clean === root) return true;
  if (!clean.startsWith(`${root}/`)) return false;
  const first = clean.slice(root.length + 1).split('/')[0];
  return APP_PRIVATE_FOLDERS.has(first) || first.startsWith('project_') || /\.log$/i.test(first);
}
