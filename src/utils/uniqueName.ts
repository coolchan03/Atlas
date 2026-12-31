/** "Name", or "Name 2", "Name 3" when it is taken, so two things made the same way can always be told apart. */
export function uniqueName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  if (!used.has(name.trim().toLowerCase())) return name;
  let n = 2;
  while (used.has(`${name} ${n}`.trim().toLowerCase())) n += 1;
  return `${name} ${n}`;
}
