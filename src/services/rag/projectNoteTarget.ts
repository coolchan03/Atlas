type NamedDocument = { id: number; name: string };
export interface ProjectNoteTarget {
  name: string;
  replacesDocId?: number;
  createOnly?: boolean;
}

/** The stored name of a project note: keep .md or .txt when typed, else add .md. */
export function projectNoteFileName(name: string): string {
  return /\.(md|txt)$/i.test(name) ? name : `${name}.md`;
}

/** Names are case-insensitive and the optional Markdown extension is not a second document. */
export function projectNoteTarget<T extends NamedDocument>(docs: T[], target: ProjectNoteTarget): T | undefined {
  const key = (name: string) => name.trim().replace(/\.md$/i, '').toLowerCase();
  if (target.replacesDocId !== undefined && !docs.some(d => d.id === target.replacesDocId)) {
    throw new Error('The document is no longer in this project. Reopen it before editing.');
  }
  const matches = docs.filter(d => key(d.name) === key(target.name));
  if (matches.length > 1) throw new Error('The document name is ambiguous. Rename or remove duplicate documents first.');
  const existing = matches[0];
  if (existing && (target.createOnly || (target.replacesDocId !== undefined && target.replacesDocId !== existing.id))) {
    throw new Error('A document with this name already exists. Choose a different name.');
  }
  return existing;
}
