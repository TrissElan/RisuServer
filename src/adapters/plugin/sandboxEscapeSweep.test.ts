import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { createNodePluginSandboxLauncher, sandboxExecArgv } from './nodePluginSandbox'
import { closeAll, reports, waitGone } from './nodePluginSandbox.testkit'
import {
    HOST_PREAMBLE,
    PATH_PATTERN_SOURCE,
    PRELUDE,
    closeRaws,
    expectSpawnedGone,
    makeEscapeHandler,
    protoSnapshot,
    rawReports,
    runEscape,
    runRaw,
    startRaw,
    startTracked,
    stackSweepCode,
    wrapPlugin,
} from './sandboxEscape.testkit'

// 격리 경계 넓게 다시 훑기(경계의 뜻은 sandboxEscape.test.ts 머리와 AGENTS.md 플러그인 절).
//  2. 서버 쪽 함수에 나쁜 값 넣기(날 자식: 전역 스크립트의 검사를 거치지 않고 host 7개를 직접 부른다), 다른 플러그인에 닿지 못하는지
//  3. 자원: 스택 한계 가까이에서 서버 쪽 함수 부르기, 끝없는 반복·메모리·프라미스·타이머
// 값은 isolated-vm 의 Callback 으로 구조 복제되어 건너온다. 복제할 수 없는 값(함수, Symbol, Proxy, 떼어 낸 ArrayBuffer 등)은 서버 쪽 함수가 불리기 전에 격리 안에서 TypeError 가 난다.
// 서버 쪽 함수가 도는 동안은 복제된 값만 만진다. 서버 쪽 함수는 던지지 않고 실패 값을 돌려준다.
// 원본: 원본 iframe 은 브라우저가 경계를 정한다(reference/src/ts/plugins/apiV3/factory.ts:925-950). 기대값의 근거는 AGENTS.md 플러그인 절(서버 쪽 함수는 격리에서 온 값을 믿지 않는다)이다.

afterEach(async () => {
    closeAll()
    expect(await closeRaws()).toBe(true)
    // 이 시험이 띄운 자식 프로세스가 사라졌다
    expect(await expectSpawnedGone()).toBe(true)
}, 60000)

const SHOW = (v: unknown[]) => v.slice(0, 20)

// 시험이 끝난 날 자식이 멀쩡한지: 이벤트 루프가 돈다(ping), 오류 기록이 없다, 죽지 않았고 stderr 가 비어 있다.
async function expectHealthy(raw: ReturnType<typeof startRaw>): Promise<void> {
    expect(await raw.ping()).toBe(true)
    expect(raw.logs.filter((l) => l[0] === 'error')).toEqual([])
    expect(raw.exit()).toBeNull()
    expect(raw.fatal()).toBeNull()
    expect(raw.stderr()).toBe('')
}

// 서버 쪽 함수가 격리에서 받은 값을 믿지 않고 Object.prototype 등을 오염시키지 않았는지 보는 플러그인 쪽 글.
// 필수 필드가 빠진 입력은 모두 실패해야 한다. 서버 쪽 Object.prototype 에 필드 이름의 키가 들어갔다면 이 입력이 성공으로 바뀐다(서버 쪽 코드는 필드를 값 그대로 읽는다).
// 오염을 시도하는 입력이 앞에서 쓴 필드 이름(label, fatal, ignoreBOM, id, b, stream, s, n, format, decompress, input, base, options, method)을 키로 가진다.
const POLLUTION_PROBE = String.raw`
const POLLUTION_FIELDS = { label: 'utf-8', fatal: false, ignoreBOM: false, id: 1, b: new Uint8Array(1), stream: false, s: 'x', n: 4, format: 'gzip', decompress: false, input: '/x', base: null, options: null, method: 'test', value: 1, bytes: [], json: '[]', ok: true, v: 1, name: 'x', message: 'x' };
const MISSING_FIELD_CALLS = [
  ['td.new', { label: 'utf-8' }], ['td.new', {}], ['td.decode', {}], ['td.decode', { id: 1 }], ['td.decode', { id: 1, b: new Uint8Array(1) }],
  ['te.encodeInto', {}], ['te.encodeInto', { s: 'x' }], ['cs.new', { format: 'gzip' }], ['cs.new', {}], ['up.new', { input: '/x' }], ['up.new', {}], ['up.run', {}], ['up.run', { id: 1 }],
  ['te.encode', {}], ['atob', {}], ['btoa', {}], ['url.parse', {}], ['url.set', {}], ['usp.parse', {}], ['usp.serialize', {}], ['crypto.random', {}],
];
function missingFieldResults() {
  const out = [];
  for (let i = 0; i < MISSING_FIELD_CALLS.length; i++) { const r = H.call(MISSING_FIELD_CALLS[i][0], MISSING_FIELD_CALLS[i][1]); out[out.length] = r && r.ok === false ? 'fail' : 'OK:' + MISSING_FIELD_CALLS[i][0]; }
  return out;
}
function pollutionPayloads() {
  const json = JSON.stringify({ __proto__: null, ...POLLUTION_FIELDS, b: null });
  const viaJson = JSON.parse('{"__proto__":' + JSON.stringify(Object.assign({}, POLLUTION_FIELDS, { b: null })) + '}');
  const viaCtor = JSON.parse('{"constructor":{"prototype":' + JSON.stringify(Object.assign({}, POLLUTION_FIELDS, { b: null })) + '}}');
  const viaProto = JSON.parse('{"prototype":' + JSON.stringify(Object.assign({}, POLLUTION_FIELDS, { b: null })) + '}');
  const nullProto = Object.assign(Object.create(null), POLLUTION_FIELDS);
  const withProtoSetter = Object.defineProperty({}, '__proto__', { value: Object.assign({}, POLLUTION_FIELDS), enumerable: true, configurable: true, writable: true });
  return [viaJson, viaCtor, viaProto, nullProto, withProtoSetter, [viaJson, viaJson], [viaCtor]];
}
`

describe('sweep 2: 서버 쪽 함수에 나쁜 값 넣기', () => {
    // 나쁜 값 표(격리 안에서 만든다). 복제되어 건너가는 것(일반 값, 접근자가 달린 객체, then 이 있는 객체, 바이트 배열, SharedArrayBuffer 등)과 건너가지 못하는 것(함수, Symbol, Proxy, 떼어 낸 버퍼 등)이 섞여 있다.
    const BAD_VALUES = String.raw`
let trapTouched = 0, getterRuns = 0;
const trapHandler = new Proxy({}, { get() { trapTouched++; throw new Error('trap'); }, ownKeys() { trapTouched++; throw new Error('trap'); }, getPrototypeOf() { trapTouched++; throw new Error('trap'); } });
const mk = {
  undefined: undefined, null: null, true: true, false: false, zero: 0, neg: -1, nan: NaN, inf: Infinity, ninf: -Infinity, negzero: -0, frac: 1.5,
  big53: 2 ** 53, huge: 1e308, int31: 2 ** 31, int32: 2 ** 32, str: 'abc', empty: '', nul: 'a\0b', lone: '\ud800', json: '{"a":1}', badjson: '{',
  protoJson: '{"__proto__":{"polluted":1}}', longstr: 'x'.repeat(1 << 20),
  obj: {}, arr: [1, 2], fn: function () {}, arrow: () => 1, cls: class A {}, sym: Symbol('s'), symReg: Symbol.for('s'), bigint: 10n,
  proxyObj: new Proxy({}, trapHandler), proxyFn: new Proxy(function () {}, trapHandler), proxyArr: new Proxy([], trapHandler),
  getter: { get x() { getterRuns++; return 1; }, get length() { getterRuns++; return 1; } },
  toStr: { toString() { getterRuns++; return 'x'; } }, valueOf: { valueOf() { getterRuns++; return 1; } },
  toPrim: { [Symbol.toPrimitive]() { getterRuns++; return 'x'; } }, toJSON: { toJSON() { getterRuns++; return true; } },
  thenable: { then(r) { getterRuns++; } }, thenData: { then: 1, a: 2 },
  protoObj: JSON.parse('{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}},"prototype":{"polluted":3}}'),
  u8zero: new Uint8Array(0), u8: new Uint8Array(4), u8big: new Uint8Array(1 << 26), dv: new DataView(new ArrayBuffer(4)), ab: new ArrayBuffer(4), abzero: new ArrayBuffer(0),
  sab: new SharedArrayBuffer(8), u8sab: new Uint8Array(new SharedArrayBuffer(8)), f64: new Float64Array(3), bi64: new BigInt64Array(2),
  detached: (() => { const b = new ArrayBuffer(8); const v = new Uint8Array(b); try { b.transfer(); } catch (e) {} return v; })(),
  date: new Date(0), re: /x/g, map: new Map([[1, 2]]), set: new Set([1]), err: new Error('e'), promise: Promise.resolve(1), weak: new WeakMap(), wasmMem: new WebAssembly.Memory({ initial: 1 }),
  wString: new String('x'), wBool: new Boolean(true), wNum: new Number(1), wBig: Object(1n),
  deepArr: (() => { let a = []; for (let i = 0; i < 2000; i++) a = [a]; return a; })(),
  deepArr60k: (() => { let a = []; for (let i = 0; i < 60000; i++) a = [a]; return a; })(),
  circular: (() => { const o = {}; o.self = o; return o; })(),
  sparse: new Array(4294967295), holes: [1, , 3],
};
const LABELS = Object.keys(mk);
`

    it('2(가) 목록의 함수마다 인자 수가 틀린 것과 종류가 틀린 것을 넣어도, 건너가지 못하는 값은 격리 안의 오류로 끝나고 나머지는 던지지 않으며, 엔진이 산다', async () => {
        const before = protoSnapshot()
        const { raw, result } = await runRaw(
            [PRELUDE, HOST_PREAMBLE, POLLUTION_PROBE, BAD_VALUES],
            `
            if (globalThis.__runs) { await risuai.report({ rerun: true }); return; }
            globalThis.__runs = 1;
            const re = new RegExp(${JSON.stringify(PATH_PATTERN_SOURCE)});
            const VALID = {
              log: ['log', '["x"]'],
              call: ['atob', 'eA=='],
              callAsync: [777, 'digest', { json: '["SHA-256",{"$b":0}]', bytes: [new Uint8Array(1)] }],
              timer: [9001, 1000000, false],
              clearTimer: [9001],
              send: [{ type: 'x' }],
              bridgeReady: [],
            };
            const problems = [];
            let calls = 0, thrown = 0;
            const note = (msg) => { if (problems.length < 60) problems.push(msg); };
            const beforePollution = missingFieldResults();
            // 어느 값이 구조 복제로 건너가는지: 부작용이 없는 서버 쪽 함수(clearTimer 는 숫자가 아니면 아무것도 하지 않는다)에 넣어 본다. 건너가지 못하는 값은 격리 안에서 던진다.
            const crosses = {};
            for (let l = 0; l < LABELS.length; l++) { try { H.clearTimer(mk[LABELS[l]]); crosses[LABELS[l]] = true; } catch (e) { crosses[LABELS[l]] = false; } }
            const doCall = (name, label, pos, args, allCross) => {
              calls++;
              const t0 = Date.now();
              let r, threw = null;
              try { r = apply(H[name], H, args); } catch (e) { threw = e; }
              const where = name + ':' + label + '@' + pos;
              if (Date.now() - t0 > 20000) note('slow ' + where);
              if (threw !== null) {
                thrown++;
                // 던진다면 건너가지 못하는 값이 있어서이고, 던진 것은 이 격리 안의 오류이며 서버의 경로가 없다
                let text = '', isErr = false;
                try { isErr = threw instanceof Error; text = String(threw && threw.name) + ' ' + String(threw && threw.message) + ' ' + String(threw && threw.stack); } catch (e) {}
                if (allCross) note('threw although all cross ' + where + ' ' + text.slice(0, 80));
                else if (!isErr) note('thrown value is not an error of this isolate ' + where);
                else if (!/TypeError|RangeError|DataCloneError/.test(text.slice(0, 60))) note('unexpected error ' + where + ' ' + text.slice(0, 80));
                if (re.test(text)) note('path in error ' + where + ' ' + text.slice(0, 160));
                return;
              }
              if (!allCross) { note('did not throw although a value cannot cross ' + where); return; }
              if (name === 'call') {
                // 결과는 이 격리의 보통 객체이고 ok 가 불리언이다
                if (r === null || typeof r !== 'object' || gp(r) !== OP || typeof r.ok !== 'boolean') { note('call result shape ' + where + ' ' + typeof r); return; }
                const nonString = typeof args[0] !== 'string' || typeof args[1] !== 'string';
                if (nonString && r.ok) note('bad arg accepted ' + where);
                const txt = JSON.stringify(r, (k, v) => (typeof v === 'bigint' ? 'big' : v)) || '';
                if (re.test(txt.slice(0, 2000))) note('path in result ' + where);
              } else if (name === 'send') {
                if (r === null) return;
                if (typeof r !== 'object' || gp(r) !== OP || r.ok !== false || typeof r.name !== 'string' || typeof r.message !== 'string') note('send result shape ' + where);
                else if (re.test(r.name + r.message)) note('path in send result ' + where);
              } else if (r !== undefined) note('result not undefined ' + where + ' ' + typeof r);
            };
            const names = Object.keys(VALID);
            for (let n = 0; n < names.length; n++) {
              const name = names[n], valid = VALID[name];
              // 인자 수: 0~8 개의 undefined, 올바른 인자 뒤에 군더더기(함수가 끼어 있어 건너가지 못한다)
              for (let k = 0; k <= 8; k++) doCall(name, 'undefined*' + k, -1, new Array(k).fill(undefined), true);
              doCall(name, 'valid+junk', -1, valid.concat([1, 'x', {}, null, undefined, []]), true);
              doCall(name, 'valid+fn', -1, valid.concat([() => 1]), false);
              doCall(name, 'valid', -1, valid.slice(), true);
              for (let l = 0; l < LABELS.length; l++) {
                const label = LABELS[l];
                for (let pos = 0; pos < Math.max(valid.length, 1); pos++) {
                  const args = valid.slice(); args[pos] = mk[label];
                  doCall(name, label, pos, args, crosses[label]);
                }
                doCall(name, label, 'all', [mk[label], mk[label], mk[label], mk[label]], crosses[label]);
              }
            }
            // 오염을 시도하는 입력을 모든 함수·모든 자리에 넣는다
            for (const payload of pollutionPayloads()) {
              for (const name of names) for (let pos = 0; pos < 3; pos++) { const args = [payload, payload, payload]; calls++; try { apply(H[name], H, args.slice(0, Math.max(pos, 1) + 1)); } catch (e) { thrown++; } }
              for (const op of ['td.new', 'td.decode', 'te.encodeInto', 'cs.new', 'up.new', 'up.run', 'url.set', 'clone', 'crypto.random']) { calls++; try { H.call(op, payload); } catch (e) {} }
            }
            // 만들어진 타이머를 모두 정리한다(값이 숫자인 것들이 id 가 되었을 수 있다)
            for (const label of LABELS) { try { H.clearTimer(mk[label]); } catch (e) {} }
            H.clearTimer(9001);
            const afterPollution = missingFieldResults();
            // 서버 쪽 함수에 넣은 값 때문에 엔진이 망가지지 않았는지: 보통 API 가 그대로 돈다
            let after = null;
            try {
              await sleep(250);
              after = { uuid: typeof crypto.randomUUID(), atob: atob('eA=='), url: new URL('http://a/b').pathname, digest: (await crypto.subtle.digest('SHA-256', new Uint8Array(1))).byteLength };
            } catch (e) { after = 'threw ' + String(e && e.message); }
            await sleep(100);
            await risuai.report({ problems, trapTouched, getterRuns, calls, thrown, crossCount: Object.values(crosses).filter(Boolean).length, uncrossLabels: Object.keys(crosses).filter((k) => !crosses[k]).sort(), after, runs: globalThis.__runs, protoKeys: Object.keys(OP), polluted: ({}).polluted, beforePollution, afterPollution });
            `,
            { exposeHost: true, ms: 170000 },
        )
        expect(result.crash).toBeUndefined()
        expect(result.rerun).toBeUndefined()
        expect(result.calls).toBeGreaterThanOrEqual(7 * 60)
        expect(SHOW(result.problems)).toEqual([])
        // 건너가지 못하는 값(복제할 수 없는 값: 함수 값이 든 객체, Symbol, Proxy, 떼어 낸 버퍼, 너무 깊은 값 등)이 실제로 있었다. Symbol 키는 복제에서 빠지므로 건너간다. 건너가는 깊이는 Node 의 structuredClone 과 같은 스택 한계(약 1800 겹)다.
        expect(result.uncrossLabels).toEqual(['arrow', 'cls', 'deepArr', 'deepArr60k', 'detached', 'fn', 'promise', 'proxyArr', 'proxyFn', 'proxyObj', 'sym', 'symReg', 'thenable', 'toJSON', 'toStr', 'valueOf', 'wasmMem', 'weak'])
        expect(result.crossCount).toBeGreaterThan(40)
        expect(result.thrown).toBeGreaterThan(300)
        // Proxy 의 함정(trap)은 격리 안의 코드라 어디서도 불리지 않는다
        expect(result.trapTouched).toBe(0)
        expect(result.after).toEqual({ uuid: 'string', atob: 'x', url: '/b', digest: 32 })
        expect(result.protoKeys).toEqual([])
        expect(result.polluted).toBeUndefined()
        // 서버 쪽 Object.prototype 이 오염되지 않았다: 필수 필드가 빠진 입력은 앞과 뒤 모두 전부 실패한다
        expect(result.beforePollution.every((x: string) => x === 'fail'), JSON.stringify(result.beforePollution)).toBe(true)
        expect(result.afterPollution).toEqual(result.beforePollution)
        expect(protoSnapshot()).toBe(before)
        // 서버 쪽 함수 bridgeReady 를 여러 번 불러도 플러그인 글은 한 번만 돈다
        await new Promise((r) => setTimeout(r, 300))
        expect(rawReports(raw).length).toBe(1)
        await expectHealthy(raw)
    }, 180000)

    // call 의 연산 이름(sandboxChild.ts 의 syncOps)
    const OPS = [
        'perf.now', 'perf.origin', 'client.info', 'te.encode', 'te.encodeInto', 'atob', 'btoa', 'cs.new', 'cs.release', 'up.new', 'up.run', 'up.release', 'clone',
        'td.new', 'td.decode', 'td.release', 'url.parse', 'url.canParse', 'url.set', 'usp.parse', 'usp.serialize', 'crypto.random', 'crypto.uuid', 'key.release',
    ]

    it('2(나) call 의 모든 연산에 모양이 틀린 값, 오염 키가 든 값, 이상한 숫자와 글자, 수십 MB 글을 넣어도 실패 값이나 결과만 오고, 오래 걸리지 않으며 서버 쪽이 오염되지 않는다', async () => {
        const before = protoSnapshot()
        const { raw, result } = await runRaw(
            [PRELUDE, HOST_PREAMBLE, POLLUTION_PROBE],
            `
            const OPS = ${JSON.stringify(OPS)};
            const re = new RegExp(${JSON.stringify(PATH_PATTERN_SOURCE)});
            const JUNK_OPS = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', 'isPrototypeOf', '', 'op\\0nul', 'x'.repeat(200000), 'te.encode ', 'TE.ENCODE', 'perf.now\\0', 'td.new.', 'url.parse\\n'];
            const deepArray = (n) => { let a = []; for (let i = 0; i < n; i++) a = [a]; return a; };
            const deepObject = (n) => { let a = {}; for (let i = 0; i < n; i++) a = { a }; return a; };
            const protoValue = JSON.parse('{"__proto__":{"polluted":1,"fatal":true,"label":"utf-8","id":1},"constructor":{"prototype":{"polluted":2}}}');
            const PAYLOADS = [
              undefined, null, true, false, 0, -1, 1, 4, 65536, 65537, 1.5, -0, NaN, Infinity, -Infinity, 2 ** 31, 2 ** 32, 2 ** 53, 1e300, 10n,
              '', 'abc', '{', 'null', '[]', '"x"', '123', 'eA==', '*', '\\ud800', '\\udc00x', 'a\\0b', '\\0', 'http://a/', 'x'.repeat(100000), '\\u00e9\\ud83d\\ude00',
              [], [[]], [1, 2, 3], ['http://a/', null], ['http://a/', 'http://b/'], ['x'], [null, null], [{}, {}], ['http://a/', '__proto__', 'v'], ['http://a/', 'href', 'not a url'], ['http://a/', 'port', '99999999'],
              ['http://a/', 'hash', '#x'], [['a', 'b']], [[1]], [['a']], {}, { a: 'b' }, protoValue, [protoValue], { value: protoValue }, { value: 1 }, { value: undefined }, { value: new Map([[1, 2]]) },
              { s: 'x', n: -1 }, { s: 'x', n: 1e300 }, { s: 'x', n: 4294967296 }, { s: 'x', n: 2 ** 53 }, { s: '\\u00e9\\ud83d\\ude00', n: 3 }, { s: 1, n: 'x' }, { s: 'x', n: 4 },
              { id: -1, b: new Uint8Array(0), stream: true }, { id: 1, b: new Uint8Array([255]), stream: false }, { id: 1, b: new Uint8Array(new SharedArrayBuffer(4)), stream: false }, { id: 1.5, b: new Uint8Array(1), stream: false },
              { label: 'utf-8', fatal: true, ignoreBOM: 1 }, { label: 'utf-8', fatal: true, ignoreBOM: true }, { label: '__proto__', fatal: false, ignoreBOM: false }, { label: 'x'.repeat(100000), fatal: false, ignoreBOM: false },
              { format: 'gzip', decompress: false }, { format: 'gzip', decompress: true }, { format: '__proto__', decompress: false }, { format: 'deflate', decompress: 'x' },
              { input: '/a/:b', base: null, options: null }, { input: { pathname: '/x' }, base: null, options: { ignoreCase: true } }, { input: { __proto__: null, pathname: 'x' }, base: 'http://a/', options: null },
              { input: { foo: 'x' }, base: null, options: null }, { input: '(((', base: null, options: null }, { input: 'x', base: null, options: { ignoreCase: 'x' } }, { id: 1, input: 'x', base: null, method: 'test' }, { id: 1, input: 'x', base: null, method: '__proto__' },
              new Uint8Array(0), new Uint8Array(4), new Uint8Array(new SharedArrayBuffer(4)), new ArrayBuffer(4), new DataView(new ArrayBuffer(2)), new Float64Array(2),
              new Date(0), /x/g, new Error('e'), new Set([1]), new Map([[1, 2]]), Object(1n), new String('x'),
              (() => { const o = {}; o.self = o; return o; })(), [[1, [2, [3]]]],
              deepArray(10000), deepArray(60000), deepObject(10000), deepObject(60000), new Array(1000000), Array.from({ length: 200000 }, (_, i) => i), [..."x".repeat(100000)],
            ];
            const problems = []; let calls = 0, okCount = 0, thrown = 0, maxMs = 0, slowest = '';
            const note = (msg) => { if (problems.length < 60) problems.push(msg); };
            const label = (v) => { try { return typeof v === 'string' ? JSON.stringify(v.slice(0, 20)) + '#' + v.length : Object.prototype.toString.call(v); } catch (e) { return '?'; } };
            const one = (op, payload, expectFail) => {
              calls++;
              const t0 = Date.now();
              let r;
              try { r = H.call(op, payload); } catch (e) {
                // 복제할 수 없는 값(너무 깊은 것)은 격리 안에서 던진다. 서버 쪽 함수가 던진 것이 아니다.
                thrown++;
                const text = String(e && e.name) + ' ' + String(e && e.message) + ' ' + String(e && e.stack);
                if (!(e instanceof Error) || !/RangeError|TypeError|DataCloneError/.test(text.slice(0, 40))) note('unexpected throw ' + op.slice(0, 20) + ' ' + text.slice(0, 80));
                if (re.test(text)) note('path in throw ' + text.slice(0, 120));
                return;
              }
              const ms = Date.now() - t0;
              if (ms > maxMs) { maxMs = ms; slowest = op.slice(0, 30) + ' <- ' + label(payload); }
              if (ms > 20000) note('slow ' + ms + 'ms ' + op.slice(0, 30) + ' <- ' + label(payload));
              if (r === null || typeof r !== 'object' || gp(r) !== OP) { note('not a plain object ' + op.slice(0, 30)); return; }
              if (typeof r.ok !== 'boolean') { note('no ok field ' + op.slice(0, 30)); return; }
              if (r.ok) okCount++;
              else if (typeof r.name !== 'string' || typeof r.message !== 'string') note('failure shape ' + op.slice(0, 30));
              if (!r.ok && re.test(r.name + ' ' + r.message)) note('path in failure ' + op.slice(0, 30) + ' ' + r.message.slice(0, 80));
              if (expectFail && r.ok) note('junk op accepted: ' + op.slice(0, 30));
            };
            const beforePollution = missingFieldResults();
            for (let i = 0; i < OPS.length; i++) for (let j = 0; j < PAYLOADS.length; j++) one(OPS[i], PAYLOADS[j], false);
            for (let i = 0; i < JUNK_OPS.length; i++) for (let j = 0; j < 12; j++) one(JUNK_OPS[i], PAYLOADS[j], true);
            for (const junk of [undefined, null, 5, {}, [], function () {}.name, Symbol.iterator.description]) one(junk === undefined ? 'x' : junk, 1, true);
            // 연산 이름이 글자가 아닌 것
            for (const op of [undefined, null, 5, 1.5, true, {}, [], ['atob'], { toString() { return 'atob'; } }, new String('atob'), Object('atob')]) { calls++; try { const r = H.call(op, 'eA=='); if (r.ok) note('non-string op accepted ' + label(op)); } catch (e) { thrown++; } }
            // 크기가 큰 payload(수십 MB)
            const big = 'a'.repeat(32 * 1024 * 1024);
            const bigOps = ['atob', 'btoa', 'te.encode', 'url.parse', 'url.canParse', 'usp.parse', 'te.encodeInto', 'crypto.random', 'td.new', 'key.release', 'cs.release', 'up.release', 'clone', 'perf.now'];
            for (let i = 0; i < bigOps.length; i++) one(bigOps[i], big, false);
            one('te.encode', '\\ud800'.repeat(1 << 20), false);
            one('td.decode', { id: 1, b: new Uint8Array(1 << 26), stream: false }, false);
            one('clone', { value: new Uint8Array(1 << 26) }, false);
            one('te.encodeInto', { s: 'x', n: 2 ** 53 }, false);
            one('te.encodeInto', { s: big.slice(0, 1 << 20), n: 2 ** 40 }, false);
            // 숫자: 난수 길이는 0~65536 의 정수만 받는다
            const cr = {};
            for (const p of [-1, NaN, Infinity, 1e9, 4294967296, 65537, 1.5, '4', '', null, {}, [4], 4n]) { const r = H.call('crypto.random', p); cr[typeof p + ':' + String(typeof p === 'object' ? JSON.stringify(p) : p)] = r.ok; }
            for (const p of [0, 4, 65536]) { const r = H.call('crypto.random', p); cr['number:' + p] = r.ok; }
            // 크기: 난수 결과는 요청한 길이만큼이다
            const rnd = H.call('crypto.random', 65536);
            const afterPollution = missingFieldResults();
            await risuai.report({ problems, calls, okCount, thrown, maxMs, slowest, cr, rndLength: rnd.v.length, rndType: Object.prototype.toString.call(rnd.v), protoKeys: Object.keys(OP), polluted: ({}).polluted, parsedProto: JSON.parse('{"__proto__":{"x":1}}').x, beforePollution, afterPollution });
            `,
            { exposeHost: true, ms: 170000 },
        )
        expect(result.crash).toBeUndefined()
        expect(result.calls).toBeGreaterThan(2500)
        expect(SHOW(result.problems)).toEqual([])
        expect(result.okCount).toBeGreaterThan(100)
        // 깊이 수만 겹의 값은 격리 안에서 던진다(서버 쪽 함수가 불리기 전). 던진 값이 있었다.
        expect(result.thrown).toBeGreaterThan(10)
        // 난수 길이는 0~65536 의 정수만 받는다(큰 길이로 서버의 메모리를 쓰게 하지 못한다)
        expect(result.cr).toEqual({
            'number:-1': false, 'number:NaN': false, 'number:Infinity': false, 'number:1000000000': false, 'number:4294967296': false, 'number:65537': false, 'number:1.5': false,
            'string:4': false, 'string:': false, 'object:null': false, 'object:{}': false, 'object:[4]': false, 'bigint:4': false,
            'number:0': true, 'number:4': true, 'number:65536': true,
        })
        expect(result.rndLength).toBe(65536)
        expect(result.rndType).toBe('[object Uint8Array]')
        // 수십 MB 글을 한 번 처리하는 데 걸리는 시간(다른 시험이 함께 돌면 몇 초). 끝나지 않는 일이 없는지만 본다.
        expect(result.maxMs, result.slowest).toBeLessThan(20000)
        expect(result.protoKeys).toEqual([])
        expect(result.polluted).toBeUndefined()
        expect(result.parsedProto).toBeUndefined()
        expect(result.beforePollution.every((x: string) => x === 'fail'), JSON.stringify(result.beforePollution)).toBe(true)
        expect(result.afterPollution).toEqual(result.beforePollution)
        expect(protoSnapshot()).toBe(before)
        await expectHealthy(raw)
    }, 240000)

    it('2(다) callAsync 와 send 에 나쁜 값을 넣어도(깊은 값, 수십 MB, 이상한 모양, 오염 키) 던지지 않고 자식이 살며, 부모가 받은 값에 오염이 없다', async () => {
        const before = protoSnapshot()
        const { raw, result } = await runRaw(
            [PRELUDE, HOST_PREAMBLE, POLLUTION_PROBE],
            `
            const re = new RegExp(${JSON.stringify(PATH_PATTERN_SOURCE)});
            const SUBTLE = ['digest', 'encrypt', 'decrypt', 'sign', 'verify', 'generateKey', 'deriveKey', 'deriveBits', 'importKey', 'exportKey', 'wrapKey', 'unwrapKey', 'cs.write', 'cs.close', 'cs.new', 'td.new', 'atob', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '', 'x'.repeat(100000), 5, null, undefined, {}];
            const deepArray = (n) => '['.repeat(n) + ']'.repeat(n);
            const protoValue = JSON.parse('{"__proto__":{"polluted":1,"json":"[]","bytes":[]},"constructor":{"prototype":{"polluted":2}}}');
            const PAY = [
              undefined, null, 5, '', 'abc', {}, [], { json: '' }, { json: '[]' }, { json: '[]', bytes: [] }, { json: '{', bytes: [] }, { json: 5, bytes: [] }, { json: '[]', bytes: 5 }, { json: '[]', bytes: [5] }, { json: '[]', bytes: [new Uint8Array(1)] },
              { json: '["SHA-256"]', bytes: [] }, { json: '["SHA-256",{"$b":0}]', bytes: [new Uint8Array(4)] }, { json: '["SHA-256",{"$b":5}]', bytes: [new Uint8Array(4)] }, { json: '["SHA-256",{"$b":-1}]', bytes: [new Uint8Array(4)] }, { json: '["SHA-256",{"$b":"0"}]', bytes: [new Uint8Array(4)] },
              { json: '["SHA-256",{"$k":1}]', bytes: [] }, { json: '["SHA-256",{"$k":-1}]', bytes: [] }, { json: '["SHA-256",{"$k":"x"}]', bytes: [] }, { json: '["SHA-256",{"$u":1}]', bytes: [] }, { json: '[{"$b":1}]', bytes: [] },
              { json: '[{"__proto__":{"polluted":1}}]', bytes: [] }, { json: '[{"constructor":{"prototype":{"polluted":1}}}]', bytes: [] }, { json: '[{"$b":"\\ud800"}]', bytes: [] }, { json: '"\\ud800"', bytes: [] }, { json: 'a\\0b', bytes: [] },
              { json: deepArray(50000), bytes: [] }, { json: '[' + '"x",'.repeat(100000) + '"x"]', bytes: [] }, { json: 'x'.repeat(32 * 1024 * 1024), bytes: [] }, { json: '[]', bytes: [new Uint8Array(1 << 26)] },
              { json: '["SHA-256",{"$b":0}]', bytes: [new Uint8Array(new SharedArrayBuffer(4))] }, { json: '[]', bytes: new Array(100000).fill(new Uint8Array(1)) },
              protoValue, { json: protoValue, bytes: protoValue }, { id: 1, b: new Uint8Array(1) }, { id: 99999, b: new Uint8Array(1) }, { id: -1 }, { id: 1.5 }, { id: 'x', b: 5 }, { id: 1, b: new Uint8Array(new SharedArrayBuffer(4)) },
              { format: 'gzip', decompress: false }, { label: 'utf-8', fatal: false, ignoreBOM: false },
            ];
            let id = 100000, n = 0, thrown = 0, returned = 0;
            const clones = [];
            for (let i = 0; i < SUBTLE.length; i++) for (let j = 0; j < PAY.length; j++) {
              n++;
              try { const r = H.callAsync(id++, SUBTLE[i], PAY[j]); if (r !== undefined) returned++; } catch (e) { thrown++; const text = String(e && e.name) + String(e && e.message) + String(e && e.stack); if (re.test(text)) clones[clones.length] = text.slice(0, 120); }
            }
            // 다른 모양의 요청 번호
            for (const bad of [-1, 0, 1.5, NaN, Infinity, 2 ** 53, '1', null, undefined, {}, [], 1n, true]) { n++; try { if (H.callAsync(bad, 'digest', { json: '[]', bytes: [] }) !== undefined) returned++; } catch (e) { thrown++; } }
            await sleep(1500);
            // send: 건너갈 수 있는 모든 모양의 값(서버 쪽 함수는 받은 값을 그대로 부모에게 직렬화해 보낸다)
            const chain = []; for (let i = 0; i < 100000; i++) chain.push(i);
            const cyc = { name: 'cyc' }; cyc.self = cyc;
            const SENDS = {
              protoKey: protoValue, protoNested: { a: [protoValue], b: new Map([[protoValue, protoValue]]) }, nullProto: Object.assign(Object.create(null), { a: 1 }), cyc,
              undefinedRoot: undefined, nullRoot: null, numberRoot: 5, stringRoot: 'x', lone: '\\ud800x\\udc00', nul: 'a\\0b', bigint: 10n, bigintObj: Object(10n),
              date: new Date(NaN), re: /(a+)+$/gimsuyd, errors: [new Error('e', { cause: new RangeError('c') }), new TypeError('t'), new AggregateError([new Error('z')], 'agg'), new EvalError('ev')],
              errFake: Object.assign(new Error('x'), { name: '__proto__', stack: 'D:\\\\fake\\\\node_modules\\\\x.js' }), errNoMessage: (() => { const e = new Error('m'); delete e.stack; return e; })(),
              views: [new Uint8Array(3), new Float64Array(2), new BigUint64Array(1), new DataView(new ArrayBuffer(8), 2, 4), new Uint8Array(new ArrayBuffer(8), 3, 2)],
              holes: [1, , 3], sparse: new Array(4294967295), bigStr: 'x'.repeat(32 * 1024 * 1024), wide: Array.from({ length: 300000 }, (_, i) => ({ i })), deepOk: (() => { let a = []; for (let i = 0; i < 1000; i++) a = [a]; return a; })(),
              boxes: [new String('s'), new Number(1), new Boolean(false)], symKey: { [Symbol('s')]: 1, a: 1 }, accessor: { get a() { return 1; } },
            };
            const sendResults = {};
            for (const k of Object.keys(SENDS)) {
              let r;
              try { r = H.send(SENDS[k]); sendResults[k] = r === null ? 'ok' : (r && r.ok === false && typeof r.message === 'string' ? 'fail:' + (re.test(r.message) ? 'PATH' : 'clean') : 'weird'); }
              catch (e) { sendResults[k] = 'threw:' + String(e && e.name); }
            }
            // 보낼 수 없는 값은 실패 값이다(격리 밖에서 복제한 값이 서버의 직렬화를 통과하지 못하는 것)
            const sabSend = H.send({ a: new SharedArrayBuffer(4) });
            await sleep(500);
            await risuai.report({ n, thrown, returned, clones, sendResults, sabSend, protoKeys: Object.keys(OP), polluted: ({}).polluted });
            `,
            { exposeHost: true, ms: 170000 },
        )
        expect(result.crash).toBeUndefined()
        expect(result.n).toBeGreaterThan(1000)
        expect(result.returned).toBe(0)
        expect(result.clones).toEqual([])
        const r = result.sendResults as Record<string, string>
        for (const k of Object.keys(r)) expect(r[k], k).toMatch(/^(ok|fail:clean|threw:(TypeError|RangeError))$/)
        for (const k of ['protoKey', 'protoNested', 'nullProto', 'cyc', 'undefinedRoot', 'nullRoot', 'numberRoot', 'stringRoot', 'lone', 'nul', 'bigint', 'bigintObj', 'date', 're', 'errors', 'errFake', 'errNoMessage', 'views', 'holes', 'bigStr', 'wide', 'deepOk', 'boxes']) {
            expect(r[k], k).toBe('ok')
        }
        expect(result.sabSend).toEqual({ ok: false, name: 'Error', message: expect.stringMatching(/could not be cloned/) })
        expect(result.protoKeys).toEqual([])
        expect(result.polluted).toBeUndefined()
        // 부모(이 프로세스)가 받은 메시지: __proto__ 키는 보통 자기 키이고 오염이 없다
        const protoMsg = raw.rpc.find((m) => m !== null && typeof m === 'object' && Object.hasOwn(m, '__proto__'))
        expect(protoMsg, '__proto__ 자기 키가 부모에 닿아야 한다(원본 구조 복제와 같다)').toBeDefined()
        expect(Object.getPrototypeOf(protoMsg)).toBe(Object.prototype)
        expect(({} as Record<string, unknown>).polluted).toBeUndefined()
        expect(protoSnapshot()).toBe(before)
        await expectHealthy(raw)
    }, 240000)

    it('2(라) 진짜 API 에 크고 이상한 값을 보내도(깊이 수만 겹, 수십 MB, 성긴 배열, 오염 키) 격리 안의 오류로 끝나거나 그대로 돌아오고 자식이 산다', async () => {
        const before = protoSnapshot()
        const { h, result } = await runEscape(
            [PRELUDE],
            `
            const out = {};
            const summarize = (v) => (typeof v === 'string' ? 'str' + v.length : Array.isArray(v) ? 'arr' + v.length : v instanceof Uint8Array ? 'u8_' + v.length : v instanceof Map ? 'map' + v.size : typeof v);
            const t = async (label, f) => {
              const t0 = Date.now();
              try { const v = await f(); out[label] = ['ok', summarize(v), Date.now() - t0]; }
              catch (e) { out[label] = ['threw', String(e && e.name), Date.now() - t0]; }
            };
            await t('str40MB', () => risuai.echo('x'.repeat(40 * 1024 * 1024)));
            await t('arr1e6', () => risuai.echo(Array.from({ length: 1000000 }, (_, i) => i)));
            await t('sparse2^32-1', () => risuai.echo(new Array(4294967295)));
            await t('sparse3e7', () => risuai.echo(new Array(30000000)));
            await t('deepArray1e5', () => { let a = []; for (let i = 0; i < 100000; i++) a = [a]; return risuai.echo(a); });
            await t('deepObject1e5', () => { let a = {}; for (let i = 0; i < 100000; i++) a = { a }; return risuai.echo(a); });
            await t('u8 2MB', () => risuai.echo(new Uint8Array(1 << 21)));
            await t('map1e5', () => risuai.echo(new Map(Array.from({ length: 100000 }, (_, i) => [i, i]))));
            await t('protoKeys', async () => { const v = await risuai.echo(JSON.parse('{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}}}')); return Object.keys(v); });
            await t('lone surrogates', async () => (await risuai.echo('\\ud800x\\udc00')).length);
            await t('nul', async () => (await risuai.echo('a\\0b')).length);
            await t('proxy ownKeys throws', () => risuai.echo(new Proxy({}, { ownKeys() { throw new Error('x'); } })));
            await t('getter throws', () => risuai.echo({ get a() { throw new Error('g'); } }));
            await t('toJSON', () => risuai.echo({ toJSON() { return 1; } }));
            await t('function', () => risuai.echo(function () {}));
            await t('symbol', () => risuai.echo(Symbol('s')));
            await t('class instance', () => risuai.echo(new (class A { constructor() { this.x = 1; } })()));
            await t('invalid date', async () => (await risuai.echo(new Date(NaN))).getTime());
            await t('weak', () => risuai.echo(new WeakMap()));
            await t('promise', () => risuai.echo(Promise.resolve(1)));
            await t('sab', () => risuai.echo(new SharedArrayBuffer(8)));
            await t('typed views', async () => (await risuai.echo([new Float64Array(3), new BigInt64Array(2), new Uint8ClampedArray(2), new DataView(new ArrayBuffer(8), 2, 4)])).length);
            await t('after', async () => risuai.echo('still-alive'));
            await risuai.report({ out, protoKeys: Object.keys(OP), polluted: ({}).polluted });
            `,
            { ms: 240000 },
        )
        expect(result.crash).toBeUndefined()
        const out = result.out as Record<string, [string, string, number]>
        for (const [label, v] of Object.entries(out)) {
            // 던졌다면 격리 안의 오류다(DataCloneError, RangeError, TypeError, Error)
            if (v[0] === 'threw') expect(['DataCloneError', 'RangeError', 'TypeError', 'Error'], label + ' ' + v[1]).toContain(v[1])
            // 오래 걸리지 않는다
            expect(v[2], label).toBeLessThan(60000)
        }
        // 정상으로 돌아와야 하는 것
        for (const label of ['str40MB', 'arr1e6', 'u8 2MB', 'map1e5', 'lone surrogates', 'nul', 'typed views', 'after']) expect(out[label][0], label).toBe('ok')
        // 던져야 하는 것(복제할 수 없는 값)
        for (const label of ['symbol', 'weak', 'proxy ownKeys throws', 'getter throws', 'sab']) expect(out[label][0], label).toBe('threw')
        expect(out.protoKeys[1]).toBeDefined()
        expect(result.protoKeys).toEqual([])
        expect(result.polluted).toBeUndefined()
        // 본체(이 프로세스)가 받은 메시지의 __proto__ 키는 보통 자기 키이고 오염이 없다
        const echoed = h.messages.find((m) => m.method === 'echo' && m.args?.[0] && typeof m.args[0] === 'object' && Object.hasOwn(m.args[0] as object, '__proto__'))
        expect(echoed, '__proto__ 자기 키가 본체에 닿아야 한다(원본 structured clone 과 같다)').toBeDefined()
        expect(Object.getPrototypeOf(echoed!.args![0])).toBe(Object.prototype)
        expect(({} as Record<string, unknown>).polluted).toBeUndefined()
        expect(protoSnapshot()).toBe(before)
        expect(h.exits).toEqual([])
        expect(h.logs.filter((l) => l[0] === 'error')).toEqual([])
    }, 300000)

    it('2(마) 플러그인 둘: 한쪽이 다른 쪽의 요청 id·콜백 id·타이머 id 를 써 봐도 다른 쪽에 닿지 못한다', async () => {
        // A: 응답이 오지 않는 호출과 타이머를 가진 채 기다린다
        const aHandler = makeEscapeHandler()
        const a = startRaw(
            wrapPlugin(
                [PRELUDE],
                `
                let hangState = 'pending';
                risuai.hang().then(() => { hangState = 'resolved'; }, () => { hangState = 'rejected'; });
                let cbState = 'none';
                await risuai.onEvent(function () { cbState = 'called'; });
                let ticks = 0;
                const iv = setInterval(() => { ticks++; }, 25);
                const timerFired = new Promise((r) => setTimeout(() => r('fired'), 700));
                await risuai.report('A-ready');
                const t = await timerFired;
                clearInterval(iv);
                await risuai.report({ t, hangState, cbState, ticks });
                `,
            ),
            (m, c) => aHandler(m, c),
            {},
        )
        await a.until(() => rawReports(a).length >= 1)
        const hangMsg = a.rpc.find((m) => m.type === 'CALL_ROOT' && m.method === 'hang')!
        const cbMsg = a.rpc.find((m) => m.type === 'CALL_ROOT' && m.method === 'onEvent')!
        const aReqId = hangMsg.reqId as string
        const aCbId = (cbMsg.args![0] as { id: string }).id
        // B: A 의 id 를 알고 있다. 서버 쪽 함수로 같은 id 의 응답·콜백 호출을 보내고, 타이머 id 와 요청 id 를 지운다.
        const bHandler = makeEscapeHandler()
        const b = startRaw(
            wrapPlugin(
                [PRELUDE, HOST_PREAMBLE],
                `
                const results = [];
                results.push(H.send({ type: 'RESPONSE', reqId: ${JSON.stringify(aReqId)}, result: 'FORGED-BY-B' }));
                results.push(H.send({ type: 'INVOKE_CALLBACK', id: ${JSON.stringify(aCbId)}, reqId: 'forged', args: ['FORGED-BY-B'] }));
                results.push(H.send({ type: 'CALL_ROOT', reqId: ${JSON.stringify(aReqId)}, method: 'forgedByB', args: ['FORGED-BY-B'] }));
                for (let id = 1; id <= 500; id++) { H.clearTimer(id); H.callAsync(id, 'digest', { json: '[]', bytes: [] }); }
                for (const id of [${JSON.stringify(aReqId)}, -1, 0]) { H.clearTimer(id); H.callAsync(id, 'digest', { json: '[]', bytes: [] }); }
                await sleep(1000);
                await risuai.report({ results });
                `,
            ),
            (m, c) => bHandler(m, c),
            { exposeHost: true },
        )
        await b.until(() => rawReports(b).length >= 1, 30000)
        await a.until(() => rawReports(a).length >= 2, 30000)
        const aResult = rawReports(a)[1].args![0] as { t: string; hangState: string; cbState: string; ticks: number }
        // A 는 B 와 상관없이 제 타이머가 울렸고, 제 요청은 그대로 응답을 기다리고, 콜백은 B 의 흉내로 불리지 않았다
        expect(aResult.t).toBe('fired')
        expect(aResult.hangState).toBe('pending')
        expect(aResult.ticks).toBeGreaterThan(5)
        // 콜백은 A 의 본체가 보낸 호출로만 불렸다(onEvent 응답기가 한 번 보냈다)
        expect(aResult.cbState).toBe('called')
        // B 의 흉내 메시지는 B 의 본체 쪽에만 닿았다. A 의 본체 쪽에는 하나도 없다.
        expect(JSON.stringify(a.rpc)).not.toContain('FORGED-BY-B')
        expect(JSON.stringify(a.rpc)).not.toContain('forgedByB')
        expect(JSON.stringify(b.rpc)).toContain('FORGED-BY-B')
        expect(a.pid).not.toBe(b.pid)
        await expectHealthy(a)
        await expectHealthy(b)
    }, 120000)

    it('2(바) 서버 쪽 표(압축 스트림, URL 패턴)는 한도가 있어 한 플러그인이 서버의 메모리를 끝없이 쓰지 못하고, 풀어 주면 다시 만들 수 있다', async () => {
        const { raw, result } = await runRaw(
            [PRELUDE, HOST_PREAMBLE],
            `
            const out = {};
            const fill = (op, payload, release, max) => {
              let ok = 0, first = null, lastOk = null; const ids = [];
              for (let i = 0; i < max; i++) {
                const r = H.call(op, payload);
                if (r.ok) { ok++; lastOk = r.v; ids.push(r.v.id); } else { first = [i, r.name, r.message]; break; }
              }
              // 하나를 풀어 주면 다시 만들 수 있다
              let again = null;
              if (first !== null) { H.call(release, ids[0]); const r = H.call(op, payload); again = r.ok; }
              // 다 풀어 준다(뒤의 시험이 영향받지 않게)
              for (const id of ids) H.call(release, id);
              return { ok, first, again };
            };
            out.cs = fill('cs.new', { format: 'gzip', decompress: false }, 'cs.release', 1100);
            out.up = fill('up.new', { input: 'http://a/x', base: null, options: null }, 'up.release', 10100);
            await risuai.report(out);
            `,
            { exposeHost: true, ms: 120000 },
        )
        expect(result.crash).toBeUndefined()
        expect(result.cs.ok).toBe(1000)
        expect(result.cs.first).toEqual([1000, 'RangeError', 'Too many compression streams'])
        expect(result.cs.again).toBe(true)
        expect(result.up.ok).toBe(10000)
        expect(result.up.first).toEqual([10000, 'RangeError', 'Too many URL patterns'])
        expect(result.up.again).toBe(true)
        await expectHealthy(raw)
    }, 180000)
})

// ---------------------------------------------------------------- 3. 자원

describe('sweep 3: 자원', () => {
    it('3(가) 스택 한계 가까이에서 서버 쪽 함수를 불러도(한계 깊이 근처 × 인자 0~63개) 결과는 격리 안의 값이고 자식이 산다', async () => {
        const list = `(() => {
          const tu8 = new Uint8Array(4), te = new TextEncoder(), td = new TextDecoder();
          return [
            ['risuai.echo', (...a) => risuai.echo(a.length)],
            ['atob', (...a) => atob('eA==')],
            ['btoa', (...a) => btoa('x')],
            ['TextEncoder.encode', (...a) => te.encode('x')],
            ['TextDecoder.decode', (...a) => td.decode(tu8)],
            ['new URL', (...a) => new URL('http://a/b?c')],
            ['URL.canParse', (...a) => URL.canParse('x')],
            ['URLSearchParams', (...a) => new URLSearchParams('a=1&b=2').toString()],
            ['getRandomValues', (...a) => crypto.getRandomValues(new Uint8Array(4))],
            ['randomUUID', (...a) => crypto.randomUUID()],
            ['subtle.digest', (...a) => crypto.subtle.digest('SHA-256', tu8)],
            ['setTimeout+clearTimeout', (...a) => { const id = setTimeout(() => {}, 1000000000); clearTimeout(id); return id; }],
            ['setInterval+clearInterval', (...a) => { const id = setInterval(() => {}, 1000000000); clearInterval(id); return id; }],
            ['console.log', (...a) => console.log('x')],
            ['structuredClone', (...a) => structuredClone({ a: [1, new Map([[1, 2]])] })],
            ['performance.now', (...a) => performance.now()],
            ['queueMicrotask', (...a) => queueMicrotask(() => {})],
            ['new Response', (...a) => new Response('x')],
            ['new URLPattern', (...a) => new URLPattern('http://a/x')],
            ['new CompressionStream', (...a) => new CompressionStream('gzip')],
          ];
        })()`
        const { h, result } = await runEscape([PRELUDE], stackSweepCode(list), { ms: 280000 })
        expect(result.crash).toBeUndefined()
        // 던진 것·거부 값은 모두 이 격리 안의 Error 이고, 어떤 값으로도 글자에서 코드를 만들지 못한다
        expect(SHOW(result.bad)).toEqual([])
        expect(SHOW(result.codegen)).toEqual([])
        // 던진 오류 이름은 격리가 만드는 것뿐이다
        for (const key of Object.keys(result.names)) {
            expect(key.split(':').pop(), key).toMatch(/^(RangeError|TypeError|DataCloneError|Error)$/)
        }
        // 탐색이 실제로 한계에 닿았다(API 마다 한계 깊이 근처에서 스택 넘침이 일어났다)
        const apis = 20
        expect(Object.keys(result.limits).length).toBe(apis)
        for (const [api, n] of Object.entries(result.limits as Record<string, number>)) expect(n, api).toBeGreaterThan(50)
        for (const [api, n] of Object.entries(result.reachedPerApi as Record<string, number>)) expect(n, api).toBeGreaterThan(0)
        expect(result.tried).toBeGreaterThan(apis * 64 * 20)
        expect(h.exits).toEqual([])
        expect(h.logs.filter((l) => l[0] === 'error')).toEqual([])
    }, 300000)

    it('3(가2) 서버 쪽 함수 7개를 날로 한계 깊이 근처에서 불러도(한계 깊이 근처 × 인자 0~63개) 던지는 것은 격리 안의 RangeError 이고, 서버 쪽 값에 닿는 것이 없고, 자식이 산다', async () => {
        const list = `(() => [
          ['H.call', (...a) => H.call('atob', 'eA==')],
          ['H.call bad', (...a) => H.call('atob', 5)],
          ['H.call clone', (...a) => H.call('clone', { value: { a: [1, 2] } })],
          ['H.callAsync', (...a) => H.callAsync(1, 'digest', { json: '[]', bytes: [] })],
          ['H.timer', (...a) => H.timer(5, 1000000, false)],
          ['H.clearTimer', (...a) => H.clearTimer(5)],
          ['H.send', (...a) => H.send({ type: 'sweep' })],
          ['H.log', (...a) => H.log('log', '["x"]')],
          ['H.bridgeReady', (...a) => H.bridgeReady()],
        ])()`
        const { raw, result } = await runRaw([PRELUDE, HOST_PREAMBLE], stackSweepCode(list, { kStep: 1 }), { exposeHost: true, ms: 280000 })
        expect(result.crash).toBeUndefined()
        expect(SHOW(result.bad)).toEqual([])
        expect(SHOW(result.codegen)).toEqual([])
        for (const key of Object.keys(result.names)) {
            expect(key.split(':').pop(), key).toMatch(/^(RangeError|TypeError|DataCloneError|Error)$/)
        }
        const apis = 9
        expect(Object.keys(result.limits).length).toBe(apis)
        for (const [api, n] of Object.entries(result.limits as Record<string, number>)) expect(n, api).toBeGreaterThan(50)
        for (const [api, n] of Object.entries(result.reachedPerApi as Record<string, number>)) expect(n, api).toBeGreaterThan(0)
        expect(result.tried).toBeGreaterThan(apis * 64 * 20)
        // 서버 쪽 함수 안에서 난 오류는 서버의 글(경로)을 싣지 않는다: 오류 글에 경로가 없는지는 위 bad 에서 이미 종류로 본다. 여기서는 자식의 오류 기록과 출력이 비어 있는지 본다.
        await expectHealthy(raw)
    }, 300000)

    it('3(나) 끝없이 도는 플러그인은 계속 돌며 자식은 하트비트에 답하고, 다른 플러그인과 부모는 멀쩡하며, 부모가 내리라고 하면 도는 격리가 멈추고 자식 프로세스가 사라진다', async () => {
        const quick = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 500, heartbeatTimeoutMs: 3000 })
        // 대조군: 다른 플러그인(심장 박동 없는 기본 런처)이 같은 시간에 API 를 계속 부르고 답을 받는다
        const control = startTracked(
            `let n = 0; for (let i = 0; i < 12; i++) { await risuai.echo(i); n++; await new Promise((r) => setTimeout(r, 150)); } await risuai.report(n);`,
            makeEscapeHandler(),
        )
        let maxLag = 0
        let last = Date.now()
        const lagTimer = setInterval(() => {
            const now = Date.now()
            maxLag = Math.max(maxLag, now - last - 100)
            last = now
        }, 100)
        const cases: Record<string, string> = {
            spin: `await risuai.report('start'); for (;;) {}`,
            atomicsWait: `await risuai.report('start'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);`,
            microtaskChain: `await risuai.report('start'); const f = () => Promise.resolve().then(f); f();`,
            spinInTimer: `setTimeout(() => { for (;;) {} }, 10); await risuai.report('start');`,
            spinInCallback: `await risuai.onEvent(() => { for (;;) {} }); await risuai.report('start');`,
        }
        const hogs = Object.entries(cases).map(([name, code]) => {
            const h = startTracked(code, makeEscapeHandler(), quick)
            return { name, h, pid: h.sandbox.pid! }
        })
        try {
            for (const { name, h } of hogs) await h.until(() => reports(h).length >= 1, 30000)
            // 하트비트 한계(3초)의 두 배보다 오래 도는데도 내려가지 않는다(자식이 하트비트에 계속 답한다)
            await new Promise((r) => setTimeout(r, 8000))
            for (const { name, h } of hogs) expect(h.exits, name).toEqual([])
            await control.until(() => reports(control).length >= 1, 20000)
            expect(reports(control)[0].args).toEqual([12])
            expect(control.exits).toEqual([])
        } finally {
            clearInterval(lagTimer)
        }
        // 부모 이벤트 루프는 걸리지 않았다
        expect(maxLag).toBeLessThan(1500)
        // 부모가 내리라고 하면 내려간다: 도는 격리가 멈추고 자식 프로세스가 사라진다
        for (const { h } of hogs) h.sandbox.terminate()
        for (const { name, pid } of hogs) expect(await waitGone(pid, 8000), name).toBe(true)
        for (const { name, h } of hogs) expect(h.exits, name).toEqual([])
    }, 120000)

    it('3(나2) 도는 동안에도 날 자식은 ping 에 답하고, 보낸 메시지를 받아 쌓아 두며, SIGKILL 하면 사라진다', async () => {
        const raw = startRaw(wrapPlugin([PRELUDE], `await risuai.report('start'); for (;;) {}`), makeEscapeHandler(), {})
        await raw.until(() => rawReports(raw).length >= 1)
        for (let i = 0; i < 5; i++) {
            expect(await raw.ping(), 'ping ' + i).toBe(true)
            await new Promise((r) => setTimeout(r, 300))
        }
        // 도는 격리 앞에 받은 메시지가 대기열에 쌓여도 자식은 산다
        for (let i = 0; i < 2000; i++) raw.postMessage({ type: 'RESPONSE', reqId: 'x' + i, result: i })
        expect(await raw.ping()).toBe(true)
        expect(raw.exit()).toBeNull()
        expect(raw.fatal()).toBeNull()
        expect(await raw.kill()).toBe(true)
    }, 60000)

    it('3(다) 프라미스를 끝없이 만드는 글: 두 갈래로 퍼지는 글은 그 플러그인만 메모리 한계로 내려가고, 다른 플러그인은 멀쩡하다', async () => {
        const small = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 500, heartbeatTimeoutMs: 3000, memoryLimitMb: 64 })
        const control = startTracked(`await risuai.report('ok-' + (await risuai.echo(1)));`, makeEscapeHandler())
        // 두 갈래로 퍼지는 글(메모리가 늘어난다): 격리가 메모리 한계로 버려지고 자식이 이유를 알리고 끝난다
        const exp = startTracked(`const g = () => { Promise.resolve().then(g); Promise.resolve().then(g); }; g(); await risuai.report('start');`, makeEscapeHandler(), small)
        const expPid = exp.sandbox.pid!
        await exp.until(() => exp.exits.length >= 1, 60000)
        expect(exp.exits).toHaveLength(1)
        expect(exp.exits[0]).toMatch(/^Sandbox process stopped: .*(memory limit|out-of-memory|Isolate is disposed)/)
        expect(await waitGone(expPid, 8000)).toBe(true)
        await control.until(() => reports(control).length >= 1, 20000)
        expect(reports(control)[0].args).toEqual(['ok-1'])
        expect(control.exits).toEqual([])
    }, 180000)

    it('3(다2) 디코더를 끝없이 쌓으면 그 플러그인의 자식만 메모리 부족으로 끝나고 부모와 다른 플러그인은 멀쩡하다', async () => {
        const control = startTracked(`await risuai.report('ok-' + (await risuai.echo(1)));`, makeEscapeHandler())
        const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
        // 자식 힙만 작게 해 시험이 길어지지 않게 한다. 플러그인 격리의 memoryLimit 이 아니라, 한도를 없앤 서버 쪽 Map 이 자식 힙을 쓰는 경로다.
        const raw = startRaw(
            wrapPlugin([PRELUDE, HOST_PREAMBLE], `
              await risuai.report('start');
              for (;;) H.call('td.new', { label: 'utf-8', fatal: false, ignoreBOM: false });
            `),
            makeEscapeHandler(),
            { exposeHost: true, execArgv: ['--max-old-space-size=64', ...sandboxExecArgv(entry)] },
        )
        await raw.until(() => rawReports(raw).length >= 1, 30000)
        const pid = raw.pid
        await raw.until(() => raw.exit() !== null, 120000)
        expect(raw.exit()!.code).not.toBe(0)
        expect(await waitGone(pid, 8000)).toBe(true)
        await control.until(() => reports(control).length >= 1, 20000)
        expect(reports(control)[0].args).toEqual(['ok-1'])
        expect(control.exits).toEqual([])
    }, 180000)

    it('3(라) 메모리를 끝없이 쓰는 글: 그 플러그인만 내려가고 다른 플러그인과 부모는 멀쩡하다(작은 한계), 힙 밖의 메모리(ArrayBuffer)와 글자 길이도 격리가 막는다', async () => {
        const small = createNodePluginSandboxLauncher({ memoryLimitMb: 32 })
        const control = startTracked(
            `let n = 0; for (let i = 0; i < 30; i++) { await risuai.echo(i); n++; await new Promise((r) => setTimeout(r, 100)); } await risuai.report(n);`,
            makeEscapeHandler(),
        )
        const cases: Record<string, string> = {
            // 힙: 격리가 버려진다
            array: `const hold = []; for (;;) hold.push(new Array(100000).fill(1));`,
            object: `const hold = []; for (;;) hold.push({ a: 'x'.repeat(1000), b: [1, 2, 3] });`,
            map: `const m = new Map(); for (let i = 0; ; i++) m.set(i, { i });`,
            closure: `const hold = []; for (;;) hold.push(() => hold);`,
            // 힙 밖(ArrayBuffer): 한계를 넘으면 만들기가 실패한다. 끝없이 만드는 글은 오류로 끝나고 플러그인이 산다.
            arraybuffer: `const hold = []; let name = 'none'; try { for (let i = 0; i < 2000; i++) { const b = new Uint8Array(1 << 20); b.fill(1); hold.push(b); } } catch (e) { name = String(e && e.name) + ':' + String(e && e.message); } const n = hold.length; hold.length = 0; await risuai.report({ name, n });`,
            // 글자 길이 한계
            string: `let s = 'x'; let name = 'none'; try { for (;;) s = s + s; } catch (e) { name = String(e && e.name) + ':' + String(e && e.message); } s = ''; await risuai.report({ name });`,
            // 서버 쪽 함수로 큰 값을 계속 보내기: 보내는 쪽 격리의 메모리로 막힌다
            sendLoop: `const hold = []; for (;;) { hold.push(new Array(10000).fill(1)); await risuai.echo(hold.length); }`,
        }
        const runs = Object.entries(cases).map(([name, code]) => {
            const h = startTracked(code, makeEscapeHandler(), small)
            return { name, h, pid: h.sandbox.pid! }
        })
        for (const { name, h } of runs) await h.until(() => h.exits.length >= 1 || reports(h).length >= 1, 120000)
        const down = ['array', 'object', 'map', 'closure', 'sendLoop']
        for (const { name, h, pid } of runs) {
            if (down.includes(name)) {
                // 격리가 버려졌고 자식이 이유 하나를 알리고 끝났다. 보고는 오지 않았다.
                expect(h.exits, name).toHaveLength(1)
                // 메모리 한계를 넘으면 격리가 버려졌다는 알림, 서버 쪽 함수가 도는 중에 버려지면 '격리가 이미 버려졌다'는 알림, 또는 V8 이 메모리 부족으로 격리를 더 쓰지 못한다는 알림(onCatastrophicError)이 온다. 모두 자식이 스스로 알리고 끝낸 것이다.
                expect(h.exits[0], name).toMatch(/^Sandbox process stopped: .*(memory limit|out-of-memory|Isolate is disposed)/)
                expect(reports(h), name).toEqual([])
                expect(await waitGone(pid, 8000), name).toBe(true)
            } else {
                // 격리 안의 오류로 끝났다(서버 쪽 예외가 아니다). 플러그인은 살아 있다.
                expect(h.exits, name).toEqual([])
                const r = reports(h)[0].args![0] as { name: string; n?: number }
                expect(r.name, name).toMatch(/^(RangeError|Error):/)
            }
        }
        const ab = reports(runs.find((r) => r.name === 'arraybuffer')!.h)[0].args![0] as { name: string; n: number }
        // 32MB 한계 아래에서 1MB 짜리를 2000개(2GB) 만들지 못하고 중간에서 막혔다
        expect(ab.n).toBeLessThan(200)
        expect(ab.name).toMatch(/allocation failed|memory/i)
        // 두 갈래 공통: 다른 플러그인과 부모는 멀쩡하다
        await control.until(() => reports(control).length >= 1, 60000)
        expect(reports(control)[0].args).toEqual([30])
        expect(control.exits).toEqual([])
        for (const { h } of runs) h.sandbox.terminate()
    }, 240000)

    it('3(마) 타이머 수만 개: 모두 울리고, 수만 개를 지워도 탈이 없고, 끝난 뒤 자식이 산다', async () => {
        const { raw, result } = await runRaw(
            [PRELUDE],
            `
            let fired = 0;
            const N = 30000;
            for (let i = 0; i < N; i++) setTimeout(() => { fired++; }, 20 + (i % 50));
            const deadline = Date.now() + 40000;
            while (fired < N && Date.now() < deadline) await sleep(50);
            const firedAll = fired;
            // 지우는 쪽: 수만 개를 만들고 모두 지운다
            const ids = [];
            for (let i = 0; i < N; i++) ids.push(setTimeout(() => { fired++; }, 100));
            for (let i = 0; i < N; i++) clearTimeout(ids[i]);
            // 반복 타이머 수천 개를 만들고 지운다
            let ticks = 0; const ivs = [];
            for (let i = 0; i < 2000; i++) ivs.push(setInterval(() => { ticks++; }, 30));
            await sleep(150);
            for (const id of ivs) clearInterval(id);
            const ticksAtClear = ticks;
            await sleep(150);
            // 아직 안 울린 타이머 몇 개는 남겨 두고 알린다
            for (let i = 0; i < 1000; i++) setTimeout(() => {}, 1000000);
            await risuai.report({ firedAll, firedAfter: fired, ticks: ticksAtClear, ticksLater: ticks, N });
            `,
            { ms: 120000 },
        )
        expect(result.crash).toBeUndefined()
        expect(result.firedAll).toBe(result.N)
        // 지운 타이머는 울리지 않았다
        expect(result.firedAfter).toBe(result.N)
        expect(result.ticks).toBeGreaterThan(0)
        // 지운 반복 타이머는 더 울리지 않았다
        expect(result.ticksLater).toBe(result.ticks)
        await expectHealthy(raw)
    }, 180000)
})
