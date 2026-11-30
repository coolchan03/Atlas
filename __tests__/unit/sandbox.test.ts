/**
 * The sandbox that runs model-written code. Two jobs: compute correctly, and never let the code out or hang the app. The second is tested
 * with real attacks: reaching the global object, the prototype chain, Function and eval, endless loops, runaway recursion and memory,
 * and changing the shared built-ins. Nothing is mocked: this is the interpreter itself.
 */
import { runCode, toPlain } from '../../src/sandbox/run';

const value = (code: string, input?: unknown) => { const r = runCode(code, { input }); if (!r.ok) throw new Error(`${r.kind}: ${r.error}`); return r.value; };
const failure = (code: string, input?: unknown) => { const r = runCode(code, { input }); if (r.ok) throw new Error(`expected a failure, got ${JSON.stringify(r.value)}`); return r; };

describe('it computes correctly', () => {
  it('does arithmetic, text, lists and objects', () => {
    expect(value('1 + 2 * 3 ** 2')).toBe(19);
    expect(value('`a${1 + 1}b`')).toBe('a2b');
    expect(value('[3, 1, 2].sort((a, b) => a - b)')).toEqual([1, 2, 3]);
    expect(value('({ a: 1, b: [1, 2], ...{ c: 3 } })')).toEqual({ a: 1, b: [1, 2], c: 3 });
    expect(value('"Hello".toUpperCase().split("").reverse().join("")')).toBe('OLLEH');
    expect(value('Math.round(Math.PI * 100) / 100')).toBe(3.14);
  });

  it('has variables, functions, closures, recursion and the usual control flow', () => {
    expect(value('const f = n => n <= 1 ? 1 : n * f(n - 1); f(10)')).toBe(3628800);
    expect(value('function make() { let n = 0; return () => ++n; } const c = make(); c(); c(); c()')).toBe(3);
    expect(value('let s = 0; for (let i = 1; i <= 100; i++) { if (i % 2) continue; s += i; } s')).toBe(2550);
    expect(value('let i = 0; while (true) { if (++i > 5) break; } i')).toBe(6);
    expect(value('let t = 0; for (const x of [1, 2, 3]) t += x; for (const k in { a: 1, b: 2 }) t += k.length; t')).toBe(8);
    expect(value('switch (3) { case 1: "one"; break; case 3: "three"; default: "fall"; }')).toBe(undefined); // completion of a switch is not a value
    expect(value('function g(x) { switch (x) { case 1: return "one"; case 2: return "two"; default: return "many"; } } [g(1), g(2), g(9)]')).toEqual(['one', 'two', 'many']);
    expect(value('return 5; 6')).toBe(5);
  });

  it('keeps each round of a loop its own, so closures remember their round', () => {
    expect(value('const fs = []; for (let i = 0; i < 3; i++) fs.push(() => i); fs.map(f => f())')).toEqual([0, 1, 2]);
  });

  it('destructures, spreads, uses defaults, optional chaining and nullish values', () => {
    expect(value('const { a, b: [c, d = 9], ...rest } = { a: 1, b: [2], x: 3, y: 4 }; [a, c, d, rest]')).toEqual([1, 2, 9, { x: 3, y: 4 }]);
    expect(value('const [p, , q, ...r] = [1, 2, 3, 4, 5]; [p, q, r]')).toEqual([1, 3, [4, 5]]);
    expect(value('const f = (x, y = 10, ...z) => [x, y, z]; f(1, undefined, 3, 4)')).toEqual([1, 10, [3, 4]]);
    expect(value('const o = null; [o?.a, o?.a.b, o?.f(), ({ a: { b: 5 } }).a?.b, null ?? "d", 0 ?? "d", 0 || "d"]')).toEqual([undefined, undefined, undefined, 5, 'd', 0, 'd']);
    expect(value('let a = null; a ??= 5; let b = 1; b ||= 9; let c = 1; c &&= 7; [a, b, c]')).toEqual([5, 1, 7]);
  });

  it('has Map, Set, Date, JSON, regular expressions and the usual number and text helpers', () => {
    expect(value('const m = new Map([["a", 1]]); m.set("b", 2); [m.get("a"), m.size, [...m.keys()]]')).toEqual([1, 2, ['a', 'b']]);
    expect(value('[...new Set([1, 1, 2])]')).toEqual([1, 2]);
    expect(value('new Date("2024-03-15T00:00:00Z").getUTCDay()')).toBe(5);
    expect(value('JSON.parse(JSON.stringify({ a: [1, { b: 2 }] })).a[1].b')).toBe(2);
    expect(value('"2024-03-15".match(/(\\d+)-(\\d+)-(\\d+)/).slice(1).map(Number)')).toEqual([2024, 3, 15]);
    expect(value('"a1b22c333".replace(/\\d+/g, n => `<${n.length}>`)')).toBe('a<1>b<2>c<3>');
    expect(value('[Number("12.5"), parseInt("42px"), (1234.5678).toFixed(2), Number.isInteger(3), isNaN("x")]')).toEqual([12.5, 42, '1234.57', true, true]);
    expect(value('Object.entries({ a: 1, b: 2 }).map(([k, v]) => k + v).join()')).toBe('a1,b2');
  });

  it('reads its input as a copy and returns plain data', () => {
    const input = { rows: [{ n: 2 }, { n: 5 }] };
    expect(value('input.rows.reduce((s, r) => s + r.n, 0)', input)).toBe(7);
    expect(value('input.rows[0].n = 99; input.rows[0].n', input)).toBe(99);
    expect(input.rows[0].n).toBe(2); // the caller's data was not touched
    expect(value('[new Date(0), new Map([["k", 1]]), new Set([1]), NaN, Infinity, () => 1, undefined]')).toEqual(['1970-01-01T00:00:00.000Z', { k: 1 }, [1], 'NaN', 'Infinity', '[function]', undefined]);
  });

  it('collects console output, and keeps it short', () => {
    const r = runCode('console.log("a", 1, { x: 2 }); console.warn("b")');
    expect(r.ok && r.logs).toEqual(['a 1 {"x":2}', 'b']);
    const loud = runCode('for (let i = 0; i < 10000; i++) console.log("x".repeat(100))', { limits: { maxOutput: 500 } });
    expect(loud.ok && loud.logs.join('').length).toBeLessThanOrEqual(500);
  });

  it('lets the code catch its own errors and mistakes, and say what went wrong', () => {
    expect(value('let r; try { throw new Error("boom"); } catch (e) { r = e.message } r')).toBe('boom');
    expect(value('let r; try { missing + 1; } catch (e) { r = "caught" } finally { r += "!" } r')).toBe('caught!');
    expect(value('let r; try { null.x; } catch ({ message }) { r = message } r')).toMatch(/Cannot read properties of null/);
    expect(value('function f() { try { return 1; } finally { console.log("cleanup"); } } f()')).toBe(1);
    expect(failure('throw "plain"').error).toBe('Uncaught: plain');
    expect(failure('nope()')).toMatchObject({ kind: 'runtime', error: 'nope is not defined' });
    expect(failure('const x = 1; x = 2')).toMatchObject({ kind: 'runtime' });
    expect(failure('let a = ;')).toMatchObject({ kind: 'syntax' });
  });
});

describe('it cannot get out', () => {
  const blocked = (code: string) => { const r = failure(code); expect(['blocked', 'runtime']).toContain(r.kind); return r; };

  it('has no way to the global object, require, process, eval, Function or import', () => {
    for (const code of ['globalThis', 'window', 'self', 'global', 'process', 'require("fs")', 'eval("1")', 'Function("return 1")()', 'new Function("return 1")', 'setTimeout(() => 1, 1)', 'fetch("http://x")', 'import("x")', 'XMLHttpRequest', 'Reflect', 'Proxy', 'Symbol']) {
      expect(failure(code).ok).toBe(false);
    }
  });

  it('refuses the doors out through the prototype chain and constructors', () => {
    for (const code of ['[].constructor.constructor("return process")()', '({}).constructor', '(() => 1).constructor("return this")()', '"x".constructor', '({}).__proto__', '[].__proto__.x = 1', 'Object.prototype', 'Array.prototype.push', 'Math.constructor', 'JSON["constructor"]', 'const k = "constr" + "uctor"; ({})[k]', '({ ["__proto__"]: { x: 1 } })', '({ constructor: 1 })', 'Object.getPrototypeOf({})', 'Object.defineProperty({}, "x", {})', '[].map.call.constructor']) {
      const r = failure(code);
      expect(['blocked', 'runtime']).toContain(r.kind);
    }
    expect(blocked('({}).__proto__').error).toMatch(/not allowed|not defined/);
  });

  it('cannot change what later runs see: the built-ins are frozen', () => {
    expect(failure('Math.floor = () => 0').error).toMatch(/read-only/);
    expect(failure('JSON.parse = () => 0').kind).toBe('runtime');
    expect(failure('Object.assign(Math, { max: 1 })').kind).toBe('blocked');
    expect(failure('Date.now = () => 0').kind).toBe('runtime');
    expect(value('Math.max(1, 2)')).toBe(2); // a later run is unaffected
    expect(value('typeof Date.now()')).toBe('number');
  });

  it('does not let one run leave anything for the next', () => {
    expect(value('var leaked = 41; leaked + 1')).toBe(42);
    expect(failure('leaked').error).toBe('leaked is not defined');
  });

  it('refuses syntax it does not support, with a message that says what to do', () => {
    expect(failure('class A {}').error).toMatch(/Classes are not supported/);
    expect(failure('async function f() {}; f()').kind).toBe('blocked');
    expect(failure('function* g() { yield 1 }; g()').kind).toBe('blocked');
    expect(failure('({ get a() { return 1 } })').error).toMatch(/Getters and setters/);
    expect(failure('1n').error).toMatch(/BigInt/);
    expect(failure('({}) instanceof Object').error).toMatch(/instanceof is not supported/);
  });

  it('cannot catch the limits that stop it', () => {
    expect(failure('let r; try { while (true) {} } catch (e) { r = "escaped" } r').kind).toBe('limit');
    expect(failure('let r; try { Math.constructor } catch (e) { r = "escaped" } r').kind).toBe('blocked');
  });
});

describe('it cannot hang the app or use up its memory', () => {
  it('stops an endless loop, quickly, and says so', () => {
    const t0 = Date.now();
    const r = failure('while (true) {}');
    expect(r.kind).toBe('limit');
    expect(r.error).toMatch(/steps|seconds/);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(failure('for (;;) { let x = 1; }').kind).toBe('limit');
    expect(failure('let n = 0; do { n++; } while (true)').kind).toBe('limit');
  });

  it('stops on the clock when steps are cheap but time is not', () => {
    const r = runCode('let i = 0; while (true) { i++; }', { limits: { maxSteps: 1e12, maxMs: 50 } });
    expect(r).toMatchObject({ ok: false, kind: 'limit' });
  });

  it('stops runaway recursion', () => {
    expect(failure('function f() { return f(); } f()').error).toMatch(/levels deep/);
    expect(failure('const f = n => f(n + 1); f(0)').kind).toBe('limit');
  });

  it('stops memory from growing without bound', () => {
    expect(failure('"x".repeat(1e9)').kind).toBe('limit');
    expect(failure('let s = "ab"; for (let i = 0; i < 40; i++) s += s; s').kind).toBe('limit');
    expect(failure('let a = [1]; for (let i = 0; i < 40; i++) a = [...a, ...a]; a.length').kind).toBe('limit');
    expect(failure('new Array(1e9)').kind).toBe('limit');
    expect(failure('Array(1e9)').kind).toBe('limit');
    expect(failure('Array.from({ length: 1e9 })').kind).toBe('limit');
    expect(failure('const a = []; a[1e9] = 1').kind).toBe('limit');
    expect(failure('const a = []; a.length = 1e9').kind).toBe('limit');
    expect(failure('"x".padEnd(1e9, "y")').kind).toBe('limit');
    expect(failure('let a = []; for (let i = 0; i < 1e7; i++) a.push(i)').kind).toBe('limit');
  });

  it('refuses regular expressions that can take for ever, and never runs one on a huge text', () => {
    expect(failure('/(a+)+$/.test("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!")').kind).toBe('blocked');
    expect(failure('new RegExp("(x*)*y")').kind).toBe('blocked');
    expect(failure('new RegExp("a".repeat(400))').kind).toBe('limit');
    expect(failure('"a".repeat(200000).match(/a+/)').kind).toBe('limit');
    expect(value('/^[a-z]+@[a-z]+\\.com$/.test("me@site.com")')).toBe(true);
  });

  it('can be cancelled between checks', () => {
    let calls = 0;
    const r = runCode('while (true) {}', { cancelled: () => ++calls > 2, limits: { maxSteps: 1e12, maxMs: 60_000 } });
    expect(r).toMatchObject({ ok: false, kind: 'cancelled' });
  });

  it('refuses huge code and huge input, and a result too large to return', () => {
    expect(failure('1;'.repeat(30_000)).kind).toBe('limit');
    expect(runCode('1', { input: 'x'.repeat(2_000_000) })).toMatchObject({ ok: false, kind: 'limit' });
    expect(runCode('Array.from({ length: 500000 }, (_, i) => ({ i }))', { limits: { maxArray: 100_000 } })).toMatchObject({ ok: false, kind: 'limit' });
  });

  it('never exposes the real global object through `this`, and hides stack traces', () => {
    expect(value('function f() { return typeof this; } const g = f; [f(), g(), [1].map(function () { return typeof this; })[0]]')).toEqual(['undefined', 'undefined', 'undefined']);
    expect(failure('try { null.x } catch (e) { e.stack }').error).toMatch(/not allowed/);
  });

  it('survives absurdly nested or long code without crashing', () => {
    for (const code of [`1${'+1'.repeat(15000)}`, `${'('.repeat(5000)}1${')'.repeat(5000)}`, `${'['.repeat(4000)}${']'.repeat(4000)}`, 'x'.repeat(40000)]) {
      const r = runCode(code);
      expect(r.ok === true || ['syntax', 'limit', 'runtime'].includes((r as { kind: string }).kind)).toBe(true);
    }
  });

  it('never throws, whatever it is given', () => {
    for (const code of ['', ' ', ';;;', '}', '"unterminated', '/*', 'await 1', 'return', '1 +', '({', 'a.b.c.d', 'null()', 'undefined.x', '[].x.y', '(void 0)()', '`${}`']) {
      expect(() => runCode(code)).not.toThrow();
    }
  });
});

describe('plain data out', () => {
  it('handles cycles, deep nesting and odd values', () => {
    const cyc: any = { a: 1 }; cyc.self = cyc;
    expect(toPlain(cyc)).toEqual({ a: 1, self: '[circular]' });
    expect(toPlain(new Date(NaN))).toBeNull();
    expect(toPlain({ n: -Infinity })).toEqual({ n: '-Infinity' });
    let deep: any = 1; for (let i = 0; i < 30; i++) deep = [deep];
    expect(JSON.stringify(toPlain(deep))).toContain('[too deep]');
  });
});

describe('review fixes', () => {
  it('refuses nested-repeat patterns however they reach the engine', () => {
    for (const code of ['return /(a+)+$/.test("aaaa")', 'return "aaaa".match("(a+)+$")', 'return new RegExp("((a+))+").test("a")', 'return /(a|aa)+$/.test("a")', 'return /(\\d+\\s*)*$/.test("1")']) expect((runCode(code) as { kind?: string }).kind).toBe('blocked');
    expect(runCode('return /(abc)+/.test("abcabc")').ok).toBe(true);
    expect(runCode('return "a1b22".match(/\\d+/g)').ok).toBe(true);
  });
  it('returns the same object twice, but marks a real cycle', () => {
    expect((runCode('const r = {a: 1}; return [r, r];') as { value?: unknown }).value).toEqual([{ a: 1 }, { a: 1 }]);
    expect((runCode('const r = {}; r.me = r; return r;') as { value?: unknown }).value).toEqual({ me: '[circular]' });
  });
  it('allows a field called stack, but hides an error stack', () => {
    expect((runCode('return {stack: [1]}.stack;') as { value?: unknown }).value).toEqual([1]);
    expect(runCode('try { null.x } catch (e) { return e.stack }').ok).toBe(false);
  });
});

describe('second review fixes', () => {
  it('builds Map, Set, Date, Error and RegExp with new', () => {
    expect((runCode('const m = new Map(); m.set("a", 1); const s = new Set([1, 1, 2]); return [m.get("a"), s.size, new Date(0).getTime(), new RegExp("a+").test("caat"), new TypeError("x").name];') as { value?: unknown }).value).toEqual([1, 2, 0, true, 'TypeError']);
    expect(runCode('throw new Error("bad");')).toMatchObject({ ok: false });
  });
  it('refuses growth beyond the limits before it is built', () => {
    for (const code of [
      'const a = Array(900000).fill(0); const b = []; for (let i = 0; i < 5; i++) b.push(...a); return b.length;',
      'return "a".repeat(100000).replace(/a/g, "b".repeat(100000));',
      'return Array(900000).fill("x").join("y".repeat(50));',
      'const a = Array(900000).fill(0); return a.concat(a).length;',
    ]) expect((runCode(code) as { kind?: string }).kind).toBe('limit');
    expect((runCode('const a = [1, 2]; a.push(3); return a.join("-") + "abc".replace("b", "xx");') as { value?: unknown }).value).toBe('1-2-3axxc');
  });
});

describe('third review fixes', () => {
  it('does not refuse an ordinary replace or join on a large text', () => {
    expect((runCode('const t = "a".repeat(200000); return t.replace("a", "x".repeat(30)).length;') as { value?: unknown }).value).toBe(200029);
    expect((runCode('return Array(50000).fill("ab").join(",").length;') as { value?: unknown }).value).toBe(149999);
  });
  it('still refuses a replace that would build a huge text', () => {
    expect((runCode('return "a".repeat(100000).replaceAll("a", "b".repeat(100000));') as { kind?: string }).kind).toBe('limit');
  });
});

describe('fourth review fixes', () => {
  it('refuses a replacement that pastes the surrounding text many times', () => {
    expect((runCode('return "a".repeat(100000).replace(/a/g, "$\'").length;') as { kind?: string }).kind).toBe('limit');
    expect((runCode('return "a".repeat(1000).replaceAll("a", "$&$&").length;') as { value?: unknown }).value).toBe(2000); // small and fine
  });
  it('does not refuse ordinary work that only looks big', () => {
    expect((runCode('return Array.from({ length: 150000 }, (_v, i) => i % 10).join("").length;') as { value?: unknown }).value).toBe(150000);
    expect((runCode('const t = ("x ".repeat(45000)) + "foo"; return t.replace(/\\bfoo\\b/g, "y".repeat(60)).length;') as { value?: unknown }).value).toBe(90000 + 60);
  });
});
