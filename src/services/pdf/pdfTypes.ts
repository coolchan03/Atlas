/** Shared PDF block and page-layout types used by the active and legacy writers. */
export type PdfLayout = 'document' | 'slides';
export type PdfBlock =
  | { kind: 'title' | 'h1' | 'h2' | 'h3' | 'para' | 'bullet'; text: string }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'page' };
