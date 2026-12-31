/**
 * Pages that run Ruby, R, Lua and SQL on the device, each with its engine (compiled to WebAssembly) from the same CDN the
 * Python engine uses. Like the Python page, they post printed output back to the app and load nothing else. Pure: this only
 * builds the page text.
 */
import { ENGINE_CDN, ENGINE_PAGE_POLICY_TAG } from './isolation';

export type EngineLanguage = 'ruby' | 'r' | 'lua' | 'sql';

const npm = (path: string): string => `${ENGINE_CDN}/npm/${path}`;

/** JSON for a script block: "<" is escaped so program text cannot close the script tag. */
const scriptJson = (v: string): string => JSON.stringify(v).replace(/</g, '\\u003c');

/** The part of each page that runs one program, with CODE, INPUT, out() and utf8b64() in scope. */
const RUNNERS: Record<EngineLanguage, string> = {
  ruby: `
    const { DefaultRubyVM } = await import('${npm('@ruby/wasm-wasi@2.7.1/dist/browser/+esm')}');
    const wasm = await WebAssembly.compileStreaming(fetch('${npm('@ruby/3.4-wasm-wasi@2.7.1/dist/ruby+stdlib.wasm')}'));
    const { vm } = await DefaultRubyVM(wasm, { consolePrint: true });
    // The text travels as base64 so nothing in it can be read as Ruby.
    const literal = (text) => '"' + utf8b64(text) + '".unpack1("m0").force_encoding("UTF-8")';
    vm.eval('require "stringio"; $stdin = StringIO.new(' + literal(INPUT) + '); def gets(*a) = $stdin.gets(*a)');
    vm.eval(CODE);
    vm.eval('$stdout.flush; $stderr.flush');`,
  r: `
    const { WebR, ChannelType } = await import('${npm('webr@0.5.4/dist/webr.mjs')}');
    const webR = new WebR({ baseUrl: '${npm('webr@0.5.4/dist/')}', channelType: ChannelType.PostMessage, interactive: false });
    await webR.init();
    await webR.objs.globalEnv.bind('input', INPUT);
    const shelter = await new webR.Shelter();
    const captured = await shelter.captureR(CODE, { withAutoprint: true, captureStreams: true, captureConditions: false, captureGraphics: false });
    for (const line of captured.output) if (typeof line.data === 'string') out(line.data);`,
  lua: `
    const { LuaFactory } = await import('${npm('wasmoon@1.16.0/+esm')}');
    const lua = await new LuaFactory('${npm('wasmoon@1.16.0/dist/glue.wasm')}').createEngine();
    lua.global.set('print', (...parts) => out(parts.map(String).join('\\t')));
    lua.global.set('input', INPUT);
    await lua.doString(CODE);`,
  sql: `
    await new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = '${npm('sql.js@1.13.0/dist/sql-wasm.js')}'; tag.onload = resolve;
      tag.onerror = () => reject(new Error('The SQL engine did not download. Check the internet connection, then run it again.'));
      document.head.appendChild(tag);
    });
    const SQL = await initSqlJs({ locateFile: (f) => '${npm('sql.js@1.13.0/dist/')}' + f });
    const db = new SQL.Database();
    // Input with a header line and rows becomes a table called data. Quoted cells may hold commas, quotes and line breaks.
    const readCsv = (text) => {
      const found = []; let row = [], cell = '', quoted = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
          if (c !== '"') cell += c;
          else if (text[i + 1] === '"') { cell += '"'; i++; }
          else quoted = false;
        } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
        else if (c === ',') { row.push(cell.trim()); cell = ''; }
        else if (c === '\\n') { row.push(cell.trim()); found.push(row); row = []; cell = ''; }
        else if (c !== '\\r') cell += c;
      }
      row.push(cell.trim()); found.push(row);
      return found;
    };
    const rows = INPUT.trim() ? readCsv(INPUT.trim()) : [];
    if (rows.length > 1) {
      const quote = (name) => '"' + name.replace(/"/g, '""') + '"';
      db.run('CREATE TABLE data (' + rows[0].map((name) => quote(name) + ' NUMERIC').join(', ') + ')');
      for (const row of rows.slice(1)) db.run('INSERT INTO data VALUES (' + rows[0].map(() => '?').join(', ') + ')', rows[0].map((_, i) => (row[i] === undefined || row[i] === '' ? null : row[i])));
    }
    for (const table of db.exec(CODE)) {
      out(table.columns.join(' | '));
      for (const row of table.values) out(row.join(' | '));
    }`,
};

export function enginePage(language: EngineLanguage, request: { id: string; code: string; input: string }): string {
  return `<!doctype html><html><head><meta charset="utf-8">${ENGINE_PAGE_POLICY_TAG}</head><body>
<script type="module">
const REQ = ${scriptJson(request.id)};
const CODE = ${scriptJson(request.code)};
const INPUT = ${scriptJson(request.input)};
const post = (o) => { o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
const out = (text) => post({ atlas: 'python', kind: 'out', text: String(text) });
const utf8b64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
// The page is loaded from its own text, so it has no web address. Engines that build links from it get the CDN's instead.
const RealURL = URL;
window.URL = class extends RealURL {
  constructor(link, base) {
    const unusable = base !== undefined && /^(null$|about:|data:)/.test(String(base));
    super(link, unusable ? '${ENGINE_CDN}/' : base);
  }
};
// The engines print through the console.
console.log = (...parts) => {
  const text = parts.join(' ').replace(/\\n$/, '');
  // The R engine announces how it talks to its worker; that is not the program's output.
  if (!text.startsWith('WebR is using')) out(text);
};
console.warn = console.log;
console.error = console.log;
(async () => {
  try {${RUNNERS[language]}
    post({ atlas: 'python', kind: 'done', ok: true });
  } catch (e) {
    post({ atlas: 'python', kind: 'done', ok: false, error: String(e && e.message ? e.message : e).slice(0, 8000) });
  }
})();
</script></body></html>`;
}
