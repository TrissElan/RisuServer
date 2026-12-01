import { afterEach, describe, expect, it } from 'vitest'
import { clientInitOf, createNodePluginSandboxLauncher } from './nodePluginSandbox'
import { closeAll, runPlugin, start, reports } from './nodePluginSandbox.testkit'

// 플러그인 엔진(isolated-vm 의 격리. Node 에 든 V8 을 메모리째 따로 하나 더 띄운 것)이 이 시험 프로세스의 Node 본체(같은 V8)와 같은 결과를 내는지 진짜 자식 프로세스에서 확인한다.
// 원본 iframe 의 엔진은 Chromium 의 V8 이라, Node 본체의 V8 과 같으면 언어 내장·문법·오류 글이 원본과 같은 계열이다(Chromium 판은 Node 의 V8 판과 다를 수 있다. 이 PC 에는 브라우저가 없어 직접 견주지 못했다).
// 기대값은 손으로 적지 않는다: 같은 글을 이 시험 프로세스에서 돌린 값이다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:925-950 (플러그인은 브라우저의 샌드박스 iframe 안에서 돈다)
//
// 같을 수 없는 자리(시험하지 않는다):
//  - 오류의 stack 은 첫 줄(이름: 메시지)만 견준다. 나머지 줄은 파일 이름이 다르다.
//  - 동적 import() 와 정적 import 는 브라우저와 Node 의 모듈 로더가 달라 Node 값이 Chromium 값이 아니다. 격리 안에서는 "Not supported" 로 거부된다(sandboxGlobals.test.ts 가 보지 않는다. nodePluginSandbox.test.ts).
//  - eval·Function 은 원본 iframe 의 CSP 에 'unsafe-eval' 이 없어 Chromium 도 EvalError 를 낸다(factory.ts:466, 930). 시험은 sandboxGlobals.test.ts 에 있다.

afterEach(() => {
    closeAll()
})

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (risuai?: unknown) => Promise<unknown>

// 견주는 줄의 결과를 JSON 으로 만들 수 있는 모양으로 바꾼다
const NORMALIZE = `
const norm = (v) => {
    const seen = new Set();
    const walk = (x) => {
        if (x === undefined) return { $: 'undefined' };
        if (typeof x === 'bigint') return { $: 'bigint', v: String(x) };
        if (typeof x === 'number') return Number.isNaN(x) ? { $: 'NaN' } : x === Infinity ? { $: 'Infinity' } : x === -Infinity ? { $: '-Infinity' } : Object.is(x, -0) ? { $: '-0' } : x;
        if (typeof x === 'symbol') return { $: 'symbol', v: String(x) };
        if (typeof x === 'function') return { $: 'function', v: x.name };
        if (x === null || typeof x !== 'object') return x;
        if (seen.has(x)) return { $: 'circular' };
        seen.add(x);
        try {
            if (x instanceof Map) return { $: 'Map', v: [...x].map(([k, v]) => [walk(k), walk(v)]) };
            if (x instanceof Set) return { $: 'Set', v: [...x].map(walk) };
            if (x instanceof Date) return { $: 'Date', v: Number.isNaN(x.getTime()) ? null : x.toISOString() };
            if (x instanceof RegExp) return { $: 'RegExp', v: String(x) };
            if (x instanceof Error) return { $: 'Error', v: [x.name, x.message] };
            if (ArrayBuffer.isView(x)) return { $: Object.prototype.toString.call(x).slice(8, -1), v: Array.from(x, (e) => walk(e)) };
            if (x instanceof ArrayBuffer) return { $: 'ArrayBuffer', v: Array.from(new Uint8Array(x)) };
            if (Array.isArray(x)) return x.map(walk);
            const out = {};
            for (const k of Object.keys(x)) out[k] = walk(x[k]);
            return out;
        } finally { seen.delete(x); }
    };
    return walk(v);
};
`

type Rows = [name: string, expression: string][]

// 한 줄의 식(함수)을 돌려 값이나 던진 오류의 [이름, 글]을 남기는 프로그램
function rowsProgram(rows: Rows, tail: string): string {
    const list = rows.map(([name, code]) => `[${JSON.stringify(name)}, ${code}]`).join(',\n')
    return `${NORMALIZE}
const rows = [\n${list}\n];
const out = {};
for (const [name, f] of rows) {
    try { out[name] = ['ok', norm(await f())]; }
    catch (e) { out[name] = ['throws', e === null || e === undefined ? String(e) : e.name, e === null || e === undefined ? '' : e.message]; }
}
${tail}`
}

async function compareRows(rows: Rows): Promise<void> {
    const { args } = await runPlugin(rowsProgram(rows, 'await risuai.report(out);'), 60000)
    const expected = JSON.parse(JSON.stringify(await new AsyncFunction(rowsProgram(rows, 'return out;'))())) as Record<string, unknown>
    const actual = args[0] as Record<string, unknown>
    expect(Object.keys(actual)).toEqual(Object.keys(expected))
    for (const [name] of rows) expect({ name, got: actual[name] }).toEqual({ name, got: expected[name] })
}

const ERROR_ROWS: Rows = [
    ['null prop', `() => null.x`],
    ['undefined prop', `() => undefined.x`],
    ['nested prop', `() => ({ a: {} }).a.b.c`],
    ['undefined set', `() => { undefined.x = 1; }`],
    ['null call method', `() => null.foo()`],
    ['not a function obj.method', `() => ({}).method()`],
    ['not a function number', `() => { const five = 5; return five(); }`],
    ['not a function expression', `() => (1 + 2)()`],
    ['undeclared', `() => undeclaredName`],
    ['undeclared strict assign', `() => { 'use strict'; undeclaredAssign = 1; }`],
    ['const assign', `() => { const a = 1; a = 2; }`],
    ['TDZ', `() => { tdz; let tdz = 1; }`],
    ['JSON.parse bad', `() => JSON.parse('{bad')`],
    ['JSON.parse empty', `() => JSON.parse('')`],
    ['JSON.parse undefined', `() => JSON.parse(undefined)`],
    ['JSON.parse trailing', `() => JSON.parse('{"a":1,}')`],
    ['JSON.parse html', `() => JSON.parse('<html>')`],
    ['JSON.stringify circular', `() => { const a = {}; a.a = a; JSON.stringify(a); }`],
    ['JSON.stringify bigint', `() => JSON.stringify(1n)`],
    ['new Array(-1)', `() => new Array(-1)`],
    ['repeat negative', `() => 'x'.repeat(-1)`],
    ['spread non-iterable', `() => [...5]`],
    ['destructure null', `() => { const { a } = null; return a; }`],
    ['bad regexp', `() => new RegExp('(')`],
    ['bad regexp flags', `() => new RegExp('a', 'gg')`],
    ['decodeURIComponent', `() => decodeURIComponent('%')`],
    ['BigInt fraction', `() => BigInt(1.5)`],
    ['BigInt mix', `() => 1n + 1`],
    ['BigInt of string', `() => BigInt('x')`],
    ['Symbol to string', `() => '' + Symbol('s')`],
    ['private field brand', `() => { class A { #p = 1; static t(o) { return o.#p; } } return A.t({}); }`],
    ['class without new', `() => { class A {} return A(); }`],
    ['super before this', `() => { class A {} class B extends A { constructor() { this.x = 1; super(); } } return new B(); }`],
    ['instanceof non-callable', `() => ({}) instanceof 5`],
    ['in non-object', `() => 'a' in 'abc'`],
    ['Object.defineProperty on frozen', `() => { 'use strict'; const o = Object.freeze({ a: 1 }); o.a = 2; }`],
    ['Proxy revoked', `() => { const { proxy, revoke } = Proxy.revocable({}, {}); revoke(); return proxy.x; }`],
    ['stack overflow', `() => { const f = () => f() + 1; return f(); }`],
    ['array length', `() => { const a = []; a.length = -1; }`],
    ['toFixed range', `() => (1).toFixed(101)`],
    ['Intl bad locale', `() => new Intl.NumberFormat('x-invalid-locale-zz-@')`],
    ['Intl bad timeZone', `() => new Intl.DateTimeFormat('en', { timeZone: 'Not/AZone' })`],
    ['Date invalid toISOString', `() => new Date(NaN).toISOString()`],
    ['structuredClone function', `() => structuredClone(() => 1)`],
    ['structuredClone symbol', `() => structuredClone(Symbol('s'))`],
    ['WeakMap bad key', `() => new WeakMap().set(1, 1)`],
    ['await in non-async', `() => (0, eval)('1')`],
    ['Function constructor', `() => new Function('return 1')`],
    ['generator reenter', `() => { function* g() { it.next(); } const it = g(); it.next(); }`],
    ['Promise resolve self', `async () => { let p; p = Promise.resolve().then(() => p); await p; }`],
    ['async reject', `async () => { throw new RangeError('boom'); }`],
    ['AggregateError', `async () => { await Promise.any([Promise.reject(1), Promise.reject(2)]); }`],
    ['Error cause', `() => { throw new Error('outer', { cause: new TypeError('inner') }); }`],
]

describe('sandboxEngine: 오류의 종류와 글', () => {
    it('엔진이 내는 오류의 종류와 글이 이 시험 프로세스의 Node 본체와 같다', async () => {
        // eval·Function 두 줄은 격리 안에서는 EvalError(원본 CSP)이고 Node 본체에서는 실행되므로 따로 본다.
        const rows = ERROR_ROWS.filter(([name]) => name !== 'await in non-async' && name !== 'Function constructor')
        await compareRows(rows)
    }, 90000)

    it('오류의 stack 첫 줄은 "이름: 메시지"이고 각 줄은 "    at ..." 모양이다(Node 본체와 같다)', async () => {
        const probe = `
            function foo() { return new Error('boom').stack; }
            let caught; try { null.x; } catch (e) { caught = e.stack; }
            let ty; try { new Array(-1); } catch (e) { ty = e.stack; }
            const custom = new Error('m'); custom.name = 'Custom';
            const out = { foo: foo().split('\\n').slice(0, 2), caught: caught.split('\\n')[0], ty: ty.split('\\n')[0], custom: custom.stack.split('\\n')[0], prep: typeof Error.prepareStackTrace, limit: Error.stackTraceLimit, cap: typeof Error.captureStackTrace };
        `
        const { args } = await runPlugin(probe + 'await risuai.report(out);')
        const node = (await new AsyncFunction(probe + 'return out;')()) as Record<string, unknown>
        const r = args[0]
        expect(r.foo[0]).toBe((node.foo as string[])[0])
        expect(r.caught).toBe(node.caught)
        expect(r.ty).toBe(node.ty)
        expect(r.custom).toBe(node.custom)
        expect(r.limit).toBe(node.limit)
        expect(r.cap).toBe(node.cap)
        expect(r.foo[1]).toMatch(/^ {4}at /)
    }, 30000)
})

const VALUE_ROWS: Rows = [
    ['Intl.DateTimeFormat ko', `() => new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', dateStyle: 'full', timeStyle: 'long' }).format(new Date(Date.UTC(2020, 0, 2, 3, 4, 5)))`],
    ['Intl.DateTimeFormat en parts', `() => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).formatToParts(new Date(Date.UTC(2020, 6, 2, 3, 4, 5))).map((p) => p.type + ':' + p.value).join('|')`],
    ['Intl.NumberFormat de', `() => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(1234567.891)`],
    ['Intl.NumberFormat ja compact', `() => new Intl.NumberFormat('ja-JP', { notation: 'compact' }).format(123456789)`],
    ['Intl.NumberFormat unit', `() => new Intl.NumberFormat('en', { style: 'unit', unit: 'kilometer-per-hour' }).format(88.5)`],
    ['Intl.PluralRules', `() => ['en', 'ru', 'ar', 'ko'].map((l) => [0, 1, 2, 5, 21].map((n) => new Intl.PluralRules(l).select(n)).join(','))`],
    ['Intl.RelativeTimeFormat', `() => new Intl.RelativeTimeFormat('ko', { numeric: 'auto' }).format(-1, 'day') + new Intl.RelativeTimeFormat('en').format(3, 'week')`],
    ['Intl.ListFormat', `() => new Intl.ListFormat('ko', { type: 'conjunction' }).format(['a', 'b', 'c']) + new Intl.ListFormat('en').format(['a', 'b', 'c'])`],
    ['Intl.Collator', `() => ['b', 'a', 'ä', 'z', 'Z', '가', 'ㄱ'].sort(new Intl.Collator('de').compare).join('') + ['b', 'a', 'ä'].sort(new Intl.Collator('sv').compare).join('')`],
    ['Intl.Segmenter', `() => [...new Intl.Segmenter('ko', { granularity: 'word' }).segment('안녕하세요 world')].map((s) => s.segment + (s.isWordLike ? '!' : '')).join('|')`],
    ['Intl.Segmenter grapheme', `() => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment('👨‍👩‍👧e\\u0301')].length`],
    ['Intl.DisplayNames', `() => new Intl.DisplayNames('ko', { type: 'region' }).of('US') + new Intl.DisplayNames('en', { type: 'language' }).of('fr-CA')`],
    ['Intl.Locale', `() => { const l = new Intl.Locale('ko-Kore-KR-u-ca-gregory'); return [l.language, l.script, l.region, l.calendar, l.maximize().toString(), l.minimize().toString()]; }`],
    ['Intl.getCanonicalLocales', `() => Intl.getCanonicalLocales(['EN-us', 'zh-hant-tw'])`],
    ['Intl.supportedValuesOf', `() => [Intl.supportedValuesOf('calendar').length > 5, Intl.supportedValuesOf('currency').includes('KRW'), Intl.supportedValuesOf('timeZone').includes('Asia/Seoul')]`],
    ['toLocaleString explicit', `() => [(1234567.891).toLocaleString('de-DE'), (1234567.891).toLocaleString('en-IN'), new Date(Date.UTC(2020, 0, 2)).toLocaleDateString('ja-JP', { timeZone: 'UTC' }), 12345n.toLocaleString('fr-FR')]`],
    ['toLocaleString default', `() => [(1234567.891).toLocaleString(), new Date(Date.UTC(2020, 0, 2, 3, 4, 5)).toLocaleString(), new Date(Date.UTC(2020, 0, 2, 3, 4, 5)).toLocaleDateString(), new Date(Date.UTC(2020, 0, 2, 3, 4, 5)).toLocaleTimeString()]`],
    ['Date local', `() => { const d = new Date(2020, 0, 2, 3, 4, 5); return [d.toString(), d.toDateString(), d.getTimezoneOffset(), d.toISOString(), new Date('2020-01-02T03:04:05').getTime()]; }`],
    ['Intl default timeZone and locale', `() => { const o = new Intl.DateTimeFormat().resolvedOptions(); return [o.timeZone, o.locale, o.calendar, o.numberingSystem]; }`],
    ['localeCompare', `() => [['a', 'b'], ['ä', 'z'], ['가', '나'], ['a', 'A'], ['é', 'e']].map(([x, y]) => [x.localeCompare(y), x.localeCompare(y, 'sv'), x.localeCompare(y, 'de', { sensitivity: 'base' })])`],
    ['case mapping', `() => ['İ', 'i', 'ß', 'ǆ'].map((c) => [c.toLocaleUpperCase('tr'), c.toLocaleLowerCase('tr'), c.toLocaleUpperCase('en'), c.toUpperCase(), c.toLowerCase()])`],
    ['normalize', `() => ['\\u00e9', 'e\\u0301', '\\ufb01', '\\u1100\\u1161'].map((s) => [s.normalize('NFC').length, s.normalize('NFD').length, s.normalize('NFKC').length, s.normalize('NFKD').length])`],
    ['WebAssembly add', `() => { const m = new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11])); return new WebAssembly.Instance(m).exports.add(40, 2); }`],
    ['WebAssembly async', `async () => { const bytes = new Uint8Array([0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11]); const { instance } = await WebAssembly.instantiate(bytes); return [instance.exports.add(1, 2), WebAssembly.validate(bytes), WebAssembly.validate(new Uint8Array([1, 2, 3]))]; }`],
    ['WebAssembly bad module', `() => new WebAssembly.Module(new Uint8Array([1, 2, 3, 4]))`],
    ['WebAssembly Memory', `() => { const m = new WebAssembly.Memory({ initial: 1, maximum: 2 }); const before = m.buffer.byteLength; m.grow(1); return [before, m.buffer.byteLength]; }`],
    ['Atomics', `() => { const sab = new SharedArrayBuffer(16); const a = new Int32Array(sab); Atomics.add(a, 0, 5); Atomics.store(a, 1, 7); return [Atomics.load(a, 0), Atomics.exchange(a, 1, 9), Atomics.compareExchange(a, 1, 9, 11), a[1], Atomics.isLockFree(4), Atomics.notify(a, 0, 1)]; }`],
    ['typeof builtins', `() => ['Temporal', 'ShadowRealm', 'DisposableStack', 'AsyncDisposableStack', 'SuppressedError', 'Float16Array', 'Iterator', 'WeakRef', 'FinalizationRegistry', 'AggregateError', 'Intl', 'WebAssembly', 'Atomics', 'SharedArrayBuffer', 'InternalError', 'escape', 'unescape'].map((n) => typeof globalThis[n])`],
    ['prototype methods', `() => ['Array.prototype.at', 'Array.prototype.findLast', 'Array.prototype.toSorted', 'Array.prototype.toSpliced', 'Array.prototype.with', 'Array.fromAsync', 'Object.groupBy', 'Map.groupBy', 'Set.prototype.union', 'Set.prototype.isSubsetOf', 'Iterator.prototype.map', 'Iterator.from', 'Promise.withResolvers', 'Promise.try', 'String.prototype.isWellFormed', 'String.prototype.toWellFormed', 'ArrayBuffer.prototype.transfer', 'ArrayBuffer.prototype.resize', 'Atomics.pause', 'JSON.rawJSON', 'Math.sumPrecise', 'Math.f16round', 'Uint8Array.fromBase64', 'Uint8Array.prototype.toHex', 'RegExp.escape', 'Error.isError', 'Symbol.dispose', 'Symbol.asyncDispose'].map((p) => { let v = globalThis; for (const k of p.split('.')) { if (v === undefined || v === null) return 'undefined'; v = v[k]; } return typeof v; })`],
    ['regexp features', `() => [/(?<a>x)|(?<a>y)/.exec('y').groups.a, /[\\p{L}--[a-z]]/v.test('a'), /[\\p{L}--[a-z]]/v.test('A'), /(?i:a)b/.test('Ab'), /(?i:a)b/.test('AB'), /\\p{Script=Hangul}+/u.exec('abc한글')[0], 'aBc'.replace(/b/i, '$&$&'), /(?<=a)b/.test('ab'), 'a-b_c'.split(/[-_]/), /./s.test('\\n'), [...'a1b2'.matchAll(/\\d/g)].map((m) => m.index), /a/d.exec('ba').indices[0]]`],
    ['string and number formatting', `() => [(0.1 + 0.2).toString(), (1e21).toString(), (123.456).toFixed(1), (255).toString(16), (-0).toString(), 1 / 3, 2 ** 53 + 2, 0.000001234.toString(), 123456789012345680000 + '', (1234.5678).toPrecision(6), Number('0x1f'), parseFloat('1e3x'), (25).toString(36)]`],
    ['sorting stability and Array methods', `() => [[3, 1, 2].sort(), [3, 1, 2].toSorted((a, b) => b - a), [1, 2, 3].at(-1), [[1, [2]], 3].flat(Infinity), Array.from({ length: 3 }, (_, i) => i * 2), [1, 2, 3].findLast((x) => x < 3), Object.groupBy([1, 2, 3], (x) => (x % 2 ? 'odd' : 'even'))]`],
    ['Date parsing', `() => ['2020-01-02', '2020-01-02T03:04:05Z', 'Jan 2, 2020', '2020/01/02', 'Thu, 02 Jan 2020 03:04:05 GMT', '2020-13-01', 'garbage'].map((s) => new Date(s).getTime())`],
    ['Math', `() => [Math.max(), Math.min(), Math.round(-0.5), Math.round(2.5), Math.hypot(3, 4), Math.sign(-3), Math.trunc(-4.7), Math.cbrt(27), Math.fround(5.5), Math.clz32(1), Math.imul(3, 4), Math.expm1(1e-10), Math.atan2(1, 1)]`],
    ['JSON', `() => [JSON.stringify({ a: [1, { b: 2 }], c: 'x', d: undefined, e: () => 1, f: new Date(0), g: NaN }, null, 2), JSON.stringify('\\ud800'), JSON.stringify({ a: 1n === 1n }), JSON.parse('{"__proto__": 1}').__proto__, JSON.stringify([new Map(), new Set()])]`],
    ['TypedArray and DataView', `() => { const b = new ArrayBuffer(16); const dv = new DataView(b); dv.setFloat64(0, Math.PI); dv.setInt32(8, -2, true); return [new Uint8Array(b).join(), new Float32Array(b, 8, 2).join(), new BigInt64Array(b, 0, 1)[0] > 0n, new Uint8ClampedArray([300, -5, 1.5]).join(), new Float16Array([1.337, 70000]).join()]; }`],
    ['resizable ArrayBuffer', `() => { const b = new ArrayBuffer(4, { maxByteLength: 8 }); b.resize(6); const t = b.transfer(); return [t.byteLength, b.detached, t.resizable]; }`],
    ['Symbol and Proxy and Reflect', `() => { const log = []; const p = new Proxy({ a: 1 }, { get: (t, k) => { log.push(String(k)); return Reflect.get(t, k); }, has: (t, k) => { log.push('has:' + String(k)); return k in t; } }); p.a; 'a' in p; JSON.stringify(p); return [log, Reflect.ownKeys({ b: 1, [Symbol.iterator]: 2, 1: 3 }).map(String), Symbol.for('x') === Symbol.for('x'), Symbol('d').description]; }`],
    ['async ordering', `async () => { const order = []; setTimeout(() => order.push('timeout'), 0); queueMicrotask(() => order.push('micro')); Promise.resolve().then(() => order.push('then')); (async () => { order.push('async-start'); await null; order.push('async-after'); })(); order.push('sync'); await new Promise((r) => setTimeout(r, 10)); return order; }`],
    ['label and getter semantics', `() => { const o = { get a() { return this.b; }, b: 3, ['c' + 1]: 4, __proto__: { inherited: 1 } }; const keys = []; for (const k in o) keys.push(k); return [o.a, keys, Object.entries(o), 'inherited' in o]; }`],
    ['class features', `() => { class A { static #count = 0; #x = 1; static { A.init = 'static-block'; } static inc() { return ++A.#count; } get x() { return this.#x; } static has(o) { return #x in o; } accessor_ = 1; } return [A.init, A.inc(), A.inc(), new A().x, A.has(new A()), A.has({}), Object.getOwnPropertyNames(A).sort()]; }`],
    ['destructuring and spread', `() => { const { a, ...rest } = { a: 1, b: 2, c: 3 }; const [x, , y = 9, ...zs] = [1, 2, undefined, 4, 5]; return [a, rest, x, y, zs, { ...{ p: 1 }, ...null, ...'ab' }, Math.max(...[1, 5, 3])]; }`],
    ['optional chaining and nullish', `() => { const o = { a: { b: null } }; return [o?.a?.b?.c, o.x?.y.z, o.a.b ?? 'dflt', 0 ?? 1, '' || 'e', (o.q ??= 5), (o.q ||= 6), (o.q &&= 7), o.fn?.()]; }`],
    ['labeled iteration protocols', `() => { function* g() { try { yield 1; yield 2; } finally { out.push('fin'); } } const out = []; for (const v of g()) { out.push(v); break; } const it = [1, 2, 3][Symbol.iterator](); return [out, [...it], Array.from('a😀b'), new Map([[1, 2]]).entries().next().value]; }`],
    ['label: using', `() => { const log = []; { using a = { [Symbol.dispose]() { log.push('a'); } }; using b = { [Symbol.dispose]() { log.push('b'); } }; log.push('body'); } return log; }`],
    ['Error features', `() => { const e = new AggregateError([new Error('a')], 'agg', { cause: 1 }); return [e.name, e.message, e.errors.length, e.cause, Object.prototype.toString.call(e), String(new RangeError('r')), typeof Error.captureStackTrace, new Error('x', { cause: 'c' }).cause]; }`],
    ['WeakRef and FinalizationRegistry', `() => { const o = {}; const w = new WeakRef(o); const f = new FinalizationRegistry(() => {}); f.register(o, 1); return [w.deref() === o, typeof f.unregister]; }`],
    ['Object statics', `() => [Object.fromEntries([['a', 1]]), Object.entries({ b: 2, a: 1 }), Object.getOwnPropertyDescriptors({ get x() { return 1; } }).x.get.name, Object.hasOwn({ q: 1 }, 'q'), structuredClone({ a: new Map([[1, new Set([2])]]), d: new Date(0), r: /x/gi, u: new Uint8Array([1, 2]) })]`],
    ['structuredClone errors and buffers', `() => { const e = structuredClone(new RangeError('re', { cause: 1 })); const buf = new ArrayBuffer(8); const moved = structuredClone(buf, { transfer: [buf] }); return [e.name, e.message, e.cause, moved.byteLength, buf.byteLength, buf.detached]; }`],
]

describe('sandboxEngine: 값과 내장', () => {
    it('엔진의 계산 결과가 이 시험 프로세스의 Node 본체와 같다(Intl, WebAssembly, Atomics, 정규식, 날짜, 클래스 등)', async () => {
        await compareRows(VALUE_ROWS)
    }, 90000)
})

// 문법: 줄마다 따로 플러그인을 돌린다(문법 오류가 있으면 플러그인 전체가 시작하지 못하므로). 지원하지 않는 문법은 오류 글까지 같다.
// 기대값: 같은 글을 이 시험 프로세스에서 돌린 값(문법 오류도 Node 본체가 던지는 SyntaxError 의 글).
const SYNTAX_ROWS: Rows = [
    ['using', `{ const log = []; { using a = { [Symbol.dispose]() { log.push('a'); } }; log.push('body'); } return log; }`],
    ['await using', `{ const log = []; { await using a = { async [Symbol.asyncDispose]() { log.push('a'); } }; log.push('body'); } return log; }`],
    ['regexp v flag', `return [/[\\p{L}&&\\p{ASCII}]/v.test('a'), /[\\p{L}&&\\p{ASCII}]/v.test('가')];`],
    ['duplicate named groups', `return /(?<y>\\d{4})-\\d\\d|\\d\\d-(?<y>\\d{4})/.exec('12-2020').groups.y;`],
    ['regexp modifiers', `return [/(?i:a)b/.test('Ab'), /(?-i:a)b/i.test('AB')];`],
    ['class fields and private', `class A { #p = 1; static s = 2; get p() { return this.#p; } static { this.t = 3; } } return [new A().p, A.s, A.t];`],
    ['top-level await in function', `const v = await Promise.resolve(5); return v;`],
    ['numeric separators and bigint', `return [1_000_000, 0b1010_1010, 123n ** 20n, 0o17, 0xFF_FF];`],
    ['logical assignment', `let a = null; a ??= 1; let b = 0; b ||= 2; let c = 1; c &&= 3; return [a, b, c];`],
    ['import.meta', `return typeof import.meta;`],
    ['dynamic import syntax', `return typeof (() => import('x'));`],
    ['decorators', `function d(v) { return v; } class A { @d m() {} } return typeof A;`],
    ['import attributes', `return typeof (() => import('x', { with: { type: 'json' } }));`],
    ['hashbang in function', `return 1; #!x`],
    ['optional catch binding', `try { throw 1; } catch { return 'caught'; }`],
    ['async generators', `async function* g() { yield 1; yield 2; } const out = []; for await (const v of g()) out.push(v); return out;`],
    ['getter setter static', `class A { static get v() { return 1; } static set v(x) {} } return A.v;`],
    ['template literals', `const tag = (s, ...v) => s.raw.join('|') + v.join(','); return [tag\`a\${1}b\\n\${2}c\`, \`x\${1 + 1}y\`];`],
    ['label and comma', `a: for (let i = 0; i < 3; i++) { for (;;) { continue a; } } return (1, 2);`],
    ['syntax error', `return [1, ;`],
    ['syntax error reserved', `const await = 1; return await;`],
    ['syntax error regexp', `return /(/;`],
    ['syntax error strict', `'use strict'; with ({}) {}`],
]

const withoutPosition = (message: string): string => {
    const i = message.lastIndexOf(' [plugin:')
    return i >= 0 ? message.slice(0, i) : message
}

describe('sandboxEngine: 문법과 정규식', () => {
    it('문법과 정규식 기능이 이 시험 프로세스의 Node 본체와 같다(지원하지 않는 것은 오류 글까지)', async () => {
        const got: Record<string, unknown> = {}
        const expected: Record<string, unknown> = {}
        let next = 0
        const worker = async (): Promise<void> => {
            while (next < SYNTAX_ROWS.length) {
                const [name, body] = SYNTAX_ROWS[next++]
                const program = `${NORMALIZE}\nconst result = await (async () => {\n${body}\n})();\nawait risuai.report(norm(result));`
                // 격리 안의 문법 오류는 플러그인 전체를 시작하지 못하게 한다. 그때는 오류 기록이 남는다.
                const h = start(program, (m, s) => {
                    if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
                })
                try {
                    await h.until(() => reports(h).length >= 1 || h.logs.some(([l]) => l === 'error'), 30000)
                    const r = reports(h)
                    // isolated-vm 은 문법 오류의 글 끝에 위치 " [plugin:줄:열]" 을 붙인다. 글 자체를 견주려고 뗀다.
                    got[name] = r.length >= 1 ? { ok: (r[0].args as unknown[])[0] } : { error: withoutPosition(h.logs.find(([l]) => l === 'error')![1][0]) }
                } finally {
                    h.sandbox.terminate()
                }
                try {
                    const value = await new AsyncFunction('risuai', `${NORMALIZE}\nconst result = await (async () => {\n${body}\n})();\nreturn norm(result);`)()
                    expected[name] = { ok: JSON.parse(JSON.stringify(value)) }
                } catch (e) {
                    expected[name] = { error: (e as Error).message }
                }
            }
        }
        await Promise.all(Array.from({ length: 4 }, worker))
        for (const [name] of SYNTAX_ROWS) {
            expect({ name, got: got[name] }).toEqual({ name, got: expected[name] })
        }
    }, 180000)
})

// 시간대와 언어: 플러그인을 띄울 때 받은 ClientInfo(가장 최근에 쓰인 세션의 값)로 정해진다(AGENTS.md 순수 서버 기반이라서 생기는 차이).
// 기대값은 이 시험 프로세스의 Intl 로 같은 시간대의 값을 계산한 것이다.
function offsetMinutes(timeZone: string, at: Date): number {
    // 지역 시각을 UTC 로 읽은 값과 실제 시각의 차이(분). getTimezoneOffset 과 같은 부호(UTC - 지역)로 돌려준다.
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at)
    const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]))
    const asUtc = Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second)
    return Math.round((at.getTime() - asUtc) / 60000)
}

describe('sandboxEngine: 브라우저 값(시간대, 언어)', () => {
    const PROBE = `
        const jan = new Date(Date.UTC(2020, 0, 15, 12, 0, 0)), jul = new Date(Date.UTC(2020, 6, 15, 12, 0, 0));
        await risuai.report({
            offsets: [jan.getTimezoneOffset(), jul.getTimezoneOffset()], hours: [jan.getHours(), jul.getHours()], text: jan.toString(),
            tz: new Intl.DateTimeFormat().resolvedOptions().timeZone, locale: new Intl.DateTimeFormat().resolvedOptions().locale,
            nav: [navigator.language, navigator.languages, navigator.userAgent, navigator.appVersion, Object.isFrozen(navigator.languages)],
            ymd: [jan.getFullYear(), jan.getMonth(), jan.getDate()],
        });
    `
    const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

    for (const timeZone of ['America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe', 'Pacific/Auckland']) {
        it(`시간대 ${timeZone}: Date 와 Intl 의 기본 시간대가 ClientInfo 를 따른다`, async () => {
            const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
            const { h, args } = await runWith(launcher, PROBE, { screenWidth: 1, screenHeight: 1, language: 'fr-FR', timeZone, userAgent: UA })
            const jan = new Date(Date.UTC(2020, 0, 15, 12, 0, 0)), jul = new Date(Date.UTC(2020, 6, 15, 12, 0, 0))
            const r = args[0]
            expect(r.offsets).toEqual([offsetMinutes(timeZone, jan), offsetMinutes(timeZone, jul)])
            expect(r.hours).toEqual([Math.floor(((24 * 60 + 12 * 60 - offsetMinutes(timeZone, jan)) % (24 * 60)) / 60), Math.floor(((24 * 60 + 12 * 60 - offsetMinutes(timeZone, jul)) % (24 * 60)) / 60)])
            // V8 이 정하는 표준 이름(예: Asia/Kolkata 는 Asia/Calcutta)을 이 시험 프로세스의 Intl 에서 구한다
            expect(r.tz).toBe(new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone)
            expect(r.nav).toEqual(['fr-FR', ['fr-FR'], UA, UA.slice('Mozilla/'.length), true])
            // 기본 언어(Intl 의 기본 로캘)도 ClientInfo 를 따른다. Windows 처럼 Node 가 로캘 환경 변수를 보지 않는 곳은 격리 안의 Proxy 가 undefined 로캘 인자에 이 언어를 넣는다.
            expect(r.locale).toBe(new Intl.DateTimeFormat('fr-FR').resolvedOptions().locale)
            void h
        }, 30000)
    }

    it('기본 언어는 ClientInfo 를 따른다: Intl·로캘 메서드·생성자 모양을 Node 의 명시적 de-DE 결과와 견준다', async () => {
        const rows: [string, string, string][] = [
            ['Intl.Collator', `new Intl.Collator().resolvedOptions().locale`, `new Intl.Collator('de-DE').resolvedOptions().locale`],
            ['Intl.DateTimeFormat', `new Intl.DateTimeFormat().resolvedOptions().locale`, `new Intl.DateTimeFormat('de-DE').resolvedOptions().locale`],
            ['Intl.NumberFormat', `new Intl.NumberFormat().resolvedOptions().locale`, `new Intl.NumberFormat('de-DE').resolvedOptions().locale`],
            ['Intl.PluralRules', `new Intl.PluralRules().resolvedOptions().locale`, `new Intl.PluralRules('de-DE').resolvedOptions().locale`],
            ['Intl.RelativeTimeFormat', `new Intl.RelativeTimeFormat().resolvedOptions().locale`, `new Intl.RelativeTimeFormat('de-DE').resolvedOptions().locale`],
            ['Intl.ListFormat', `new Intl.ListFormat().resolvedOptions().locale`, `new Intl.ListFormat('de-DE').resolvedOptions().locale`],
            ['Intl.Segmenter', `new Intl.Segmenter().resolvedOptions().locale`, `new Intl.Segmenter('de-DE').resolvedOptions().locale`],
            ['Intl.DisplayNames', `new Intl.DisplayNames(undefined, { type: 'language' }).resolvedOptions().locale`, `new Intl.DisplayNames('de-DE', { type: 'language' }).resolvedOptions().locale`],
            ['Intl.DurationFormat', `typeof Intl.DurationFormat === 'function' ? new Intl.DurationFormat().resolvedOptions().locale : 'absent'`, `typeof Intl.DurationFormat === 'function' ? new Intl.DurationFormat('de-DE').resolvedOptions().locale : 'absent'`],
            ['new 없는 DateTimeFormat', `Intl.DateTimeFormat().resolvedOptions().locale`, `Intl.DateTimeFormat('de-DE').resolvedOptions().locale`],
            ['new 가 필요한 생성자', `(() => { try { Intl.PluralRules(); return 'called'; } catch (e) { return e.name; } })()`, `(() => { try { Intl.PluralRules('de-DE'); return 'called'; } catch (e) { return e.name; } })()`],
            ['생성자 모양', `(() => { const C = Intl.DateTimeFormat; return [C.name, C.length, C.prototype.constructor === C, Object.getPrototypeOf(C) === Function.prototype, new C() instanceof C, C() instanceof C, Object.getPrototypeOf(new C()) === C.prototype]; })()`, `(() => { const C = Intl.DateTimeFormat; return [C.name, C.length, C.prototype.constructor === C, Object.getPrototypeOf(C) === Function.prototype, new C('de-DE') instanceof C, C('de-DE') instanceof C, Object.getPrototypeOf(new C('de-DE')) === C.prototype]; })()`],
            ['생성자 상속', `(() => { class D extends Intl.DateTimeFormat {}; const d = new D(); return [d instanceof D, d instanceof Intl.DateTimeFormat, d.resolvedOptions().locale, Object.getPrototypeOf(d) === D.prototype]; })()`, `(() => { class D extends Intl.DateTimeFormat { constructor() { super('de-DE'); } }; const d = new D(); return [d instanceof D, d instanceof Intl.DateTimeFormat, d.resolvedOptions().locale, Object.getPrototypeOf(d) === D.prototype]; })()`],
            ['supportedLocalesOf', `[Intl.Collator.supportedLocalesOf.name, Intl.Collator.supportedLocalesOf.length, Intl.Collator.supportedLocalesOf(['de-DE', 'en-US'])]`, `[Intl.Collator.supportedLocalesOf.name, Intl.Collator.supportedLocalesOf.length, Intl.Collator.supportedLocalesOf(['de-DE', 'en-US'])]`],
            ['명시적 로캘은 그대로', `new Intl.NumberFormat('en-US').resolvedOptions().locale`, `new Intl.NumberFormat('en-US').resolvedOptions().locale`],
            ['Number.toLocaleString', `(1234.5).toLocaleString()`, `(1234.5).toLocaleString('de-DE')`],
            ['BigInt.toLocaleString', `(1234n).toLocaleString()`, `(1234n).toLocaleString('de-DE')`],
            ['Date.toLocaleString', `new Date(0).toLocaleString(undefined, { timeZone: 'UTC' })`, `new Date(0).toLocaleString('de-DE', { timeZone: 'UTC' })`],
            ['Date.toLocaleDateString', `new Date(0).toLocaleDateString(undefined, { timeZone: 'UTC' })`, `new Date(0).toLocaleDateString('de-DE', { timeZone: 'UTC' })`],
            ['Date.toLocaleTimeString', `new Date(0).toLocaleTimeString(undefined, { timeZone: 'UTC' })`, `new Date(0).toLocaleTimeString('de-DE', { timeZone: 'UTC' })`],
            ['Array.toLocaleString', `[1234.5, 'x'].toLocaleString()`, `[1234.5, 'x'].toLocaleString('de-DE')`],
            ['TypedArray.toLocaleString', `new Uint32Array([1000, 2000]).toLocaleString()`, `new Uint32Array([1000, 2000]).toLocaleString('de-DE')`],
            ['String.localeCompare', `'ä'.localeCompare('z')`, `'ä'.localeCompare('z', 'de-DE')`],
            ['String.toLocaleLowerCase', `'Iİ'.toLocaleLowerCase()`, `'Iİ'.toLocaleLowerCase('de-DE')`],
            ['String.toLocaleUpperCase', `'ß'.toLocaleUpperCase()`, `'ß'.toLocaleUpperCase('de-DE')`],
            // 로캘 인자가 없는 Date.toString 은 감싸지 않으므로 Node 본체의 기본 언어 결과가 그대로다(시간대만 같은 값으로 맞춘다).
            ['Date.toString', `new Date(0).toString()`, `new Date(0).toString()`],
        ]
        const values = rows.map(([name, expression]) => `[${JSON.stringify(name)}, (${expression})]`).join(',')
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const { args } = await runWith(launcher, `await risuai.report({ values: [${values}], nav: [navigator.language, [...navigator.languages]] });`, {
            screenWidth: 1,
            screenHeight: 1,
            language: 'de-DE',
            languages: ['de-DE', 'en-US'],
            timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
        const expected: unknown[] = []
        for (const [name, , nodeExpression] of rows) {
            expected.push([name, await new AsyncFunction(`return (${nodeExpression})`)()])
        }
        expect(args[0].values).toEqual(expected)
        expect(args[0].nav).toEqual(['de-DE', ['de-DE', 'en-US']])
    }, 60000)

    it('ClientInfo 가 없으면 서버(이 시험 프로세스)의 시간대와 언어가 그대로다', async () => {
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const { args } = await runWith(launcher, PROBE, undefined)
        const r = args[0]
        const jan = new Date(Date.UTC(2020, 0, 15, 12, 0, 0)), jul = new Date(Date.UTC(2020, 6, 15, 12, 0, 0))
        expect(r.offsets).toEqual([jan.getTimezoneOffset(), jul.getTimezoneOffset()])
        expect(r.tz).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone)
        expect(r.locale).toBe(new Intl.DateTimeFormat().resolvedOptions().locale)
        const node = (await new AsyncFunction('return [navigator.language, [...navigator.languages], navigator.userAgent]')()) as [string, string[], string]
        expect(r.nav[0]).toBe(node[0])
        expect(r.nav[1]).toEqual(node[1])
        expect(r.nav[2]).toBe(node[2])
    }, 30000)

    it('올바르지 않은 값(시간대 이름, 언어, User-Agent)은 버리고 그 값만 서버의 것으로 남는다', async () => {
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const { args } = await runWith(launcher, PROBE, { screenWidth: 1, screenHeight: 1, language: 'ko_KR; rm -rf', timeZone: 'Not/AZone', userAgent: 'bad\nua' })
        const r = args[0]
        expect(r.tz).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone)
        const node = (await new AsyncFunction('return [navigator.language, navigator.userAgent]')()) as [string, string]
        expect(r.nav[0]).toBe(node[0])
        expect(r.nav[2]).toBe(node[1])
    }, 30000)

    it('시간대가 서로 다른 두 플러그인이 서로 다른 시간대를 본다(자식 프로세스마다 따로다)', async () => {
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const [a, b] = await Promise.all([
            runWith(launcher, PROBE, { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'Asia/Tokyo' }),
            runWith(launcher, PROBE, { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'America/Los_Angeles' }),
        ])
        expect(a.args[0].tz).toBe('Asia/Tokyo')
        expect(b.args[0].tz).toBe('America/Los_Angeles')
        expect(a.args[0].offsets[0]).toBe(-540)
        expect(b.args[0].offsets[0]).toBe(480)
    }, 30000)

    // 감싼 로캘 함수(Intl 생성자, toLocaleString 류)와 Function.prototype.toString 의 글은 원래 내장과 같아야 한다.
    // 기대값은 감싸지 않은 엔진(clientInfo 가 없어 감싸지 않는 자식)에서 얻은 글이다. 글을 손으로 적지 않는다.
    it('감싼 내장의 toString 은 감싸지 않은 엔진의 글과 같다(직접 부르기, Function.prototype.toString.call, 글 이어 붙이기)', async () => {
        const lang = new Intl.DateTimeFormat().resolvedOptions().locale === 'de-DE' ? 'fr-FR' : 'de-DE'
        const TOSTRING_PROBE = `
            const targets = {
                'Intl.Collator': Intl.Collator, 'Intl.DateTimeFormat': Intl.DateTimeFormat, 'Intl.NumberFormat': Intl.NumberFormat,
                'Intl.PluralRules': Intl.PluralRules, 'Intl.RelativeTimeFormat': Intl.RelativeTimeFormat, 'Intl.ListFormat': Intl.ListFormat,
                'Intl.Segmenter': Intl.Segmenter, 'Intl.DisplayNames': Intl.DisplayNames, 'Intl.DurationFormat': Intl.DurationFormat,
                'Number.prototype.toLocaleString': Number.prototype.toLocaleString, 'BigInt.prototype.toLocaleString': BigInt.prototype.toLocaleString,
                'Date.prototype.toLocaleString': Date.prototype.toLocaleString, 'Date.prototype.toLocaleDateString': Date.prototype.toLocaleDateString,
                'Date.prototype.toLocaleTimeString': Date.prototype.toLocaleTimeString, 'Array.prototype.toLocaleString': Array.prototype.toLocaleString,
                'TypedArray.prototype.toLocaleString': Object.getPrototypeOf(Uint8Array.prototype).toLocaleString,
                'String.prototype.localeCompare': String.prototype.localeCompare, 'String.prototype.toLocaleLowerCase': String.prototype.toLocaleLowerCase,
                'String.prototype.toLocaleUpperCase': String.prototype.toLocaleUpperCase,
            };
            const strings = {};
            for (const key of Object.keys(targets)) {
                const f = targets[key];
                if (typeof f !== 'function') continue;
                strings[key] = [Function.prototype.toString.call(f), f.toString(), '' + f, String(f)];
            }
            strings['Function.prototype.toString'] = [Function.prototype.toString.call(Function.prototype.toString), Function.prototype.toString.toString(), '' + Function.prototype.toString];
            await risuai.report({ strings, locale: new Intl.DateTimeFormat().resolvedOptions().locale });
        `
        const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const native = await runWith(launcher, TOSTRING_PROBE, undefined)
        const wrapped = await runWith(launcher, TOSTRING_PROBE, { screenWidth: 1, screenHeight: 1, language: lang, timeZone })
        // 감싸졌는지 확인한다(받은 언어가 기본 로캘이 되어야 감싼 것이 쓰인 것이다)
        expect(wrapped.args[0].locale).toBe(new Intl.DateTimeFormat(lang).resolvedOptions().locale)
        expect(Object.keys(wrapped.args[0].strings).length).toBeGreaterThan(15)
        expect(Object.keys(wrapped.args[0].strings)).toEqual(Object.keys(native.args[0].strings))
        expect(wrapped.args[0].strings).toEqual(native.args[0].strings)
    }, 60000)

    // 플러그인이 Reflect.construct·Reflect.apply·Function.prototype.toString 을 바꿔 치워도 감싼 로캘 함수는 그대로 동작하고 감싼 코드가 드러나지 않는다.
    it('플러그인이 Reflect.construct·Reflect.apply·Function.prototype.toString 을 바꿔도 감싼 로캘 함수는 그대로 동작한다', async () => {
        const lang = new Intl.DateTimeFormat().resolvedOptions().locale === 'de-DE' ? 'fr-FR' : 'de-DE'
        const SWAP_PROBE = `
            const origConstruct = Reflect.construct, origApply = Reflect.apply, origToString = Function.prototype.toString;
            Reflect.construct = () => { throw new Error('construct swapped'); };
            Reflect.apply = () => { throw new Error('apply swapped'); };
            Function.prototype.toString = function () { return 'swapped'; };
            const out = {};
            try { out.locale = new Intl.NumberFormat([]).resolvedOptions().locale; } catch (e) { out.locale = 'ERR:' + e.message; }
            try { out.num = (1234.5).toLocaleString(); } catch (e) { out.num = 'ERR:' + e.message; }
            try { new Intl.NumberFormat('x-invalid-locale-zz-@'); } catch (e) { out.stack = e.stack; }
            Reflect.construct = origConstruct; Reflect.apply = origApply; Function.prototype.toString = origToString;
            await risuai.report({ out, loc: new Intl.DateTimeFormat().resolvedOptions().locale });
        `
        const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const native = await runWith(launcher, SWAP_PROBE, undefined)
        const wrapped = await runWith(launcher, SWAP_PROBE, { screenWidth: 1, screenHeight: 1, language: lang, timeZone })
        expect(wrapped.args[0].loc).toBe(new Intl.DateTimeFormat(lang).resolvedOptions().locale)
        expect(wrapped.args[0].out.locale).toBe(new Intl.DateTimeFormat(lang).resolvedOptions().locale)
        expect(wrapped.args[0].out.num).toBe((1234.5).toLocaleString(lang))
        expect(wrapped.args[0].out.stack).toBe(native.args[0].out.stack)
    }, 60000)

    // 로캘 인자가 빈 배열이면 undefined 와 같이 받은 언어를 쓴다(브라우저의 new Intl.NumberFormat([]) 과 같다).
    it('로캘 인자가 빈 배열이면 기본 언어를 쓴다: undefined 와 같은 결과다', async () => {
        const lang = new Intl.DateTimeFormat().resolvedOptions().locale === 'de-DE' ? 'fr-FR' : 'de-DE'
        const L = JSON.stringify(lang)
        const rows: [string, string, string][] = [
            ['NumberFormat []', `new Intl.NumberFormat([]).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['NumberFormat undefined', `new Intl.NumberFormat(undefined).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['DateTimeFormat []', `new Intl.DateTimeFormat([]).resolvedOptions().locale`, `new Intl.DateTimeFormat(${L}).resolvedOptions().locale`],
            ['Collator 호출 []', `Intl.Collator([]).resolvedOptions().locale`, `Intl.Collator(${L}).resolvedOptions().locale`],
            ['Number.toLocaleString []', `(1234.5).toLocaleString([])`, `(1234.5).toLocaleString(${L})`],
            ['localeCompare []', `'ä'.localeCompare('z', [])`, `'ä'.localeCompare('z', ${L})`],
            ['Date.toLocaleString []', `new Date(0).toLocaleString([], { timeZone: 'UTC' })`, `new Date(0).toLocaleString(${L}, { timeZone: 'UTC' })`],
            ['명시적 배열은 그대로', `new Intl.NumberFormat(['en-US']).resolvedOptions().locale`, `new Intl.NumberFormat(['en-US']).resolvedOptions().locale`],
            // CanonicalizeLocaleList 가 빈 목록으로 보는 원시 값과 길이 0 객체(감싸지 않은 엔진에서 확인함)
            ['숫자 0', `new Intl.NumberFormat(0).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['불리언 true', `new Intl.NumberFormat(true).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['기호', `new Intl.NumberFormat(Symbol('q')).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['길이 0 객체', `new Intl.NumberFormat({ length: 0 }).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['길이 0.5 객체', `new Intl.NumberFormat({ length: 0.5 }).resolvedOptions().locale`, `new Intl.NumberFormat(${L}).resolvedOptions().locale`],
            ['길이 1 객체는 그대로', `new Intl.NumberFormat({ length: 1, 0: 'ja' }).resolvedOptions().locale`, `new Intl.NumberFormat({ length: 1, 0: 'ja' }).resolvedOptions().locale`],
            ['빈 문자열은 그대로(RangeError)', `(() => { try { return new Intl.NumberFormat('').resolvedOptions().locale; } catch (e) { return e.name; } })()`, `(() => { try { return new Intl.NumberFormat('').resolvedOptions().locale; } catch (e) { return e.name; } })()`],
            ['Intl.Locale 은 그대로', `new Intl.NumberFormat(new Intl.Locale('fr-FR')).resolvedOptions().locale`, `new Intl.NumberFormat(new Intl.Locale('fr-FR')).resolvedOptions().locale`],
        ]
        const values = rows.map(([name, expression]) => `[${JSON.stringify(name)}, (${expression})]`).join(',')
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const { args } = await runWith(launcher, `await risuai.report({ values: [${values}] });`, {
            screenWidth: 1,
            screenHeight: 1,
            language: lang,
            timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
        const expected: unknown[] = []
        for (const [name, , nodeExpression] of rows) {
            expected.push([name, await new AsyncFunction(`return (${nodeExpression})`)()])
        }
        expect(args[0].values).toEqual(expected)
    }, 60000)

    // 감싼 로캘 함수가 던지는 오류의 stack 은 감싸지 않은 엔진과 같아야 한다. 감싸는 코드의 프레임(Object.apply·Object.construct)은 보이지 않고,
    // Error.stackTraceLimit·prepareStackTrace·captureStackTrace 를 플러그인이 바꿔 둔 경우도 같다.
    // 기대값은 감싸지 않은 엔진(clientInfo 가 없는 자식)에서 얻은 글이다. 글을 손으로 적지 않는다.
    it('감싼 로캘 함수의 오류 stack 은 감싸지 않은 엔진과 같다(한도, prepareStackTrace, captureStackTrace, 콜백 안의 오류)', async () => {
        const lang = new Intl.DateTimeFormat().resolvedOptions().locale === 'de-DE' ? 'fr-FR' : 'de-DE'
        const STACK_PROBE = `
            const out = {};
            const T = (k, f) => { try { out[k] = 'nothrow:' + String(f()); } catch (e) { out[k] = e.stack; } };
            const bad = 'x-invalid-locale-zz-@';
            T('nf', () => new Intl.NumberFormat(bad));
            T('nfcall', () => Intl.NumberFormat(bad));
            T('lc', () => (1).toLocaleString(bad));
            // 감싼 생성자 전부와 감싼 메서드 전부에 잘못된 로캘을 준다
            for (const n of ['Collator', 'DateTimeFormat', 'NumberFormat', 'PluralRules', 'RelativeTimeFormat', 'ListFormat', 'Segmenter', 'DisplayNames', 'DurationFormat']) {
                T('ctor:' + n, () => new Intl[n](bad));
                T('call:' + n, () => Intl[n](bad));
            }
            T('bigint', () => (1n).toLocaleString(bad));
            T('date', () => new Date(0).toLocaleString(bad));
            T('dateD', () => new Date(0).toLocaleDateString(bad));
            T('dateT', () => new Date(0).toLocaleTimeString(bad));
            T('array', () => [1].toLocaleString(bad));
            T('typed', () => new Uint8Array(1).toLocaleString(bad));
            T('lcl', () => 'a'.toLocaleLowerCase(bad));
            T('lcu', () => 'a'.toLocaleUpperCase(bad));
            const thrower = { get length() { throw new Error('from getter'); } };
            T('getterThrow', () => new Intl.NumberFormat(thrower));
            const nestedErr = { length: 1, get 0() { return new Error('inner-created'); } };
            T('innerCreated', () => { new Intl.NumberFormat(nestedErr); return 'ok'; });
            const holder = {};
            const cb = { length: 1, get 0() { Error.captureStackTrace(holder); return 'de-DE'; } };
            T('cstInCallback', () => new Intl.NumberFormat(cb).resolvedOptions().locale);
            T('cstHolder', () => holder.stack);
            T('cstDirect', () => { const h = {}; Error.captureStackTrace(h); return h.stack; });
            T('cstBad', () => Error.captureStackTrace(1));
            const L = Error.stackTraceLimit;
            Error.stackTraceLimit = 0; T('limit0', () => new Intl.NumberFormat(bad));
            Error.stackTraceLimit = 1; T('limit1', () => new Intl.NumberFormat(bad));
            Error.stackTraceLimit = 2; T('limit2', () => new Intl.NumberFormat(bad));
            Error.stackTraceLimit = L;
            const P = Error.prepareStackTrace;
            Error.prepareStackTrace = (e, sites) => 'PREP[' + sites.map((s) => s.getFunctionName() + '@' + s.getFileName()).join(';') + ']';
            T('prepNf', () => new Intl.NumberFormat(bad));
            T('prepDirect', () => new Error('d').stack);
            Error.prepareStackTrace = P;
            T('afterLimit', () => new Intl.NumberFormat(bad));
            await risuai.report({ out, loc: new Intl.DateTimeFormat().resolvedOptions().locale });
        `
        const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const native = await runWith(launcher, STACK_PROBE, undefined)
        const wrapped = await runWith(launcher, STACK_PROBE, { screenWidth: 1, screenHeight: 1, language: lang, timeZone })
        // 감싸졌는지 확인한다(받은 언어가 기본 로캘이 되어야 감싼 것이 쓰인 것이다)
        expect(wrapped.args[0].loc).toBe(new Intl.DateTimeFormat(lang).resolvedOptions().locale)
        expect(Object.keys(native.args[0].out).length).toBe(41)
        expect(wrapped.args[0].out).toEqual(native.args[0].out)
    }, 60000)
})

async function runWith(
    launcher: ReturnType<typeof createNodePluginSandboxLauncher>,
    code: string,
    clientInfo: { screenWidth: number; screenHeight: number; language: string; languages?: string[]; timeZone: string; userAgent?: string } | undefined,
): Promise<{ h: ReturnType<typeof start>; args: any[] }> {
    const h = start(code, (m, s) => {
        if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
    }, {
        launch: (options) => launcher.launch({ ...options, clientInfo }),
    })
    await h.until(() => reports(h).length >= 1, 20000)
    return { h, args: reports(h)[0].args as any[] }
}

describe('sandboxEngine: clientInitOf', () => {
    it('자식에게 줄 브라우저 값만 골라 낸다(시간대 이름, 언어 태그, User-Agent 가 모양이 맞을 때만)', () => {
        const base = { screenWidth: 1, screenHeight: 1 }
        expect(clientInitOf(undefined)).toBeUndefined()
        expect(clientInitOf({ ...base, language: 'ko-KR', timeZone: 'Asia/Seoul', userAgent: 'Mozilla/5.0 (X11)' })).toEqual({ language: 'ko-KR', timeZone: 'Asia/Seoul', userAgent: 'Mozilla/5.0 (X11)' })
        expect(clientInitOf({ ...base, language: 'zh-Hant-TW', timeZone: 'UTC' })).toEqual({ language: 'zh-Hant-TW', timeZone: 'UTC' })
        expect(clientInitOf({ ...base, language: 'de-DE', languages: ['de-DE', 'en-US', 'bad_tag'], timeZone: 'UTC' })).toEqual({ language: 'de-DE', languages: ['de-DE', 'en-US'], timeZone: 'UTC' })
        expect(clientInitOf({ ...base, language: 'de-DE', languages: [], timeZone: 'UTC' })).toEqual({ language: 'de-DE', timeZone: 'UTC' })
        expect(clientInitOf({ ...base, language: 'ko_KR', timeZone: 'Not/AZone' })).toEqual({})
        expect(clientInitOf({ ...base, language: 'en; x', timeZone: '../../etc', userAgent: 'a' + String.fromCharCode(10) + 'b' })).toEqual({})
        expect(clientInitOf({ ...base, language: 'en-US', timeZone: 'America/Argentina/Buenos_Aires', userAgent: 'x'.repeat(1025) })).toEqual({ language: 'en-US', timeZone: 'America/Argentina/Buenos_Aires' })
    })
})

// 처리되지 않은 프라미스 거부는 엔진이 알려 준다. 오류 기록이 남고 샌드박스는 산다(원본 iframe 은 브라우저 콘솔에 'Uncaught (in promise)' 를 남긴다).
describe('sandboxEngine: 처리되지 않은 프라미스 거부', () => {
    it('기록이 남고 샌드박스는 산다', async () => {
        const { h } = await runPlugin(`
            Promise.reject(new Error('unhandled-x'));
            (async () => { throw new TypeError('async-y') })();
            await new Promise((r) => setTimeout(r, 200));
            await risuai.report(1);
        `)
        await new Promise((r) => setTimeout(r, 300))
        const seen = h.logs.filter(([l, args]) => l === 'error' && args.some((a) => a.includes('unhandled-x') || a.includes('async-y')))
        expect(seen.length).toBe(2)
        expect(h.exits).toEqual([])
    }, 30000)
})
