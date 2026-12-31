/**
 * A list that holds a text box must let the first tap reach the button under it. Without this, tapping
 * Save while the keyboard is up only closes the keyboard, and the person has to tap twice.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../../src');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
});

/** The opening tag that starts at `from`, up to its closing bracket outside any braces. */
function openingTag(source: string, from: number): string {
  let depth = 0;
  for (let i = from; i < source.length; i += 1) {
    const char = source[i];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === '>' && depth === 0) return source.slice(from, i);
  }
  return source.slice(from);
}

it('every scrolling list next to a text box keeps taps while the keyboard is up', () => {
  const missing: string[] = [];
  for (const file of walk(root)) {
    const source = fs.readFileSync(file, 'utf8');
    if (!/<(TextInput|DraftTextInput|FormInput|Field)\b/.test(source)) continue;
    // The lookbehind leaves out type arguments such as useRef<ScrollView>.
    for (const match of source.matchAll(/(?<![\w])<(ScrollView|FlatList|SectionList|KeyboardAwareScrollView)\b/g)) {
      const tag = openingTag(source, match.index);
      if (!tag.includes('keyboardShouldPersistTaps') && !tag.includes('horizontal') && !tag.includes('{...')) {
        missing.push(`${path.relative(root, file)}:${source.slice(0, match.index).split('\n').length}`);
      }
    }
  }
  expect(missing).toEqual([]);
});
