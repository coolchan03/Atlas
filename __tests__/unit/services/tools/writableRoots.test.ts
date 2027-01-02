/** AG-021: per-project writable roots refuse writes outside the roots and keep existing behaviour when none are set. */
import {
  cleanRoots, hasUnsafePathParts, isInsideWritableRoot, normalizeWritablePath, scopeForProject,
  useWritableRoots, writablePathRefusal, writableRootsFor,
} from '../../../../src/services/tools/writableRoots';
import { dryRunForCall, isUndoableTool } from '../../../../src/services/tools/documentUndo';
import type { ToolCall } from '../../../../src/services/tools/types';

const makeCall = (name: string, args: Record<string, unknown>, projectId?: string): ToolCall => ({
  id: 'c1', name, arguments: args, ...(projectId ? { context: { projectId } } : {}),
});

beforeEach(() => {
  useWritableRoots.setState({ rootsByScope: {} });
});

describe('writable root path checks', () => {
  it('normalises windows, virtual and UNC paths and rejects parent steps', () => {
    expect(normalizeWritablePath('/C:/Projects/Books/')).toBe('C:/Projects/Books');
    expect(normalizeWritablePath('C:\\Projects\\Books\\')).toBe('C:/Projects/Books');
    expect(normalizeWritablePath('\\\\server\\share\\dir')).toBe('//server/share/dir');
    expect(hasUnsafePathParts('C:/Projects/../Windows')).toBe(true);
    expect(isInsideWritableRoot('c:\\projects\\books\\a.xlsx', 'C:/Projects/Books')).toBe(true);
    expect(isInsideWritableRoot('/C:/Projects/Books/sub/a.txt', 'C:/Projects/Books')).toBe(true);
    expect(isInsideWritableRoot('C:/Projects/BooksOld/a.txt', 'C:/Projects/Books')).toBe(false);
    expect(isInsideWritableRoot('C:/Projects/Books/../Other/a.txt', 'C:/Projects/Books')).toBe(false);
    expect(isInsideWritableRoot('\\\\server\\share\\dir\\file.txt', '\\\\server\\share')).toBe(true);
  });

  it('stores roots per project and compares without duplicates', () => {
    const scope = scopeForProject('proj-1');
    useWritableRoots.getState().addRoot(scope, 'C:\\Projects\\Books\\');
    useWritableRoots.getState().addRoot(scope, 'c:/projects/books');
    useWritableRoots.getState().addRoot(scope, 'D:\\Reports');
    expect(writableRootsFor('proj-1')).toEqual(['C:/Projects/Books', 'D:/Reports']);
    expect(writableRootsFor('proj-2')).toEqual([]);
    useWritableRoots.getState().removeRoot(scope, 'd:\\reports');
    expect(writableRootsFor('proj-1')).toEqual(['C:/Projects/Books']);
    expect(cleanRoots([' /a ', '/a', ''])).toEqual(['/a']);
  });

  it('allows writes when no roots are set and enforces roots when they are', () => {
    const inside = makeCall('write_file', { path: 'C:/Projects/Books/notes.md', content: 'x' }, 'proj-1');
    expect(writablePathRefusal(inside)).toBeUndefined();
    useWritableRoots.getState().addRoot(scopeForProject('proj-1'), 'C:/Projects/Books');
    expect(writablePathRefusal(inside)).toBeUndefined();
    expect(writablePathRefusal(makeCall('write_file', { path: 'C:/Windows/System32/a.dll', content: 'x' }, 'proj-1'))).toMatch(/outside this project's writable roots/);
    expect(writablePathRefusal(makeCall('manage_document', { action: 'edit', path: 'C:/Projects/Books/../Other/a.docx' }, 'proj-1'))).toMatch(/writable roots|outside/);
    expect(writablePathRefusal(makeCall('manage_document', { action: 'create', format: 'word', title: 'Report' }, 'proj-1'))).toMatch(/no target path/);
    expect(writablePathRefusal(makeCall('write_file', { path: 'relative.md', content: 'x' }, 'proj-1'))).toMatch(/not a full path/);
    expect(writablePathRefusal(makeCall('manage_document', { action: 'read', path: 'C:/Windows/win.ini' }, 'proj-1'))).toBeUndefined();
    expect(writablePathRefusal(makeCall('write_file', { path: 'C:/Windows/a.dll', content: 'x' }, 'proj-2'))).toBeUndefined();
    expect(writablePathRefusal(makeCall('run_shell', { command: 'dir', folder: 'C:/Windows' }, 'proj-1'))).toMatch(/outside this project's writable roots/);
    expect(writablePathRefusal(makeCall('run_shell', { command: 'dir', folder: 'C:/Projects/Books' }, 'proj-1'))).toBeUndefined();
  });

  it('covers the Windows move, copy and make-folder tools for both sides of a change', () => {
    useWritableRoots.getState().addRoot(scopeForProject('proj-win'), 'C:/Projects/Books');
    const inside = (name: string, args: Record<string, unknown>) => writablePathRefusal(makeCall(name, args, 'proj-win'));
    expect(inside('move_file', { from: 'C:/Projects/Books/a.txt', to: 'C:/Projects/Books/b.txt' })).toBeUndefined();
    expect(inside('move_file', { from: 'C:/Windows/a.txt', to: 'C:/Projects/Books/a.txt' })).toMatch(/outside this project's writable roots/);
    expect(inside('move_file', { from: 'C:/Projects/Books/a.txt', to: 'C:/Windows/a.txt' })).toMatch(/outside this project's writable roots/);
    expect(inside('copy_file', { from: 'C:/Projects/Books/a.txt', to: 'C:/Projects/Books/b.txt' })).toBeUndefined();
    // A copy reads its source too, so a source outside the roots is refused even when the copy goes inside.
    expect(inside('copy_file', { from: 'C:/Windows/a.txt', to: 'C:/Projects/Books/b.txt' })).toMatch(/outside this project's writable roots/);
    expect(inside('copy_file', { from: 'C:/Projects/Books/a.txt', to: 'C:/Users/Sam/Desktop/a.txt' })).toMatch(/outside this project's writable roots/);
    expect(inside('create_folder', { path: 'C:/Projects/Books/Invoices' })).toBeUndefined();
    expect(inside('create_folder', { path: 'C:/Windows/Invoices' })).toMatch(/outside this project's writable roots/);
    expect(inside('create_folder', {})).toMatch(/no target path/);
    expect(inside('pdf_form_fill', { path: 'C:/Projects/Books/form.pdf', output: 'C:/Projects/Books/filled.pdf' })).toBeUndefined();
    expect(inside('pdf_form_fill', { path: 'C:/Projects/Books/form.pdf', output: 'C:/Windows/filled.pdf' })).toMatch(/outside this project's writable roots/);
  });
});

describe('dry-run preview and undo helpers', () => {
  it('shows added and removed lines for text file saves with an injected reader', async () => {
    const preview = await dryRunForCall(
      makeCall('write_file', { path: 'C:/Books/notes.md', content: 'line one\nline two changed' }),
      { read: async () => 'line one\nline two' },
    );
    expect(preview).toMatch(/Change preview for C:\/Books\/notes\.md/);
    expect(preview).toMatch(/- line two/);
    expect(preview).toMatch(/\+ line two changed/);
  });

  it('previews a new file, append, unchanged text and office edits', async () => {
    const created = await dryRunForCall(makeCall('write_file', { path: 'new.md', content: 'hello' }), { read: async () => null });
    expect(created).toMatch(/current file not found/);
    expect(created).toMatch(/\+ hello/);
    const appended = await dryRunForCall(makeCall('manage_document', { action: 'save', path: 'notes.txt', content: ' more', append: true }), { read: async () => 'start' });
    expect(appended).toMatch(/\+ start more/);
    const unchanged = await dryRunForCall(makeCall('write_file', { path: 'same.txt', content: 'same' }), { read: async () => 'same' });
    expect(unchanged).toMatch(/no change/);
    const office = await dryRunForCall(makeCall('edit_document', { path: 'a.docx', edits: [{ old: 'a', new: 'b' }] }));
    expect(office).toMatch(/Change preview for a\.docx: 1 edit/);
    const sheet = await dryRunForCall(makeCall('edit_spreadsheet', { path: 'budget.xlsx', cells: [{ cell: 'B3', value: '=SUM(B1:B2)' }], rows: [{ row: 5, values: ['Rent', 1200] }] }));
    expect(sheet).toMatch(/Change preview for budget\.xlsx: 2 changes/);
    expect(sheet).toMatch(/- cell B3: =SUM\(B1:B2\)/);
    expect(sheet).toMatch(/- row 5: Rent, 1200/);
    const form = await dryRunForCall(makeCall('pdf_form_fill', { path: 'form.pdf', output: 'filled.pdf', fields: { FullName: 'Jane Doe' } }));
    expect(form).toMatch(/Change preview for form\.pdf: 1 field/);
    expect(form).toMatch(/- field FullName: Jane Doe/);
    expect(await dryRunForCall(makeCall('read_file', { path: 'a.txt' }))).toBeUndefined();
    expect(isUndoableTool(makeCall('write_file', {}))).toBe(true);
    expect(isUndoableTool(makeCall('manage_document', { action: 'read' }))).toBe(false);
    expect(isUndoableTool(makeCall('manage_document', { action: 'save' }))).toBe(true);
  });
});
