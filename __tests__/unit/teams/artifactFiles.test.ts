import {
  artifactChecksum, diffSummary, exportArtifactsWithHandles, previewTeamArtifactDiff, readTeamArtifact,
  rollbackTeamArtifacts, safeArtifactPath, type ArtifactWorkspaceFs,
} from '../../../src/teams/artifactFiles';

/** In-memory file system: files map path -> text, and folders are implied. */
function memoryFs(): ArtifactWorkspaceFs & { files: Map<string, string> } {
  const files = new Map<string, string>();
  const norm = (p: string) => p.replace(/\/+/g, '/').replace(/\/$/, '');
  return {
    files,
    DocumentDirectoryPath: '/docs',
    mkdir: async () => undefined,
    exists: async (p) => files.has(norm(p)),
    readFile: async (p) => {
      const v = files.get(norm(p));
      if (v === undefined) throw new Error(`missing ${p}`);
      return v;
    },
    writeFile: async (p, text) => { files.set(norm(p), text); },
    moveFile: async (from, to) => {
      const v = files.get(norm(from));
      if (v === undefined) throw new Error(`missing ${from}`);
      files.set(norm(to), v);
      files.delete(norm(from));
    },
    unlink: async (p) => { files.delete(norm(p)); },
  };
}

describe('N05 team artifact files', () => {
  it('rejects artifact paths outside the scoped workspace', () => {
    expect(safeArtifactPath('./src/a.ts')).toBe('src/a.ts');
    expect(safeArtifactPath('src\\b.ts')).toBe('src/b.ts');
    expect(() => safeArtifactPath('../outside.txt')).toThrow('inside the team workspace');
    expect(() => safeArtifactPath('/etc/passwd')).toThrow('inside the team workspace');
    expect(() => safeArtifactPath('C:/Windows/system.ini')).toThrow('inside the team workspace');
    expect(artifactChecksum('abc')).toBe(artifactChecksum('abc'));
    expect(artifactChecksum('abc')).not.toBe(artifactChecksum('abd'));
  });

  it('exports artifacts atomically to real files, opens them, previews the diff and rolls back', async () => {
    const fs = memoryFs();
    const first = await exportArtifactsWithHandles({
      teamId: 'team-1', revision: 1, fs,
      artifacts: [
        { path: 'notes/plan.md', content: 'line one\nline two' },
        { path: 'keep.md', content: 'old content' },
      ],
    });
    expect(first.exportRecord.handles).toHaveLength(2);
    expect(first.artifacts[0].fileHandle?.absolutePath).toBe('/docs/team-workspaces/team-1/notes/plan.md');
    expect(await readTeamArtifact(first.artifacts[0].fileHandle!, fs)).toBe('line one\nline two');
    expect(await readTeamArtifact(first.artifacts[1].fileHandle!, fs)).toBe('old content');

    const diff = await previewTeamArtifactDiff(first.artifacts, first.exportRecord, fs);
    expect(diff.every((d) => d.status === 'unchanged')).toBe(true);

    // Second revision replaces one file and adds another; old content is backed up.
    const second = await exportArtifactsWithHandles({
      teamId: 'team-1', revision: 2, fs,
      artifacts: [
        { path: 'notes/plan.md', content: 'line one\nline three' },
        { path: 'new.md', content: 'fresh' },
      ],
    });
    expect(second.exportRecord.handles.find((h) => h.relativePath === 'notes/plan.md')?.replaced).toBe(true);
    expect(second.exportRecord.handles.find((h) => h.relativePath === 'new.md')?.replaced).toBe(false);
    expect(await readTeamArtifact(second.artifacts[0].fileHandle!, fs)).toBe('line one\nline three');

    // Change the artifact text in memory and compare with the file on disk: the preview reports the change.
    const changed = second.artifacts.map((a) => a.path === 'new.md' ? { ...a, content: 'fresh\nmore' } : a);
    const preview = await previewTeamArtifactDiff(changed, second.exportRecord, fs);
    expect(preview.find((p) => p.path === 'new.md')).toMatchObject({ status: 'changed', linesAdded: 1, linesRemoved: 0 });
    expect(diffSummary('a\nb', 'a\nc')).toMatchObject({ status: 'changed', linesAdded: 1, linesRemoved: 1 });

    const undone = await rollbackTeamArtifacts(second.exportRecord, fs);
    expect(undone).toEqual({ restored: 1, removed: 1 });
    // plan.md is restored to revision 1, and the file that revision 2 created is gone.
    expect(fs.files.get('/docs/team-workspaces/team-1/notes/plan.md')).toBe('line one\nline two');
    expect(fs.files.has('/docs/team-workspaces/team-1/new.md')).toBe(false);
    expect(second.exportRecord.rolledBackAt).toBeTruthy();
  });

  it('rolls back files already written when a later artifact fails to stage', async () => {
    const fs = memoryFs();
    fs.files.set('/docs/team-workspaces/team-1/existing.md', 'before');
    let writes = 0;
    const flaky: ArtifactWorkspaceFs = {
      ...fs,
      writeFile: async (path, text, encoding) => {
        writes += 1;
        if (path.includes('bad.md')) throw new Error('disk full');
        await fs.writeFile(path, text, encoding);
      },
    };
    await expect(exportArtifactsWithHandles({
      teamId: 'team-1', revision: 3, fs: flaky,
      artifacts: [{ path: 'existing.md', content: 'after' }, { path: 'bad.md', content: 'boom' }],
    })).rejects.toThrow('disk full');
    expect(writes).toBeGreaterThan(0);
    expect(fs.files.get('/docs/team-workspaces/team-1/existing.md')).toBe('before');
    expect(fs.files.has('/docs/team-workspaces/team-1/bad.md')).toBe(false);
  });
});
