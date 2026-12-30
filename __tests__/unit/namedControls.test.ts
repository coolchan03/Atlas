/**
 * Every switch has a name a screen reader can say, every text box has a name or a hint, and no button shows only an
 * icon without one. Reads the screens' source, so a new unnamed control fails here.
 */
import ts from 'typescript';
import fs from 'fs';
import path from 'path';

const root = path.join(__dirname, '../../src');
const screens = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? screens(path.join(dir, e.name)) : e.name.endsWith('.tsx') ? [path.join(dir, e.name)] : []));

function unnamed(file: string): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const report = (node: ts.Node, what: string) => found.push(`${what} ${path.relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
  const attributes = (node: ts.JsxOpeningLikeElement) => node.attributes.properties.map((a) => (ts.isJsxAttribute(a) ? a.name.getText() : '...'));
  const visit = (node: ts.Node) => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = node.tagName.getText();
      const names = attributes(node);
      const named = names.includes('accessibilityLabel') || names.includes('...');
      if (tag === 'Switch' && !named) report(node, 'switch');
      if (tag === 'TextInput' && !named && !names.includes('placeholder')) report(node, 'text box');
    }
    if (ts.isJsxElement(node) && ['TouchableOpacity', 'Pressable'].includes(node.openingElement.tagName.getText())) {
      const names = attributes(node.openingElement);
      const body = node.children.map((c) => c.getText()).join('');
      const says = /<(Text|Animated\.Text)\b|<[A-Z]\w*(Label|Text|Title|Row|Chip|Card|Content|Body)\b|\{children\}|\{\s*\w+\(/.test(body);
      if (/<(Icon|MaterialIcon|MIcon|Feather)\b/.test(body) && !says && !names.includes('accessibilityLabel') && !names.includes('...')) report(node, 'icon button');
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

it('gives every switch, text box and icon button a name', () => {
  expect(screens(root).flatMap(unnamed)).toEqual([]);
});
