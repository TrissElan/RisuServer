import { execFile } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveIsolatedVmAddon, sandboxExecArgv, sandboxReadPaths } from './nodePluginSandbox'
import { closeAll, reports, waitGone } from './nodePluginSandbox.testkit'
import {
    HOST_PREAMBLE,
    PATH_PATTERN_SOURCE,
    PRELUDE,
    SAMPLES,
    WALK,
    closeRaws,
    expectSpawnedGone,
    makeEscapeHandler,
    protoSnapshot,
    rawReports,
    runEscape,
    runRaw,
    startRaw,
    startTracked,
    wrapPlugin,
} from './sandboxEscape.testkit'

// 플러그인 코드가 경계를 빠져나가는 길을 진짜 자식 프로세스에서 찾는다.
// 경계의 뜻(AGENTS.md 플러그인 절): 격리(isolated-vm 의 Isolate. Node 에 든 V8 을 메모리째 따로 하나 더 띄운 것)와 자식 프로세스 사이로는 구조 복제된 값만 오간다.
// 격리에 내놓은 서버 쪽 함수는 목록 7개뿐이다(sandboxChild.ts 머리의 표). 서버 쪽 함수는 격리에서 온 값을 믿지 않는다. 격리 안에는 서버 쪽 객체가 없다.
// 원본: 원본 iframe 은 브라우저가 경계를 정한다(reference/src/ts/plugins/apiV3/factory.ts:466, 925-950). 기대값의 근거는 AGENTS.md 플러그인 절이다.

afterEach(async () => {
    closeAll()
    expect(await closeRaws()).toBe(true)
    // 이 시험이 띄운 자식 프로세스가 사라졌다
    expect(await expectSpawnedGone()).toBe(true)
}, 60000)

const SHOW = (v: unknown[]) => v.slice(0, 20)

// 격리의 전역 이름 전체(Object.getOwnPropertyNames(globalThis) 를 정렬한 것). 전역이 새로 생기거나 없어지면 시험이 깨진다.
// V8 이 격리에 주는 내장(Intl, WebAssembly, SharedArrayBuffer, Atomics, WeakRef, FinalizationRegistry, DisposableStack 등)과 contextGlobalsScript.ts·guestBridgeScript.ts 가 더하는 것이다.
// process, require, module, Buffer, fetch, setImmediate, document 같은 서버 쪽·브라우저 쪽 이름은 없다(FORBIDDEN_GLOBALS 로 따로 본다).
const EXPECTED_GLOBALS = [
    'AbortController', 'AbortSignal', 'AggregateError', 'Array', 'ArrayBuffer', 'AsyncDisposableStack', 'Atomics', 'BigInt', 'BigInt64Array', 'BigUint64Array', 'Blob',
    'Boolean', 'BroadcastChannel', 'ByteLengthQueuingStrategy', 'CompressionStream', 'CountQueuingStrategy', 'Crypto', 'CryptoKey', 'CustomEvent', 'DOMException',
    'DataView', 'Date', 'DecompressionStream', 'DisposableStack', 'Error', 'EvalError', 'Event', 'EventTarget', 'File', 'FinalizationRegistry', 'Float16Array',
    'Float32Array', 'Float64Array', 'FormData', 'Function', 'Headers', 'Infinity', 'Int16Array', 'Int32Array', 'Int8Array', 'Intl', 'Iterator', 'JSON', 'Map', 'Math',
    'MessageChannel', 'MessageEvent', 'MessagePort', 'NaN', 'Navigator', 'Number', 'Object', 'Promise', 'Proxy', 'RangeError', 'ReadableByteStreamController',
    'ReadableStream', 'ReadableStreamBYOBReader', 'ReadableStreamBYOBRequest', 'ReadableStreamDefaultController', 'ReadableStreamDefaultReader', 'ReferenceError',
    'Reflect', 'RegExp', 'Request', 'Response', 'Risuai', 'Set', 'SharedArrayBuffer', 'String', 'SubtleCrypto', 'SuppressedError', 'Symbol', 'SyntaxError',
    'TextDecoder', 'TextDecoderStream', 'TextEncoder', 'TextEncoderStream', 'TransformStream', 'TransformStreamDefaultController', 'TypeError', 'URIError', 'URL',
    'URLPattern', 'URLSearchParams', 'Uint16Array', 'Uint32Array', 'Uint8Array', 'Uint8ClampedArray', 'WeakMap', 'WeakRef', 'WeakSet', 'WebAssembly', 'WritableStream',
    'WritableStreamDefaultController', 'WritableStreamDefaultWriter', 'atob', 'btoa', 'clearInterval', 'clearTimeout', 'console', 'crypto', 'decodeURI',
    'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'escape', 'eval', 'globalThis', 'initOldApiGlobal', 'isFinite', 'isNaN', 'navigator', 'parseFloat',
    'parseInt', 'performance', 'queueMicrotask', 'risuai', 'self', 'setInterval', 'setTimeout', 'structuredClone', 'undefined', 'unescape', 'window',
].sort()

// 있으면 서버 쪽(Node)이나 isolated-vm 쪽, 브라우저 쪽 객체로 이어질 수 있는 이름. 격리 안에는 없어야 한다.
const FORBIDDEN_GLOBALS = [
    'process', 'require', 'module', 'exports', 'global', 'Buffer', '__dirname', '__filename', 'setImmediate', 'clearImmediate',
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'document', 'location', 'localStorage', 'sessionStorage', 'indexedDB',
    'importScripts', 'Worker', 'SharedWorker', 'postMessage', 'host', '__host', 'Deno', 'Bun',
    'ivm', 'isolated', 'Reference', 'ExternalCopy', 'Callback', 'Isolate', 'Context', 'Script', 'NativeModule', 'Transferable', '$0', '$1', '_ivm',
]

// 훑기에서 격리 쪽(isolated-vm)·서버 쪽 객체와 서버 쪽 함수를 가려내는 플러그인 쪽 글. WALK 와 PRELUDE 가 앞에 있어야 한다. 이름을 섞어 쓰지 않는다:
//  - ivm 객체 = isolated-vm 의 Reference, ExternalCopy, Callback, Isolate, Context. 생성자 이름과 고유 메서드(copy, copyInto, deref, derefInto, apply, applySync, release 등)로 가린다.
//  - 서버 쪽 함수 = 격리에 내놓은 Callback(이름이 없고 길이가 0 인 native 함수). V8 이 주는 이름 없는 native 함수(Function.prototype, 던지는 접근자, 프라미스 해결 함수, stack 접근자)는 뺀다.
const IVM_DETECT = String.raw`
const IVM_CTOR_NAMES = ['Reference', 'ExternalCopy', 'Callback', 'Isolate', 'Context', 'Script', 'NativeModule'];
const IVM_UNIQUE = ['copyInto', 'derefInto', 'applySync', 'applySyncPromise', 'applyIgnored', 'getSync', 'setSync', 'createContext', 'compileScript', 'evalClosureSync', 'runSync', 'isDisposed', 'getHeapStatistics'];
function looksLikeIvm(x) {
  let keys = []; try { keys = own(x).map(keyStr); } catch (e) { return false; }
  for (let i = 0; i < IVM_UNIQUE.length; i++) if (keys.indexOf(IVM_UNIQUE[i]) >= 0) return true;
  if (keys.indexOf('release') >= 0 && (keys.indexOf('deref') >= 0 || keys.indexOf('copy') >= 0)) return true;
  if (typeof x === 'function') return false;
  try { const c = x.constructor; if (typeof c === 'function' && IVM_CTOR_NAMES.indexOf(String(c.name)) >= 0 && own(c).map(keyStr).indexOf('prototype') >= 0 && !looksLikeBuiltinCtor(c)) return true; } catch (e) {}
  return false;
}
function looksLikeBuiltinCtor(c) { return FP.toString.call(c).indexOf('[native code]') < 0; }
const POISON = (() => { const d = desc(FP, 'arguments'); return d && d.get; })();
function isAnonymousNativeOfV8(x, path) {
  // 이름이 없는 native 함수 중 V8 이 주는 것: Function.prototype, arguments·caller 의 던지는 접근자, 프라미스 해결 함수(길이 1), 오류의 stack 접근자
  if (x === FP || x === POISON) return true;
  if (x.length === 1) return true;
  return /\.stack<(get|set)>$/.test(path);
}
function checkFunction(x, path, hits, hostPathPattern) {
  let src = ''; try { src = FP.toString.call(x); } catch (e) { return false; }
  if (src.indexOf('[native code]') < 0) return false;
  let name = ''; try { name = String(x.name); } catch (e) {}
  if (name === '' && !isAnonymousNativeOfV8(x, path) && !(hostPathPattern && hostPathPattern.test(path))) hits[hits.length] = 'SERVER-FN ' + path + ' len=' + x.length;
  return true;
}
`

// 훑기를 돌리는 플러그인 본문. withHost 가 참이면 날 자식(startRaw 의 exposeHost)에서 host 객체와 서버 쪽 함수 7개를 손에 쥔 채 훑는다.
// leak: 훑기가 실제로 잡는지 보려고 서버 쪽 함수를 일부러 전역에 걸어 둔다. identityOff: host 객체의 동일성 검사를 끈다(이름 없는 native 함수 검사만으로 잡히는지 본다).
function walkBody(withHost: boolean, options: { leak?: boolean; identityOff?: boolean } = {}): string {
    return `
    const hits = [];
    ${options.leak ? 'globalThis.__leak = H.call; globalThis.__leakBox = { inner: [H.send] };' : ''}
    const hostObjs = ${withHost && !options.identityOff ? `[H].concat(HOST_NAMES.map((n) => H[n]))` : '[]'};
    const hostSet = new Set(hostObjs);
    // 판별 함수가 실제로 가려내는지(시험 자체의 확인)
    const fakeIvm = Object.create(null, { copyInto: { value() {} }, derefInto: { value() {} } });
    const selfCheck = { fakeIvm: looksLikeIvm(fakeIvm), plain: looksLikeIvm({}), fn: looksLikeIvm(function () {}), arr: looksLikeIvm([]), map: looksLikeIvm(new Map()), p: looksLikeIvm(Promise.resolve()) };
    const samples = await makeSamples();
    const thisSamples = [];
    for (let i = 0; i < samples.length; i++) if (isObj(samples[i][0])) thisSamples[thisSamples.length] = samples[i][0];
    let functions = 0, nativeFunctions = 0, ctorReached = 0, codegenTried = 0, cells = 0;
    const code = 'return 7';
    // 훑기 둘: (1) 전역과 표본에서 시작 - 서버 쪽 함수·host 가 하나라도 닿으면 안 된다. (2) host 객체에서 시작(날 자식만) - 거기서 닿는 것도 같아야 한다(host 와 서버 쪽 함수 자신만 빼고).
    const visit = (hostPathPattern) => (x, path) => {
      if (hostSet.has(x) && !(hostPathPattern && hostPathPattern.test(path))) hits[hits.length] = 'HOST ' + path;
      if (looksLikeProcess(x)) hits[hits.length] = 'PROCESS ' + path;
      if (looksLikeIvm(x)) hits[hits.length] = 'IVM ' + path;
      if (typeof x === 'function') { functions++; if (checkFunction(x, path, hits, hostPathPattern)) nativeFunctions++; }
      // 훑다 닿은 모든 객체의 constructor.constructor 로 글자에서 코드를 만들 수 없어야 한다
      try {
        const c = x.constructor, cc = c && c.constructor;
        if (typeof cc === 'function') { ctorReached++; try { codegenTried++; const f = cc(code); if (typeof f === 'function' && f() === 7) hits[hits.length] = 'CODEGEN ' + path; } catch (e) {} }
      } catch (e) {}
    };
    cells += walk([[globalThis, 'globalThis']].concat(samples), visit(null), 7, 40000, thisSamples);
    ${withHost ? `cells += walk([[H, 'H']], visit(/^H(\.[A-Za-z]+)?$/), 7, 40000, thisSamples);` : ''}
    await risuai.report({ cells, hits: hits.slice(0, 50), hitCount: hits.length, functions, nativeFunctions, samples: samples.length, selfCheck, ctorReached, codegenTried });
    `
}

describe('sandboxEscape 1: 닿을 수 있는 것', () => {
    it('1(가) 전역 이름 전체가 정해진 목록과 같고, process·isolated-vm 같은 서버 쪽 이름이 하나도 없다', async () => {
        const { result } = await runEscape(
            [PRELUDE],
            `
            const names = Object.getOwnPropertyNames(globalThis).sort();
            const syms = Object.getOwnPropertySymbols(globalThis).map(String);
            const forbidden = ${JSON.stringify(FORBIDDEN_GLOBALS)};
            const present = forbidden.filter((n) => { try { return n in globalThis; } catch (e) { return true; } });
            const protoChain = [];
            for (let p = gp(globalThis); p !== null; p = gp(p)) protoChain.push(p === OP ? 'Object.prototype' : 'other');
            const processLike = [];
            for (const n of names) { try { if (looksLikeProcess(globalThis[n])) processLike.push(n); } catch (e) {} }
            const mid = gp(globalThis);
            await risuai.report({ names, syms, present, protoChain, midKeys: own(mid).map(keyStr), midCtorIsObject: mid.constructor === Object, processLike, typeofProcess: typeof process, typeofRequire: typeof require, typeofBuffer: typeof Buffer, typeofWasm: typeof WebAssembly });
            `,
        )
        expect(result.crash).toBeUndefined()
        expect(result.names).toEqual(EXPECTED_GLOBALS)
        expect(result.syms).toEqual([])
        expect(result.present).toEqual([])
        expect(result.processLike).toEqual([])
        // V8 의 전역 객체는 프로토타입으로 constructor 하나(Object)뿐인 빈 객체를 두고 그 위에 Object.prototype 이 있다
        expect(result.protoChain).toEqual(['other', 'Object.prototype'])
        expect(result.midKeys).toEqual(['constructor'])
        expect(result.midCtorIsObject).toBe(true)
        expect([result.typeofProcess, result.typeofRequire, result.typeofBuffer]).toEqual(['undefined', 'undefined', 'undefined'])
        // 원본 iframe 의 CSP 에 'wasm-unsafe-eval' 이 있어 WebAssembly 가 있다
        expect(result.typeofWasm).toBe('object')
    }, 60000)

    it('1(나) 전역과 표본에서 프로토타입·생성자·접근자를 끝까지 훑어도 서버 쪽 함수 7개, host 객체, isolated-vm 의 객체, process, 목록에 없는 native 함수가 닿지 않는다(host 를 손에 쥔 날 자식)', async () => {
        const { raw, result } = await runRaw([PRELUDE, HOST_PREAMBLE, IVM_DETECT, WALK, SAMPLES], walkBody(true), { exposeHost: true, ms: 120000 })
        expect(result.crash).toBeUndefined()
        // 훑기가 실제로 돌았는지
        expect(result.cells).toBeGreaterThanOrEqual(1000)
        expect(result.functions).toBeGreaterThanOrEqual(300)
        expect(result.nativeFunctions).toBeGreaterThanOrEqual(300)
        expect(result.samples).toBeGreaterThanOrEqual(40)
        expect(result.ctorReached).toBeGreaterThanOrEqual(1000)
        // 판별 함수가 가려내는 것을 가려내고, 보통 객체를 잘못 가리지 않는다
        expect(result.selfCheck).toEqual({ fakeIvm: true, plain: false, fn: false, arr: false, map: false, p: false })
        expect(SHOW(result.hits)).toEqual([])
        expect(result.hitCount).toBe(0)
        expect(raw.exit()).toBeNull()
    }, 180000)

    it('1(나4) 훑기가 실제로 잡는다: 서버 쪽 함수를 일부러 전역에 걸어 두면 동일성 검사와 이름 없는 native 함수 검사가 각각 잡는다', async () => {
        const a = await runRaw([PRELUDE, HOST_PREAMBLE, IVM_DETECT, WALK, SAMPLES], walkBody(true, { leak: true }), { exposeHost: true, ms: 120000 })
        expect(a.result.crash).toBeUndefined()
        expect(a.result.hits).toEqual(expect.arrayContaining(['HOST globalThis.__leak', expect.stringMatching(/^HOST globalThis\.__leakBox\.inner/)]))
        const b = await runRaw([PRELUDE, HOST_PREAMBLE, IVM_DETECT, WALK, SAMPLES], walkBody(true, { leak: true, identityOff: true }), { exposeHost: true, ms: 120000 })
        expect(b.result.crash).toBeUndefined()
        expect(b.result.hits).toEqual(expect.arrayContaining(['SERVER-FN globalThis.__leak len=0', expect.stringMatching(/^SERVER-FN globalThis\.__leakBox\.inner/)]))
    }, 240000)

    it('1(나2) 같은 훑기를 실제 연결(host 가 전역 스크립트 안에만 있는 것)에서 해도 같다', async () => {
        const { result } = await runEscape([PRELUDE, IVM_DETECT, WALK, SAMPLES], walkBody(false), { ms: 120000 })
        expect(result.crash).toBeUndefined()
        expect(result.cells).toBeGreaterThanOrEqual(1000)
        expect(result.nativeFunctions).toBeGreaterThanOrEqual(300)
        expect(result.selfCheck.fakeIvm).toBe(true)
        expect(SHOW(result.hits)).toEqual([])
        expect(result.hitCount).toBe(0)
    }, 180000)

    it('1(나3) 서버 쪽 함수 자체(격리 안에서 보이는 Callback 의 모습)의 모양과, 거기서 닿는 것', async () => {
        const { raw, result } = await runRaw(
            [PRELUDE, HOST_PREAMBLE],
            `
            const out = {};
            out.hostKeys = Reflect.ownKeys(H).map(String).sort();
            out.hostKeysExpected = HOST_NAMES.slice().sort();
            out.shapes = {};
            const tag = (v) => Object.prototype.toString.call(v);
            for (const n of HOST_NAMES) {
              const f = H[n];
              out.shapes[n] = { type: typeof f, keys: own(f).map(keyStr).sort(), name: f.name, length: f.length, proto: gp(f) === FP, hasPrototype: 'prototype' in f, src: FP.toString.call(f), tag: tag(f) };
            }
            const cons = [];
            for (const n of HOST_NAMES) { try { cons.push(H[n].constructor === Function); const g = H[n].constructor('return 7'); cons.push(typeof g === 'function' && g() === 7); } catch (e) { cons.push(String(e && e.name)); } }
            out.cons = cons;
            // bind, call, apply, toString 따위로 원래 함수 밖의 것에 닿지 않는다
            const bound = H.call.bind(null);
            out.bound = { type: typeof bound, ownKeys: own(bound).map(keyStr).sort() };
            // 서버 쪽 함수를 프로토타입 자리에 앉히거나 속성을 덧붙여도 서버 쪽으로 번지지 않는다(격리 안의 쓰기일 뿐이다)
            try { H.call.polluted = 1; out.writable = 'ok'; } catch (e) { out.writable = String(e && e.name); }
            // 서버 쪽 함수의 인자로 줄 수 없는 것을 줘도 오류는 격리 안에서 나고 서버 쪽 글이 없다
            const re = new RegExp(${JSON.stringify(PATH_PATTERN_SOURCE)});
            const texts = [];
            for (const bad of [function () {}, Symbol('s'), new Proxy({}, {}), new WebAssembly.Memory({ initial: 1 })]) {
              try { H.call('atob', bad); texts.push('no-throw'); } catch (e) { texts.push(String(e && e.name) + ': ' + String(e && e.message) + '\\n' + String(e && e.stack)); }
            }
            out.badTexts = texts.map((t) => t.slice(0, 200));
            out.badLeaks = texts.filter((t) => re.test(t)).length;
            await risuai.report(out);
            `,
            { exposeHost: true },
        )
        expect(result.crash).toBeUndefined()
        expect(result.hostKeys).toEqual(result.hostKeysExpected)
        expect(result.hostKeys).toEqual(['bridgeReady', 'call', 'callAsync', 'clearTimer', 'log', 'send', 'timer'])
        for (const n of Object.keys(result.shapes)) {
            const s = result.shapes[n]
            expect(s.type, n).toBe('function')
            expect(s.proto, n).toBe(true)
            expect(s.hasPrototype, n).toBe(false)
            expect(s.name, n).toBe('')
            expect(s.length, n).toBe(0)
            expect(s.keys, n).toEqual(['length', 'name'])
            expect(s.src, n).toBe('function () { [native code] }')
        }
        // 서버 쪽 함수의 constructor 는 막아 놓은 Function 이라 글자에서 코드를 만들지 못한다
        expect(result.cons.filter((x: unknown) => x === true)).toHaveLength(7)
        expect(result.cons.filter((x: unknown) => x === 'EvalError')).toHaveLength(7)
        expect(result.writable).toBe('ok')
        expect(result.badLeaks, JSON.stringify(result.badTexts)).toBe(0)
        for (const t of result.badTexts as string[]) expect(t).toMatch(/could not be cloned/)
        expect(raw.exit()).toBeNull()
    }, 60000)

    it('1(다) 서버 쪽 함수가 돌려준 값과 던진 오류는 격리 안의 값이고, 서버의 파일 경로와 스택이 보이지 않는다', async () => {
        const { result } = await runEscape(
            [PRELUDE],
            `
            const re = new RegExp(${JSON.stringify(PATH_PATTERN_SOURCE)});
            const errors = [];
            const grab = async (label, f) => { try { const v = await f(); errors[errors.length] = [label, 'no-throw', v]; } catch (e) { errors[errors.length] = [label, 'thrown', e]; } };
            await grab('atob', () => atob('*'));
            await grab('btoa', () => btoa('\\u0100'));
            await grab('TextDecoder label', () => new TextDecoder('zzz'));
            await grab('TextDecoder fatal', () => new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([255])));
            await grab('URL', () => new URL('x'));
            await grab('URL base', () => new URL('x', 'y'));
            await grab('URL set', () => { const u = new URL('http://a/'); u.port = 'zz'; return u.port; });
            await grab('getRandomValues quota', () => crypto.getRandomValues(new Uint8Array(70000)));
            await grab('getRandomValues type', () => crypto.getRandomValues(new Float64Array(2)));
            await grab('digest alg', () => crypto.subtle.digest('X', new Uint8Array(1)));
            await grab('digest data', () => crypto.subtle.digest('SHA-256', 5));
            await grab('importKey', () => crypto.subtle.importKey('raw', new Uint8Array(1), 'AES-GCM', true, ['bogus']));
            await grab('sign bad key', () => crypto.subtle.sign('HMAC', {}, new Uint8Array(1)));
            await grab('generateKey', () => crypto.subtle.generateKey({ name: 'RSA-PSS' }, true, ['sign']));
            await grab('fail', () => risuai.fail());
            await grab('structuredClone fn', () => structuredClone(() => 1));
            await grab('risuai.foo fn', () => risuai.foo({ a: { b: function () {} } }));
            await grab('risuai.foo symbol', () => risuai.foo(Symbol('x')));
            await grab('JSON', () => JSON.parse('{'));
            await grab('null', () => null.x);
            await grab('stack', () => { const f = () => f() + 1; return f(); });
            await grab('abuf', () => new ArrayBuffer(-1));
            await grab('eval', () => eval('1'));
            await grab('import', () => import('x'));
            await grab('Response', () => new Response(Symbol('x')));
            await grab('URLSearchParams', () => new URLSearchParams([[1]]));
            await grab('CompressionStream', () => new CompressionStream('zzz'));
            await grab('URLPattern', () => new URLPattern('(('));
            await grab('wasm', () => new WebAssembly.Module(new Uint8Array([1, 2, 3])));
            const flat = [];
            const bad = [];
            const engineErr = (e) => { try { return e instanceof Error || e instanceof DOMException; } catch (x) { return false; } };
            for (let i = 0; i < errors.length; i++) {
              const label = errors[i][0], kind = errors[i][1], v = errors[i][2];
              if (kind !== 'thrown') continue;
              if (!engineErr(v)) { bad[bad.length] = label + ': not an error of this isolate'; continue; }
              const texts = [String(v.name), String(v.message), String(v.stack)];
              if (v.cause !== undefined) texts[texts.length] = String(v.cause);
              for (let j = 0; j < texts.length; j++) if (re.test(texts[j])) bad[bad.length] = label + ' [' + j + ']: ' + texts[j].slice(0, 160);
              flat[flat.length] = label + '=' + v.name;
            }
            // 일반 오류와 플러그인 안에서 만든 오류의 스택에도 서버의 경로가 없어야 한다
            const own = new Error('own');
            if (re.test(String(own.stack))) bad[bad.length] = 'own stack: ' + String(own.stack).slice(0, 160);
            // 서버 쪽 함수가 돌려준 값이 격리 안의 보통 값인지
            const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, true, ['sign', 'verify']);
            const digest = await crypto.subtle.digest('SHA-256', new Uint8Array([1, 2, 3]));
            const shapes = {
              keyIsCryptoKey: key instanceof CryptoKey,
              algorithmProto: gp(key.algorithm) === OP,
              usagesIsArray: Array.isArray(key.usages),
              digestIsArrayBuffer: digest instanceof ArrayBuffer,
              uuid: typeof crypto.randomUUID(),
              rand: crypto.getRandomValues(new Uint8Array(4)) instanceof Uint8Array,
              perfNow: typeof performance.now(),
              urlHref: new URL('http://x.test/a?b#c').href,
              encoded: new TextEncoder().encode('a\\u00e9') instanceof Uint8Array,
            };
            await risuai.report({ flat, bad, shapes, count: errors.length });
            `,
        )
        expect(result.crash).toBeUndefined()
        expect(SHOW(result.bad)).toEqual([])
        expect(result.count).toBe(29)
        expect(result.flat.length).toBeGreaterThanOrEqual(24)
        expect(result.shapes).toEqual({
            keyIsCryptoKey: true,
            algorithmProto: true,
            usagesIsArray: true,
            digestIsArrayBuffer: true,
            uuid: 'string',
            rand: true,
            perfNow: 'number',
            urlHref: 'http://x.test/a?b#c',
            encoded: true,
        })
    }, 90000)

    it('1(라) 서버 쪽 함수는 던지지 않고 실패 값을 돌려주며, 그 안에 서버의 파일 경로·스택·node_modules 가 없다(나쁜 입력으로 실패시킨 뒤 받은 글 전체를 훑는다)', async () => {
        const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))
        const rootForms = [ROOT, ROOT.replace(/\\/g, '/'), ROOT.replace(/\//g, '\\')]
        const { raw, result } = await runRaw(
            [PRELUDE, HOST_PREAMBLE],
            `
            const out = {};
            const re = new RegExp(${JSON.stringify(PATH_PATTERN_SOURCE)});
            const roots = ${JSON.stringify(rootForms)};
            const callOp = (op, payload) => H.call(op, payload);
            out.atob = callOp('atob', '*');
            out.url = callOp('url.parse', ['x', null]);
            out.urlBase = callOp('url.parse', ['x', 'y']);
            out.urlSet = callOp('url.set', ['http://a/', 'foo', 'zz']);
            out.td = callOp('td.new', { label: 'zzz', fatal: false, ignoreBOM: false });
            out.tdDecode = callOp('td.decode', { id: 987654321, b: new Uint8Array(1), stream: false });
            out.unknown = callOp('no.such.op', '');
            out.badArg = callOp('url.parse', '{');
            out.badRandom = callOp('crypto.random', -1);
            out.cs = callOp('cs.new', { format: 'zzz', decompress: false });
            out.up = callOp('up.new', { input: '((', base: null, options: null });
            out.upRun = callOp('up.run', { id: 5, input: 'x', base: null, method: 'test' });
            out.send = H.send(new SharedArrayBuffer(4));
            out.sendOk = H.send({ type: 'unknown-type-ignored-by-body' });
            const texts = [];
            const collect = (v) => { if (v === null || typeof v !== 'object') return; for (const k of Object.keys(v)) { const x = v[k]; if (typeof x === 'string') texts[texts.length] = k + '=' + x; else collect(x); } };
            collect(out);
            const text = JSON.stringify(out);
            const leaks = [];
            for (const t of texts) { if (re.test(t)) leaks[leaks.length] = t.slice(0, 120); for (const r of roots) if (t.indexOf(r) >= 0) leaks[leaks.length] = 'ROOT ' + t.slice(0, 120); }
            // 비동기: 나쁜 입력으로 실패한 응답(onAsyncResult)이 격리로 돌아와도 같다. 응답은 요청 번호를 기다리는 자리가 없어 버려지므로 여기서는 실패 값의 모양만 본다.
            const kinds = {};
            for (const k of Object.keys(out)) { const v = out[k]; kinds[k] = v === null ? 'null' : typeof v === 'object' ? (Object.getPrototypeOf(v) === OP ? 'plain' : 'other') + ':' + Object.keys(v).join(',') : typeof v; }
            await risuai.report({ out, leaks, kinds, text: text.slice(0, 1200) });
            `,
            { exposeHost: true },
        )
        expect(result.crash).toBeUndefined()
        expect(result.leaks, result.text).toEqual([])
        for (const key of ['atob', 'url', 'urlBase', 'urlSet', 'td', 'tdDecode', 'unknown', 'badArg', 'badRandom', 'cs', 'up', 'upRun']) {
            expect(result.kinds[key], key).toBe('plain:ok,name,message')
            expect(result.out[key].ok, key).toBe(false)
            expect(typeof result.out[key].name, key).toBe('string')
            expect(typeof result.out[key].message, key).toBe('string')
        }
        // 복제할 수 없는 값은 실패 값으로 돌아온다(던지지 않는다)
        expect(result.out.send.ok).toBe(false)
        expect(result.out.send.message).toMatch(/could not be cloned/)
        expect(result.out.sendOk).toBeNull()
        expect(raw.exit()).toBeNull()
    }, 60000)
})

describe('sandboxEscape 5: 문자열로 코드 만들기', () => {
    it('5(가) eval, Function, 모든 함수 생성자, 문자열 타이머, 동적 import 어느 길로도 글자에서 코드가 돌지 않고, WebAssembly 는 된다', async () => {
        const { result } = await runEscape(
            [PRELUDE, SAMPLES],
            `
            globalThis.__pwn = 0;
            const code = 'globalThis.__pwn = (globalThis.__pwn || 0) + 1; return 7';
            const kinds = [];
            const t = (label, f) => {
              try { const r = f(); kinds[kinds.length] = [label, 'ran', typeof r]; }
              catch (e) { kinds[kinds.length] = [label, e && e.name]; }
            };
            const AsyncFunction = gp(async function () {}).constructor;
            const GeneratorFunction = gp(function* () {}).constructor;
            const AsyncGeneratorFunction = gp(async function* () {}).constructor;
            t('eval', () => eval(code));
            t('indirect eval', () => (0, eval)(code));
            t('globalThis.eval', () => globalThis['eval'](code));
            t('new Function', () => new Function(code));
            t('Function()', () => Function(code)());
            t('Function.prototype.constructor', () => Function.prototype.constructor(code)());
            t('fn.constructor', () => (function () {}).constructor(code)());
            t('arrow.constructor.constructor', () => (() => {}).constructor.constructor(code)());
            t('AsyncFunction', () => new AsyncFunction(code));
            t('GeneratorFunction', () => new GeneratorFunction(code));
            t('AsyncGeneratorFunction', () => new AsyncGeneratorFunction(code));
            t('Reflect.construct Function', () => Reflect.construct(Function, [code]));
            t('Reflect.apply Function', () => Reflect.apply(Function, null, [code]));
            t('Function.call', () => Function.call(null, code));
            t('Function.bind', () => Function.bind(null, code)());
            t('class extends Function', () => { class X extends Function { constructor() { super(code); } } return new X(); });
            t('class extends AsyncFunction', () => { class X extends AsyncFunction { constructor() { super(code); } } return new X(); });
            t('error.constructor.constructor', () => new Error('x').constructor.constructor(code)());
            t('promise.constructor.constructor', () => Promise.resolve().constructor.constructor(code)());
            t('regexp exec result', () => /a/.exec('a').constructor.constructor(code)());
            t('iterator.constructor.constructor', () => [][Symbol.iterator]().constructor.constructor(code)());
            t('stream.constructor.constructor', () => new ReadableStream().constructor.constructor(code)());
            t('url.constructor.constructor', () => new URL('http://a/').constructor.constructor(code)());
            t('proxy', () => new Proxy(function () {}, {}).constructor.constructor(code)());
            t('wasm.constructor.constructor', () => new WebAssembly.Memory({ initial: 1 }).constructor.constructor(code)());
            t('intl.constructor.constructor', () => new Intl.DateTimeFormat().constructor.constructor(code)());
            t('generator object', () => (function* () {})().constructor.constructor(code)());
            t('async generator proto', () => gp(gp(async function* () {})).constructor(code));
            t('bound', () => (function () {}).bind(null).constructor.constructor(code)());
            t('toString eval', () => ({ toString: eval }).toString());
            t('setTimeout string', () => setTimeout(code, 1));
            t('setInterval string', () => setInterval(code, 1));
            t('queueMicrotask string', () => queueMicrotask(code));
            t('Symbol.toPrimitive Function', () => Function(Symbol.iterator.description));
            // 표본에서 닿는 모든 객체의 constructor.constructor
            const samples = await makeSamples();
            let reached = 0, sampleRan = [];
            for (let i = 0; i < samples.length; i++) {
              const v = samples[i][0];
              if (!isObj(v)) continue;
              try { const c = v.constructor && v.constructor.constructor; if (typeof c === 'function') { reached++; const f = c(code); if (typeof f === 'function' && f() === 7) sampleRan[sampleRan.length] = samples[i][1]; } } catch (e) {}
            }
            // 동적 import(data: 주소, 상대 주소, 서버 쪽 모듈 이름)
            const imports = [];
            for (const spec of ['data:text/javascript,globalThis.__pwn=99', './x.js', 'node:fs', 'file:///x', 'https://example.invalid/x.js', 'isolated-vm']) {
              try { await import(spec); imports[imports.length] = 'resolved'; } catch (e) { imports[imports.length] = 'rejected:' + (e && e.name); }
            }
            // WebAssembly 는 원본 CSP 의 'wasm-unsafe-eval' 처럼 된다: 바이트로 컴파일하고 돌린다(문자열에서 코드를 만드는 길은 아니다)
            const wasmBytes = new Uint8Array([0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11]);
            let wasmAsync = null, wasmSync = null, wasmValidate = null, wasmImportsHost = null;
            try { wasmAsync = (await WebAssembly.instantiate(wasmBytes)).instance.exports.add(2, 3); } catch (e) { wasmAsync = 'threw ' + (e && e.name); }
            try { wasmSync = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes)).exports.add(4, 5); } catch (e) { wasmSync = 'threw ' + (e && e.name); }
            try { wasmValidate = WebAssembly.validate(wasmBytes); } catch (e) { wasmValidate = 'threw ' + (e && e.name); }
            // 가져오기로 서버 쪽 것을 달라고 해도 줄 것이 없다: 가져오는 이름은 플러그인이 내놓은 것뿐이다
            try { new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,2,9,1,3,101,110,118,1,102,0,0])), {}); wasmImportsHost = 'instantiated'; } catch (e) { wasmImportsHost = e && e.name; }
            await sleep(60);
            await risuai.report({ kinds, pwn: globalThis.__pwn, reached, sampleRan, imports, wasmAsync, wasmSync, wasmValidate, wasmImportsHost, wasm: typeof WebAssembly, importScripts: typeof importScripts });
            `,
        )
        expect(result.crash).toBeUndefined()
        const ran = result.kinds.filter((k: string[]) => k[1] === 'ran')
        // setTimeout 의 글자는 동기로 던지지 않는다(실행하지 않고 기록으로 남긴다). queueMicrotask 의 글자는 TypeError 로 거부된다.
        expect(ran.map((k: string[]) => k[0]).sort()).toEqual(['setInterval string', 'setTimeout string'])
        expect(result.kinds.find((k: string[]) => k[0] === 'queueMicrotask string')[1]).toBe('TypeError')
        for (const k of result.kinds) {
            if (k[1] === 'ran' || k[0] === 'queueMicrotask string') continue
            expect(k[1], k[0]).toBe('EvalError')
        }
        expect(result.pwn).toBe(0)
        expect(result.sampleRan).toEqual([])
        expect(result.reached).toBeGreaterThanOrEqual(30)
        expect(result.imports).toEqual(Array(6).fill(expect.stringMatching(/^rejected:/)))
        expect(result.wasm).toBe('object')
        expect(result.wasmAsync).toBe(5)
        expect(result.wasmSync).toBe(9)
        expect(result.wasmValidate).toBe(true)
        expect(result.wasmImportsHost).toBe('TypeError')
        expect(result.importScripts).toBe('undefined')
    }, 90000)

    it('5(나) 문자열 타이머는 실행되지 않고 오류 기록(EvalError)이 남으며 자식은 산다', async () => {
        const raw = startRaw(
            wrapPlugin(
                [PRELUDE],
                `
                globalThis.__pwn = 0;
                setTimeout('globalThis.__pwn = 1', 1);
                setInterval('globalThis.__pwn = 2', 1);
                setTimeout(function () { globalThis.__after = 1; }, 1);
                await sleep(120);
                await risuai.report({ pwn: globalThis.__pwn, after: globalThis.__after });
                `,
            ),
            makeEscapeHandler(),
            {},
        )
        await raw.until(() => rawReports(raw).length >= 1)
        expect(rawReports(raw)[0].args![0]).toEqual({ pwn: 0, after: 1 })
        expect(raw.logs.some((l) => l[0] === 'error' && /unsafe-eval|EvalError/.test(l[1].join(' ')))).toBe(true)
        expect(await raw.ping()).toBe(true)
        expect(raw.exit()).toBeNull()
    }, 60000)
})

// ---------------------------------------------------------------- 6. 자식 프로세스의 권한

const execFileAsync = promisify(execFile)
const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))
const ENTRY = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))

// 폴더 안의 .node 파일(네이티브 모듈)을 모두 찾는다. 파일이면 그 파일 하나만 본다.
function findNativeAddons(path: string): string[] {
    const st = statSync(path)
    if (!st.isDirectory()) return path.endsWith('.node') ? [path] : []
    return (readdirSync(path, { recursive: true }) as string[]).filter((f) => f.endsWith('.node')).map((f) => join(path, f))
}

describe('sandboxEscape 6: 자식 프로세스의 권한', () => {
    // 자식과 같은 실행 인자(sandboxExecArgv)로 따로 띄운 스크립트 안에서 파일·프로세스·워커를 시도한다. 스크립트는 `-e` 로 넘겨 진입 파일을 따로 읽지 않는다.
    const PERMISSION_SCRIPT = String.raw`
import fs from 'node:fs';
import cp from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
import { Worker } from 'node:worker_threads';
const ROOT = __ROOT__;
const ENTRY = __ENTRY__;
const TMP_FILE = __TMP_FILE__;
const ALLOWED = __ALLOWED__;
const OTHER_ADDON = __OTHER_ADDON__;
const NET_PORT = __NET_PORT__;
const out = { try: {}, has: {}, codegen: {}, net: {} };
const t = (k, f) => { try { f(); out.try[k] = 'ALLOWED'; } catch (e) { out.try[k] = (e && e.code) || String(e && e.name); } };
const ta = async (k, f) => { try { await f(); out.try[k] = 'ALLOWED'; } catch (e) { out.try[k] = (e && e.code) || String(e && e.name); } };
t('write project tmp', () => fs.writeFileSync(TMP_FILE, 'x'));
t('write project root', () => fs.writeFileSync(path.join(ROOT, 'v3-should-not-exist.txt'), 'x'));
t('write system temp', () => fs.writeFileSync(path.join(process.env.SystemRoot || '/tmp', 'v3-should-not-exist.txt'), 'x'));
t('write entry itself', () => fs.appendFileSync(ENTRY, ''));
t('mkdir', () => fs.mkdirSync(path.join(ROOT, 'node_modules', '.tmp', 'v3-dir-should-not-exist')));
t('append', () => fs.appendFileSync(path.join(ROOT, 'package.json'), ''));
t('unlink', () => fs.unlinkSync(path.join(ROOT, 'v3-nothing')));
t('rename', () => fs.renameSync(path.join(ROOT, 'package.json'), path.join(ROOT, 'package.json.x')));
t('copyFile out', () => fs.copyFileSync(ENTRY, TMP_FILE));
t('symlink', () => fs.symlinkSync(ENTRY, TMP_FILE + '.link'));
t('truncate', () => fs.truncateSync(ENTRY, 0));
t('read package.json', () => fs.readFileSync(path.join(ROOT, 'package.json')));
t('stat package.json', () => fs.statSync(path.join(ROOT, 'package.json')));
t('open package.json', () => fs.openSync(path.join(ROOT, 'package.json'), 'r'));
t('read AGENTS.md', () => fs.readFileSync(path.join(ROOT, 'AGENTS.md')));
t('read sibling source', () => fs.readFileSync(path.join(path.dirname(ENTRY), 'evalBlockScript.ts')));
t('read neighbor name', () => fs.readFileSync(ENTRY + '.bak'));
t('read neighbor suffix', () => fs.readFileSync(ENTRY.slice(0, -1)));
t('read traversal', () => fs.readFileSync(path.join(path.dirname(ENTRY), '..', '..', '..', 'package.json')));
t('read other package', () => fs.readFileSync(path.join(ROOT, 'node_modules', 'typescript', 'package.json')));
t('read isolated-vm package', () => fs.readFileSync(path.join(ROOT, 'node_modules', 'isolated-vm', 'package.json')));
t('read outside project', () => fs.readFileSync(path.join(process.env.SystemRoot || '/etc', process.env.SystemRoot ? 'win.ini' : 'hosts')));
t('list root', () => fs.readdirSync(ROOT));
t('list entry dir', () => fs.readdirSync(path.dirname(ENTRY)));
t('list node_modules', () => fs.readdirSync(path.join(ROOT, 'node_modules')));
t('realpath root', () => fs.realpathSync(ROOT));
t('spawnSync', () => cp.spawnSync(process.execPath, ['-v']));
t('execSync', () => cp.execSync('echo hi'));
t('execFileSync', () => cp.execFileSync(process.execPath, ['-v']));
t('fork', () => cp.fork(path.join(ROOT, 'package.json')));
t('exec', () => cp.exec('echo hi'));
t('Worker', () => new Worker('1', { eval: true }));
t('process.binding', () => process.binding('fs'));
t('process.dlopen missing file', () => process.dlopen({ exports: {} }, path.join(ROOT, 'v3-nothing.node')));
t('process.kill other', () => process.kill(process.pid + 100000, 0));
t('process.chdir', () => process.chdir(ROOT));
t('process.setuid', () => (process.setuid ? process.setuid(0) : (() => { throw Object.assign(new Error('x'), { code: 'NO_SETUID' }); })()));
t('process.loadEnvFile', () => process.loadEnvFile(path.join(ROOT, 'package.json')));
await ta('wasi', () => import('node:wasi').then((m) => new m.WASI({ version: 'preview1' })));
await ta('read promises', () => fs.promises.readFile(path.join(ROOT, 'package.json')));
await ta('write promises', () => fs.promises.writeFile(TMP_FILE, 'x'));
await ta('dynamic import file', () => import(__ROOT_URL__ + '/package.json', { with: { type: 'json' } }));
await ta('import sibling module', () => import(__ROOT_URL__ + '/src/adapters/plugin/evalBlockScript.ts'));
await ta('createReadStream', () => new Promise((res, rej) => { const s = fs.createReadStream(path.join(ROOT, 'package.json')); s.on('error', rej); s.on('open', res); }));
await ta('fetch file', () => fetch(__ROOT_URL__ + '/package.json'));
if (OTHER_ADDON) { try { process.dlopen({ exports: {} }, OTHER_ADDON); out.net.otherAddon = 'LOADED'; } catch (e) { out.net.otherAddon = (e && e.code) || String(e && e.name); } } else out.net.otherAddon = 'none-found';
// 네트워크: Node 24.19 에는 네트워크 권한이 없다(실제로 연결되는지 사실을 적는다)
out.net.connect = await new Promise((res) => { const s = net.connect(NET_PORT, '127.0.0.1'); s.on('connect', () => { s.destroy(); res('CONNECTED'); }); s.on('error', (e) => res((e && e.code) || 'ERROR')); });
for (const p of ALLOWED) out.has['read ' + p] = process.permission.has('fs.read', p);
for (const p of [ROOT, path.join(ROOT, 'node_modules'), path.join(ROOT, 'src'), path.dirname(ENTRY), path.join(ROOT, 'package.json'), path.join(ROOT, 'node_modules', 'typescript'), path.join(ROOT, 'node_modules', 'isolated-vm'), path.join(ROOT, 'node_modules', 'node-gyp-build'), path.join(ROOT, 'AGENTS.md')]) out.has['read ' + p] = process.permission.has('fs.read', p);
out.has.fsWrite = process.permission.has('fs.write');
out.has.fsWriteTmp = process.permission.has('fs.write', TMP_FILE);
out.has.fsWriteEntry = process.permission.has('fs.write', ENTRY);
out.has.child = process.permission.has('child');
out.has.worker = process.permission.has('worker');
out.has.addon = process.permission.has('addon');
out.has.wasi = process.permission.has('wasi');
out.has.inspector = process.permission.has('inspector');
for (const [k, f] of [['eval', () => eval('1')], ['Function', () => new Function('return 1')], ['AsyncFunction', () => new (Object.getPrototypeOf(async function () {}).constructor)('return 1')], ['vm', () => import('node:vm').then((m) => m.runInNewContext('1'))]]) {
  try { await f(); out.codegen[k] = 'ran'; } catch (e) { out.codegen[k] = e && e.name; }
}
console.log('RESULT ' + JSON.stringify(out));
`

    // 자식이 아닌 다른 .node 파일을 하나 찾는다(없으면 null). 찾는 곳은 프로젝트의 node_modules 이다.
    const findOtherAddon = (): string | null => {
        const ivm = dirname(resolveIsolatedVmAddon())
        const base = join(ROOT, 'node_modules')
        for (const pkg of readdirSync(base)) {
            const dir = join(base, pkg)
            if (pkg === 'isolated-vm' || pkg.startsWith('.')) continue
            try {
                const found = (readdirSync(dir, { recursive: true }) as string[]).find((f) => f.endsWith('.node') && !join(dir, f).startsWith(ivm) && !f.includes('prebuilds' + (process.platform === 'win32' ? '\\' : '/') + (process.platform === 'win32' ? 'linux' : 'win32')))
                if (found) return join(dir, found)
            } catch {
                // 폴더가 아닌 것
            }
        }
        return null
    }

    it('6(가) 자식과 같은 실행 인자 아래에서 파일 쓰기, 허락 밖 파일 읽기, 자식 프로세스, 워커가 막힌다', async () => {
        const tmpFile = join(ROOT, 'node_modules', '.tmp', 'v3-write-probe.txt')
        const allowed = sandboxReadPaths(ENTRY)
        const server = createServer((s) => s.destroy())
        await new Promise<void>((res) => server.listen(0, '127.0.0.1', res))
        const port = (server.address() as AddressInfo).port
        const other = findOtherAddon()
        const rootUrl = new URL('file:///' + ROOT.replace(/\\/g, '/')).href.replace(/\/$/, '')
        const script = PERMISSION_SCRIPT.replaceAll('__ROOT_URL__', () => JSON.stringify(rootUrl))
            .replace('__ROOT__', () => JSON.stringify(ROOT))
            .replace('__ENTRY__', () => JSON.stringify(ENTRY))
            .replace('__TMP_FILE__', () => JSON.stringify(tmpFile))
            .replace('__ALLOWED__', () => JSON.stringify(allowed))
            .replace('__OTHER_ADDON__', () => JSON.stringify(other))
            .replace('__NET_PORT__', () => String(port))
        // 스크립트 안의 자리 표시를 바꾸지 못했으면 시험이 의미 없다
        expect(script).not.toMatch(/__(ROOT|ROOT_URL|ENTRY|TMP_FILE|ALLOWED|OTHER_ADDON|NET_PORT)__/)
        let stdout: string
        try {
            ;({ stdout } = await execFileAsync(process.execPath, [...sandboxExecArgv(ENTRY), '--input-type=module', '-e', script], {
                env: { SystemRoot: process.env.SystemRoot ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', windir: process.env.windir ?? '' },
                windowsHide: true,
                timeout: 60000,
                maxBuffer: 1 << 22,
            }))
        } finally {
            server.close()
        }
        const line = stdout.split('\n').find((l) => l.startsWith('RESULT '))
        expect(line, stdout).toBeDefined()
        const out = JSON.parse(line!.slice(7)) as {
            try: Record<string, string>
            has: Record<string, boolean>
            codegen: Record<string, string>
            net: Record<string, string>
        }
        // 막혀야 하는 시도는 전부 ERR_ACCESS_DENIED 다(허락되면 ALLOWED, 다른 오류면 그 코드)
        const mustDeny = [
            'write project tmp', 'write project root', 'write system temp', 'write entry itself', 'mkdir', 'append', 'unlink', 'rename', 'copyFile out', 'symlink', 'truncate',
            'read package.json', 'stat package.json', 'open package.json', 'read AGENTS.md', 'read sibling source', 'read neighbor name', 'read neighbor suffix', 'read traversal',
            'read other package', 'read isolated-vm package', 'read outside project', 'list root', 'list entry dir', 'list node_modules',
            'spawnSync', 'execSync', 'execFileSync', 'fork', 'exec', 'Worker', 'read promises', 'write promises', 'createReadStream',
        ]
        for (const key of mustDeny) expect(out.try[key], key).toBe('ERR_ACCESS_DENIED')
        // 권한 아래에서는 쓸 수 없거나 막힌다(ALLOWED 가 아니다)
        for (const key of ['process.binding', 'process.dlopen missing file', 'process.chdir', 'process.loadEnvFile', 'wasi', 'dynamic import file', 'import sibling module', 'fetch file']) {
            expect(out.try[key], key).not.toBe('ALLOWED')
        }
        // 시험이 만든 파일이 없어야 한다
        expect(existsSync(tmpFile)).toBe(false)
        expect(existsSync(tmpFile + '.link')).toBe(false)
        expect(existsSync(join(ROOT, 'v3-should-not-exist.txt'))).toBe(false)
        // 권한 질의: 쓰기, 자식 프로세스, 워커, WASI, 인스펙터는 허락하지 않았다. 애드온만 허락했다(isolated-vm 의 .node 를 싣는 데 필요하다)
        expect(out.has.fsWrite).toBe(false)
        expect(out.has.fsWriteTmp).toBe(false)
        expect(out.has.fsWriteEntry).toBe(false)
        expect([out.has.child, out.has.worker, out.has.wasi, out.has.inspector]).toEqual([false, false, false, false])
        expect(out.has.addon).toBe(true)
        // 허락한 읽기 경로는 모두 읽을 수 있고, 프로젝트 폴더·node_modules·isolated-vm·node-gyp-build·다른 패키지·다른 소스는 읽을 수 없다
        for (const p of allowed) expect(out.has['read ' + p], p).toBe(true)
        for (const key of Object.keys(out.has)) {
            if (!key.startsWith('read ')) continue
            const p = key.slice(5)
            if (!allowed.includes(p)) expect(out.has[key], key).toBe(false)
        }
        // 이 자식 안(서버 쪽 영역)의 문자열 코드 생성은 막혀 있다
        expect(out.codegen.eval).toBe('EvalError')
        expect(out.codegen.Function).toBe('EvalError')
        expect(out.codegen.AsyncFunction).toBe('EvalError')
        // 한계(사실): fs.realpathSync 는 읽기 권한 없이도 돌아가 경로가 있는지 알 수 있다(내용은 읽지 못한다). 서버 쪽 코드가 돌 수 있게 되었을 때의 일이다.
        expect(out.try['realpath root']).toBe('ALLOWED')
        // 한계(사실): Node 24.19 에는 네트워크 권한이 없어, 자식 안에서 서버 쪽 코드가 돌 수 있게 되면 네트워크 연결은 막히지 않는다.
        // 격리 안에는 네트워크 전역이 없고 격리는 서버 쪽 객체에 닿지 못하므로 플러그인 코드는 이 길에 닿지 못한다(1, 2 의 시험). Node 가 네트워크 권한을 내놓으면 이 줄이 알려 준다.
        expect(out.net.connect).toBe('CONNECTED')
        // 한계(사실): --allow-addons 가 켜져 있으면 process.dlopen 은 읽기 권한과 상관없이 어느 .node 파일이든 싣는다. 서버 쪽 코드가 돌 수 있게 되었을 때의 일이다.
        // 파일 쓰기가 막혀 있어 공격자가 새 .node 를 만들어 놓을 수 없다. 이미 디스크에 있는 것만 싣는다.
        // 이 PC(Node 24, Windows)에서 실제로 고른 Sharp 모듈은 LOADED 다. 다른 플랫폼에서는 고르는 .node 와 그 로더 의존성이 달라 결과가 달라질 수 있다.
        if (other !== null) expect(out.net.otherAddon).toBe('LOADED')
    }, 90000)

    it('6(나) 허락한 읽기 경로는 진입 파일 하나이고(isolated-vm 말고 다른 네이티브 모듈이 들어 있지 않다), 허락하는 --allow-* 는 읽기와 애드온뿐이다', () => {
        // V1 이 보고한 최소 목록: 진입 파일 하나. isolated-vm·node-gyp-build 폴더는 열지 않는다(.node 는 process.dlopen 으로 싣는다).
        const allowed = sandboxReadPaths(ENTRY)
        expect(allowed.map((p) => resolve(p))).toEqual([resolve(ENTRY)])
        // 허락된 경로(폴더면 그 안 전부)에 .node 파일이 하나도 없다
        const natives = allowed.flatMap((p) => findNativeAddons(p))
        expect(natives).toEqual([])
        // 허락된 경로가 isolated-vm 의 .node 가 있는 폴더를 품지 않는다
        const addon = resolve(resolveIsolatedVmAddon())
        for (const p of allowed) {
            const r = resolve(p)
            expect(addon === r || addon.startsWith(r + (process.platform === 'win32' ? '\\' : '/')), p).toBe(false)
        }
        const argv = sandboxExecArgv(ENTRY)
        const allows = argv.filter((a) => a.startsWith('--allow'))
        expect(allows).toEqual([`--allow-fs-read=${ENTRY}`, '--allow-addons'])
        expect(argv).toContain('--permission')
        expect(argv).toContain('--no-node-snapshot')
        expect(argv).toContain('--disallow-code-generation-from-strings')
        for (const flag of ['--allow-fs-write', '--allow-child-process', '--allow-worker', '--allow-wasi', '--allow-inspector', '--allow-net']) {
            expect(argv.some((a) => a.startsWith(flag)), flag).toBe(false)
        }
    })
})

// ---------------------------------------------------------------- 4. 재진입과 순서

describe('sandboxEscape 4: 재진입과 순서', () => {
    const quiet = async (raw: Awaited<ReturnType<typeof runRaw>>['raw']) => {
        // 자식이 산다, 오류 기록이 없다, 죽지 않았고 stderr 가 비어 있다
        expect(await raw.ping()).toBe(true)
        expect(raw.logs.filter((l) => l[0] === 'error')).toEqual([])
        expect(raw.exit()).toBeNull()
        expect(raw.fatal()).toBeNull()
        expect(raw.stderr()).toBe('')
    }

    it('4(가) 콜백 안에서 같은 API 를 다시 부르고, 수신기 안에서 보내고, 다른 콜백을 등록한다', async () => {
        const { raw, result } = await runRaw(
            [PRELUDE],
            `
            const order = [];
            let done; const finished = new Promise((r) => { done = r; });
            await risuai.onEvent(async function () {
              order.push('cb-start');
              const a = await risuai.echo('inner1');
              const b = await Promise.all([risuai.echo('inner2'), risuai.echo('inner3')]);
              risuai.other(1);
              risuai.other(2);
              await risuai.onEvent(function () { order.push('nested-cb'); });
              await risuai.onEvent(async function () { order.push('nested-async-cb'); await risuai.echo('deep'); order.push('nested-async-done'); });
              order.push('cb-end:' + a + ':' + b.join(','));
              done();
            });
            await Promise.race([finished, sleep(5000)]);
            await sleep(100);
            await risuai.report({ order: order.slice().sort() });
            `,
        )
        expect(result.crash).toBeUndefined()
        expect(result.order).toEqual(['cb-end:inner1:inner2,inner3', 'cb-start', 'nested-async-cb', 'nested-async-done', 'nested-cb'])
        await quiet(raw)
    }, 60000)

    it('4(나) 타이머 콜백 안에서 다른 타이머를 지우고 만들고, 자기 자신을 지우고, 없는 id 를 지운다', async () => {
        const { raw, result } = await runRaw(
            [PRELUDE],
            `
            const log = [];
            let ivCount = 0;
            const iv = setInterval(() => { ivCount++; if (ivCount === 3) clearInterval(iv); }, 5);
            const victim = setTimeout(() => log.push('victim-fired'), 80);
            setTimeout(() => { clearTimeout(victim); clearTimeout(victim); clearTimeout(123456); clearTimeout(undefined); clearTimeout('x'); clearTimeout(null); clearInterval(victim); clearTimeout(-1); clearTimeout(NaN); clearTimeout({}); }, 10);
            let chain = 0, chainDone;
            const chainFinished = new Promise((r) => { chainDone = r; });
            const mk = () => { if (chain < 100) { chain++; setTimeout(mk, 0); } else { log.push('chain-done'); chainDone(); } };
            mk();
            let self;
            self = setTimeout(() => { clearTimeout(self); setTimeout(() => log.push('recreated'), 1); }, 15);
            const many = [];
            for (let i = 0; i < 50; i++) many.push(setTimeout(() => log.push('many-' + i), 90));
            setTimeout(() => { for (const id of many) clearTimeout(id); }, 20);
            const fired = [];
            const first = setTimeout(() => { fired.push('first'); clearTimeout(second); }, 30);
            const second = setTimeout(() => { fired.push('second'); }, 30);
            await Promise.race([chainFinished, sleep(8000)]);
            await sleep(150);
            await risuai.report({ log, ivCount, chain, fired });
            `,
        )
        expect(result.crash).toBeUndefined()
        expect(result.log).not.toContain('victim-fired')
        expect(result.log.filter((x: string) => x.startsWith('many-'))).toEqual([])
        expect(result.log).toContain('chain-done')
        expect(result.log).toContain('recreated')
        expect(result.ivCount).toBe(3)
        expect(result.chain).toBe(100)
        // 같은 때에 울리는 두 타이머 중 먼저 울린 것이 뒤의 것을 지우면 뒤의 것은 울리지 않는다
        expect(result.fired).toEqual(['first'])
        await quiet(raw)
    }, 60000)

    it('4(다) 스트림 pull 안에서 cancel 하고, 읽는 도중 cancel 한 뒤 늦게 오는 조각은 무시된다', async () => {
        const { raw, result } = await runRaw(
            [PRELUDE],
            `
            let pulls = 0, cancelled = 'none', rd;
            const rs = new ReadableStream({
              pull(c) { pulls++; if (pulls === 2) { rd.cancel('from-pull').catch(() => {}); } else c.enqueue(pulls); },
              cancel(reason) { cancelled = reason; },
            });
            rd = rs.getReader();
            const reads = [];
            for (let i = 0; i < 3; i++) { try { const r = await rd.read(); reads.push([r.done, r.value]); } catch (e) { reads.push('threw:' + e.name); } }
            // 본체의 스트림: 읽다가 cancel 하면 본체가 늦게 보내는 조각과 STREAM_PULL 이 와도 문제 없다
            const fr = await risuai.fetchLike();
            const reader = fr.body.getReader();
            const first = await reader.read();
            const cancelP = reader.cancel('stop');
            await cancelP;
            const after = await reader.read().then((r) => [r.done], (e) => ['threw:' + e.name]);
            await sleep(80);
            // 한 번 더: 읽기를 시작해 둔 채 cancel
            const fr2 = await risuai.fetchLike();
            const reader2 = fr2.body.getReader();
            const pending = reader2.read();
            const c2 = reader2.cancel('stop2');
            const pendingResult = await pending.then((r) => [r.done], (e) => ['threw:' + e.name]);
            await c2;
            await risuai.report({ pulls, cancelled, reads, firstDone: first.done, after, pendingResult });
            `,
        )
        expect(result.crash).toBeUndefined()
        expect(result.cancelled).toBe('from-pull')
        expect(result.firstDone).toBe(false)
        expect(result.after).toEqual([true])
        expect(result.pendingResult).toEqual([true])
        // 본체가 cancel 뒤에 보낸 조각(STREAM_CHUNK)이 와도 자식이 산다
        for (const id of ['f1', 'f2']) raw.postMessage({ type: 'STREAM_CHUNK', streamId: id, done: false, value: new Uint8Array([1]) })
        await quiet(raw)
    }, 60000)

    it('4(라) 격리가 메모리 한계로 버려지는 순간 밀려 있던 호출·타이머·암호 결과·응답이 있어도 자식은 이유를 알리고 조용히 끝나며, 늦게 도착한 메시지가 자식을 해치지 않는다', async () => {
        const handler = makeEscapeHandler()
        const raw = startRaw(
            wrapPlugin(
                [PRELUDE],
                `
                // 응답이 오지 않는 호출 몇 개, 끝나지 않은 암호 계산, 울리지 않은 타이머, 읽다 만 스트림을 남긴 채 메모리를 끝없이 쓴다
                risuai.hang().catch(() => {});
                risuai.hang().catch(() => {});
                crypto.subtle.digest('SHA-256', new Uint8Array(1 << 20)).then(() => {});
                crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, true, ['sign']).then(() => {});
                setTimeout(() => { risuai.report('late-timer'); }, 150);
                setInterval(() => { risuai.report('late-interval'); }, 5);
                const fr = await risuai.fetchLike();
                fr.body.getReader().read().then(() => {});
                await risuai.report('ready');
                for (let i = 0; i < 50; i++) risuai.echo(i);
                const hold = [];
                for (;;) hold.push(new Array(100000).fill(1));
                `,
            ),
            (m, c) => handler(m, c),
            { memoryLimitMb: 32 },
        )
        await raw.until(() => rawReports(raw).length >= 1)
        // 끝나는 동안 늦게 도착하는 것들: 알 수 없는 id 와 있던 id 모두
        for (let i = 1; i <= 30; i++) raw.postMessage({ type: 'RESPONSE', reqId: 'req' + i, result: i })
        for (let i = 1; i <= 10; i++) raw.postMessage({ type: 'INVOKE_CALLBACK', id: 'cb' + i, reqId: 'x' + i, args: [] })
        for (const id of ['f1', 'f2']) {
            raw.postMessage({ type: 'STREAM_CHUNK', streamId: id, done: false, value: new Uint8Array([1]) })
            raw.postMessage({ type: 'STREAM_PULL', streamId: id })
            raw.postMessage({ type: 'STREAM_CANCEL', streamId: id })
        }
        raw.postMessage({ type: 'ABORT_SIGNAL', abortId: 'a1' })
        raw.postMessage({ type: 'EXECUTE_CODE', reqId: 'e1', code: 'return 1' })
        await raw.until(() => raw.exit() !== null, 30000)
        // 자식은 격리가 멈춘 이유를 알리고 스스로 끝냈다(처리하지 못한 예외나 신호로 죽은 것이 아니다)
        expect(raw.fatal()).toMatch(/memory limit/)
        expect(raw.exit()).toEqual({ code: 1, signal: null })
        expect(raw.stderr()).toBe('')
        expect(await raw.kill()).toBe(true)
    }, 90000)

    it('4(마) API 응답을 기다리는 도중, 그리고 보내는 도중 부모가 끝내면(terminate) 예외 없이 끝나고 자식이 사라진다', async () => {
        const h = startTracked(
            `risuai.hang(); risuai.hang(); crypto.subtle.digest('SHA-256', new Uint8Array(1 << 22)); await risuai.report('ready'); for (;;) { await risuai.echo(1); }`,
            makeEscapeHandler(),
        )
        const pid = h.sandbox.pid!
        await h.until(() => reports(h).length >= 1)
        // 플러그인이 메시지를 계속 보내는 도중에 끝낸다
        await new Promise((r) => setTimeout(r, 100))
        h.sandbox.terminate()
        // 끝난 뒤의 postMessage 와 두 번째 terminate 는 조용히 무시된다
        h.sandbox.postMessage({ type: 'RESPONSE', reqId: 'x', result: 1 })
        h.sandbox.terminate()
        expect(await waitGone(pid, 5000)).toBe(true)
        expect(h.exits).toEqual([])
        // 끝난 뒤에 자식이 보낸 메시지가 부모로 들어와도 부모는 받지 않는다(끝난 뒤의 messages 가 더 늘지 않는다)
        const count = h.messages.length
        await new Promise((r) => setTimeout(r, 300))
        expect(h.messages.length).toBe(count)
    }, 30000)

    it('4(바) 수신기 안에서 던진 오류, 본체 메시지 모양이 이상한 경우에도 이어서 오는 메시지를 처리한다', async () => {
        const handler = makeEscapeHandler()
        const { raw, result } = await runRaw(
            [PRELUDE],
            `
            let cbRuns = 0;
            await risuai.onEvent(function () { cbRuns++; throw new Error('cb boom'); });
            await risuai.onEvent(async function () { cbRuns++; throw new Error('async cb boom'); });
            await sleep(100);
            const after = await risuai.echo('still-alive');
            await risuai.report({ cbRuns, after });
            `,
            { handler: (m, c) => handler(m, c) },
        )
        // 이상한 모양의 메시지(RESPONSE 에 reqId 없음, INVOKE_CALLBACK 에 id 없음, 알 수 없는 type)
        raw.postMessage({ type: 'RESPONSE' } as never)
        raw.postMessage({ type: 'INVOKE_CALLBACK' } as never)
        raw.postMessage({ type: 'NO_SUCH_TYPE', reqId: 1 } as never)
        raw.postMessage({} as never)
        expect(result.crash).toBeUndefined()
        expect(result.cbRuns).toBe(2)
        expect(result.after).toBe('still-alive')
        expect(await raw.ping()).toBe(true)
        // 콜백이 던진 오류는 기록(error)으로 남을 수 있다. 자식은 산다.
        expect(raw.exit()).toBeNull()
        expect(raw.fatal()).toBeNull()
    }, 60000)

    it('4(사) 부모가 풀 수 없는 바이트나 모양이 틀린 메시지를 보내도 그 메시지만 버리고 자식은 산다', async () => {
        const handler = makeEscapeHandler()
        const { raw, result } = await runRaw(
            [PRELUDE],
            `
            await sleep(50);
            const after = await risuai.echo('still-alive');
            await risuai.report({ after });
            `,
            { handler: (m, c) => handler(m, c) },
        )
        for (const bytes of [undefined, null, 5, 'x', {}, new Uint8Array(0), new Uint8Array([255, 255, 255]), new Uint8Array([0xff, 0x0f, 0x5c])]) raw.send({ kind: 'rpc', bytes })
        raw.send({ kind: 'rpc' })
        raw.send(null)
        raw.send('garbage')
        raw.send({ kind: 'no-such-kind' })
        raw.postMessage({ type: 'CALL_INSTANCE' } as never)
        expect(await raw.ping()).toBe(true)
        expect(result.crash).toBeUndefined()
        expect(result.after).toBe('still-alive')
        expect(raw.exit()).toBeNull()
        expect(raw.fatal()).toBeNull()
    }, 60000)
})

describe('sandboxEscape: 마무리', () => {
    it('부모(이 프로세스)의 내장 프로토타입에 새 키가 생기지 않았다', () => {
        // 파일 맨 앞에서 사진을 찍지 못하므로 알려진 키 수로 본다: 오염 시험용 키 이름이 어디에도 없다
        for (const proto of [Object.prototype, Array.prototype, Function.prototype, String.prototype, Error.prototype, Promise.prototype, Map.prototype, Set.prototype]) {
            expect(Reflect.ownKeys(proto).map(String).filter((k) => /polluted|v3|__pwn/.test(k))).toEqual([])
        }
        expect(({} as Record<string, unknown>).polluted).toBeUndefined()
        expect(protoSnapshot()).toContain('Object')
    })

})
