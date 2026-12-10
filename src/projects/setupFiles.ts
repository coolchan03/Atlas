/**
 * The plain files a new project starts with, by project kind. Pure: it only plans the files (path and text). The caller
 * writes them into the project folder. Names are cleaned so a project name can never reach outside its folder.
 */
import type { ProjectKind } from './projectTypes';

export interface SetupFile { path: string; content: string }

/** A folder name made of letters, digits, dashes and underscores: no slashes, no dots, never empty. */
export function safeProjectFolderName(name: string): string {
  const cleaned = name.trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return cleaned || 'project';
}

export function setupFilesFor(kind: ProjectKind, name: string): SetupFile[] {
  const folder = safeProjectFolderName(name);
  const files: SetupFile[] = [{ path: `${folder}/start-here.txt`, content: `Project: ${name.trim() || 'Untitled'}\nAdd your documents here. Atlas reads this folder first.\n` }];
  if (kind === 'school') files.push({ path: `${folder}/homework-log.txt`, content: 'Date | Subject | What I did | Still unclear\n' });
  if (kind === 'work') files.push({ path: `${folder}/meeting-notes.txt`, content: 'Date | Attendees | Decisions | Action items\n' });
  return files;
}
