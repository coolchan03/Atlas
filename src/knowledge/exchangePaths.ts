/** The folder part of a path inside a learning package; top-level files (no `/`) need no folder made for them. */
export function packageParentDir(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash > 0 ? path.slice(0, slash) : '';
}
