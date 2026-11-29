/** Plain-language lines for what the PC organizer returns (so the screen only shows them). */
interface ScanResult { root: string; files: number; totalSize: string; truncated: boolean; byKind: Array<{ kind: string; count: number; size: string }>; largest: Array<{ path: string; size: string }>; oldest: Array<{ path: string; modified: string }>; biggestFolders: Array<{ folder: string; size: string }> }

export function scanLines(r: ScanResult): string[] {
  const out = [`${r.files} files, ${r.totalSize}${r.truncated ? ' (the first part of a very large folder)' : ''}.`];
  if (r.byKind.length) out.push(`By kind: ${r.byKind.map((k) => `${k.kind} ${k.count} (${k.size})`).join(', ')}.`);
  if (r.biggestFolders.length) out.push(`Most space: ${r.biggestFolders.slice(0, 5).map((f) => `${f.folder} ${f.size}`).join(', ')}.`);
  if (r.largest.length) out.push('Biggest files:', ...r.largest.slice(0, 5).map((f) => `  ${f.size}  ${f.path}`));
  if (r.oldest.length) out.push('Oldest files:', ...r.oldest.slice(0, 3).map((f) => `  ${f.modified}  ${f.path}`));
  return out;
}

export const BY_CHOICES: Array<{ id: 'type' | 'date' | 'type-date' | 'duplicates' | 'rename-lowercase' | 'rename-dashes' | 'rename-date-prefix' | 'rename-number'; label: string; hint: string }> = [
  { id: 'type', label: 'By type', hint: 'Images, Documents, Videos, Archives and so on.' },
  { id: 'date', label: 'By month', hint: 'One folder per month the file was last changed, such as 2025-03.' },
  { id: 'type-date', label: 'Type and month', hint: 'Images/2025-03, Documents/2025-04 and so on.' },
  { id: 'duplicates', label: 'Duplicates', hint: 'Copies with exactly the same content go to _Duplicates; the oldest copy stays.' },
  { id: 'rename-dashes', label: 'Rename: spaces to dashes', hint: 'My Holiday Photo.jpg becomes My-Holiday-Photo.jpg. Only the files directly in the folder.' },
  { id: 'rename-lowercase', label: 'Rename: lower case', hint: 'All names in lower case.' },
  { id: 'rename-date-prefix', label: 'Rename: add the date', hint: 'Puts the day the file was last changed in front: 2025-03-04 name.pdf.' },
  { id: 'rename-number', label: 'Rename: number them', hint: '001-name, 002-name... in the order they were last changed.' },
];
