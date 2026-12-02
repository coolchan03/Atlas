/** What a file shared from another app is, by its type: the phone gives a content address without a file name, so one is made up with the right ending. */
export type SharedKind = 'picture' | 'document' | 'text';

export function sharedKind(mime: string): SharedKind {
  const m = mime.toLowerCase();
  if (m.startsWith('image/')) return 'picture';
  return m.startsWith('text/') ? 'text' : 'document';
}

/** A file name with the ending the document reader needs. */
export function sharedName(mime: string): string {
  const m = mime.toLowerCase();
  if (m === 'application/pdf') return 'shared.pdf';
  if (m.includes('wordprocessingml')) return 'shared.docx';
  if (m === 'application/msword') return 'shared.doc';
  if (m.includes('spreadsheetml')) return 'shared.xlsx';
  if (m.includes('presentationml')) return 'shared.pptx';
  if (m === 'text/csv') return 'shared.csv';
  if (m === 'text/html') return 'shared.html';
  if (m === 'text/markdown') return 'shared.md';
  if (m === 'application/json') return 'shared.json';
  if (m === 'application/epub+zip') return 'shared.epub';
  if (m === 'application/rtf' || m === 'text/rtf') return 'shared.rtf';
  if (m.includes('opendocument.text')) return 'shared.odt';
  if (m.includes('opendocument.spreadsheet')) return 'shared.ods';
  if (m.includes('opendocument.presentation')) return 'shared.odp';
  return 'shared.txt';
}
