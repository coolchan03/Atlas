// Shared by apply-hues.cjs and the no-raw-colours test: which colour literals count, and where they may stay.
const LITERAL = /(\b=)?(['"])(#[0-9A-Fa-f]{3,8}|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*[\d.]+\s*)?\))\2/g;
// Where a raw colour is the definition itself (theme palettes, the named hues, the mark), or colours a person picks and
// saves in a widget they design (those are their data, not the app's look).
const ALLOWED = [/^src\/theme\//, /^src\/design\//, /AtlantisMark\.tsx$/, /^src\/atlasTools\/offGrid\.ts$/, /^src\/widgets\/canvas\//, /^src\/widgets\/customWidget\.ts$/, /^src\/photo\/(drawing|editorScript|editorShapesScript)\.ts$/, /\.test\.tsx?$/];
const allowed = (rel) => ALLOWED.some((re) => re.test(rel));
const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line);
module.exports = { LITERAL, allowed, isComment };
