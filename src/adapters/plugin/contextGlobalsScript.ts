import { CONTEXT_BLOB_SCRIPT } from './contextBlobScript'
import { CONTEXT_BODY_SCRIPT } from './contextBodyScript'
import { CONTEXT_CLIENT_SCRIPT } from './contextClientScript'
import { CONTEXT_FETCH_SCRIPT } from './contextFetchScript'
import { CONTEXT_LOCALE_SCRIPT } from './contextLocaleScript'
import { CONTEXT_MESSAGE_SCRIPT } from './contextMessageScript'
import { CONTEXT_STREAMS_SCRIPT } from './contextStreamsScript'

// 플러그인 격리(isolated-vm 이 띄운 따로 하나 더 있는 V8) 안에서 도는 전역 모음(타이머, URL, 인코더, base64, structuredClone, crypto, AbortController, 스트림, Headers, Response 등).
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절 43행
//
// 이 문자열은 `(function (host) { ... })` 꼴이다. sandboxChild.ts 가 격리 안에서 실행하고, 바깥 쪽 일을 맡는 host 를 넘긴다.
// 경계 규칙: 격리와 바깥 사이에는 구조 복제된 값만 오간다. 바깥 객체·함수의 참조는 격리 안에 들어오지 않는다.
//  - host 함수의 인자와 결과는 isolated-vm 이 구조 복제(원본 postMessage 와 같은 V8 의 직렬화)로 복사한다. 글자(널 글자와 짝 없는 서로게이트 포함), 숫자, 바이트(ArrayBuffer, 보기),
//    객체, Map, Set, Date, 오류, 순환이 그대로 간다. 바이트를 글자로 바꾸지 않는다.
//  - 복제할 수 없는 값을 host 에 주면 V8 이 "... could not be cloned." 로 시작하는 TypeError 를 던진다. asCloneError 가 원본처럼 DataCloneError(DOMException)로 바꿔 던진다.
//  - host 함수는 던지지 않는다. 실패는 {ok:false, name, message}(call, onAsyncResult) 나 {name, message}(send)로 돌려받는다.
//  - 부모가 보낸 메시지는 receive(message) 로 복사돼 들어오고, 본체로 보내는 메시지는 host.send(message) 로 복사돼 나간다.
//  - 구조 복제는 보기가 가리키는 버퍼 전체를 복사한다. 큰 버퍼의 일부 바이트만 보낼 때는 그 바이트만 복사해(taSlice) 보낸다.
//  - isolated-vm 은 최상위 값이 형식 있는 배열이면 따로 복사하는데 Float16Array 를 Uint8Array 로 바꾼다(확인함). 그래서 최상위에는 객체나 원시 값을 준다(structuredClone 은 {value} 로 감싼다).
//  - host 는 이 클로저 안에만 있고 globalThis 나 어떤 전역에도 붙이지 않는다.
//  - 맨 앞에서 쓰는 내장을 잡아 둔다(플러그인 코드보다 먼저 돈다). 원본 브라우저의 내장 구현은 플러그인이 Array.prototype 같은 전역을 바꿔도 영향받지 않으므로,
//    이 안의 구현도 잡아 둔 것을 Reflect.apply 로 부른다. 경계 쪽 코드는 for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다.
//    그 밖의 전역 구현(URL, Event 등)은 가능한 범위에서만 같은 규칙을 따른다.
// host 가 가진 함수: log(level, argsJson), call(op, payload) -> {ok,v}|{ok:false,name,message}, callAsync(reqId, op, payload: subtle 은 {json, bytes}, cs.* 는 {id, b}), timer(id, ms, repeat),
//   clearTimer(id), send(message) -> null|{name,message}, bridgeReady().
// 돌려주는 값: { onTimer(id), onAsyncResult(reqId, result), receive(message), boot(bridgeFunction), run(starter) }. 바깥이 때가 되면 부른다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:925-950 (iframe 안의 전역은 브라우저가 준다)
//
// 전역 표: 원본 iframe(Chromium)에서 플러그인이 쓸 수 있는 전역 가운데 네트워크·파일·화면과 상관없는 것. 확인은 sandboxGlobals.test.ts, sandboxEngine.test.ts, browserGlobals.test.ts 가 진짜 자식에서 한다.
//  | 전역 | 지금 있는지 | 어디서 주는지 | 원본 브라우저와의 차이 |
//  | ES 내장 전부(Object, Function, Array, String, Number, Boolean, Symbol, BigInt, Math, JSON, Date, RegExp, Map, Set, WeakMap, WeakSet, WeakRef, FinalizationRegistry, Promise, Proxy,
//    Reflect, ArrayBuffer, SharedArrayBuffer, DataView, 타입 배열(Float16Array 포함), Iterator, AggregateError, 오류 종류, globalThis, escape, unescape, decodeURI 류, parseInt 류),
//    Intl, Atomics, WebAssembly, DisposableStack 류 | 있음 | V8(격리) | 엔진이 Node 에 든 V8 이라 원본 Chromium 과 같은 계열이다(버전은 다를 수 있다). 시험은 같은 식을 Node 본체에서 돌린 값과 견준다 |
//  | console(log, info, warn, error, debug, trace, dir, table, group, groupCollapsed, groupEnd, assert, count, countReset, time, timeLog, timeEnd) | 있음 |
//    이 스크립트(host.log) | 원본은 브라우저 콘솔이다. 여기서는 기록으로 보내고 trace·dir·table·group 은 log 와 같게 남긴다 |
//  | window, self | 있음 | 이 스크립트(globalThis 를 가리킨다) | 화면 쪽 window 의 속성(document, location 등)은 없다 |
//  | performance(now, timeOrigin 만) | 있음 | 이 스크립트 + host.call('perf.now') | mark, measure, getEntries 등은 없다. 전역 속성은 Node 24.19 처럼 접근자(get, set)다 |
//  | queueMicrotask, setTimeout, setInterval, clearTimeout, clearInterval | 있음 | 이 스크립트 + host.timer(Node 타이머) | 글자 핸들러는 실행하지 않고 EvalError 를 기록으로 남긴다(원본 CSP) |
//  | Event, CustomEvent, EventTarget, AbortController, AbortSignal, DOMException | 있음 | 이 스크립트 | 규격대로 격리 안에서 만든 것이다 |
//  | MessageEvent, MessagePort, MessageChannel, BroadcastChannel | 있음 | 이 스크립트(contextMessageScript.ts) + host.call('clone') | 메시지는 이 컨텍스트 안에서만 오간다. 메시지 값 안에 든 MessagePort 는 복제하지 못한다 |
//  | atob, btoa | 있음 | host.call('atob'·'btoa', Node 의 구현) | 인자 검사와 오류 글은 Chrome 의 것이다 |
//  | TextEncoder | 있음 | host.call('te.encode'·'te.encodeInto', Node 의 TextEncoder) | |
//  | TextDecoder | 있음 | host.call('td.*', Node 의 TextDecoder) | 쓸 수 있는 인코딩 이름은 Node(ICU)가 아는 것이다 |
//  | TextEncoderStream, TextDecoderStream | 있음 | 이 스크립트(contextStreamsScript.ts)의 변환 스트림 + 위의 인코더·디코더 | |
//  | CompressionStream, DecompressionStream | 있음 | host.callAsync('cs.write'·'cs.close') + host.call('cs.new'·'cs.release')(Node 의 같은 이름 스트림) | 출력 조각의 경계는 서버의 압축기가 정한다. 형식은 Node 가 아는 것(gzip, deflate, deflate-raw, brotli) |
//  | URL, URLSearchParams | 있음 | host.call('url.*'·'usp.*', Node 의 WHATWG URL) | 오류 문구는 Node 의 것이다 |
//  | URLPattern | 있음 | host.call('up.*', Node 24 의 URLPattern) | 패턴 오류 문구는 Node 의 것이다 |
//  | structuredClone | 있음 | host.call('clone')(구조 복제로 보냈다가 돌려받는다) | 복제할 수 없는 값(떼어 낸 ArrayBuffer 포함)은 DataCloneError |
//  | ReadableStream 외 스트림 13개(Reader, Controller, Writable, Transform, QueuingStrategy 포함) | 있음 | 컨텍스트 안 web-streams-polyfill | 폴리필이다(브라우저 내장이 아니다) |
//  | Headers, Response, Request | 있음 | 이 스크립트(contextFetchScript.ts, contextBodyScript.ts) | Request 의 상대 주소 풀이(기준 주소 없음)와 Request headers 의 금지 머리 걸러 내기가 없다. fetch 는 없다 |
//  | Blob, File, FormData | 있음 | 이 스크립트(contextBlobScript.ts) | URL.createObjectURL, FileReader 는 없다 |
//  | crypto(getRandomValues, randomUUID, subtle), Crypto, SubtleCrypto, CryptoKey | 있음 | 이 스크립트 + host.call·host.callAsync(Node 의 webcrypto) | 알고리즘은 Node 가 아는 것이다. 키는 서버 쪽에 두고 격리에는 번호만 둔다 |
//  | navigator, Navigator(language, languages, userAgent, appCodeName, appName, appVersion, product, productSub 만) | 있음 | 이 스크립트(contextClientScript.ts) + host.call('client.info') | 값은 플러그인을 띄울 때 가장 최근에 쓰인 세션의 ClientInfo(없으면 서버의 것) |
//  | 넣지 않는 것(네트워크): fetch, WebSocket, XMLHttpRequest, EventSource, WebTransport, RTCPeerConnection, navigator.sendBeacon | 없음 | - | AGENTS.md 플러그인 절 |
//  | 넣지 않는 것(화면): document, Element 와 DOM 클래스, location, history, screen, getComputedStyle, matchMedia, requestAnimationFrame, requestIdleCallback, alert·confirm·prompt, Notification, OffscreenCanvas, createImageBitmap, ImageData, CSS | 없음 | - | 화면은 플러그인 UI 인터페이스로 간다 |
//  | 넣지 않는 것(저장·파일): localStorage, sessionStorage, indexedDB, caches, cookieStore, FileReader, showOpenFilePicker | 없음 | - | AGENTS.md 플러그인 절 |
//  | 넣지 않는 것(워커): Worker, SharedWorker, Worklet, ServiceWorker | 없음 | - | 프로세스의 권한 제한이 워커를 막는다 |
//  | 채우지 못한 것: PerformanceObserver 와 PerformanceEntry 류, ErrorEvent, ProgressEvent, PromiseRejectionEvent, CloseEvent, reportError, DOMRect·DOMPoint·DOMMatrix, origin, isSecureContext | 없음 | - | 이번 지시의 목록 밖이다. 보고에 적었다 |
//  | 넣지 않는 것(서버 쪽): process, Buffer, require, module, global, setImmediate, clearImmediate | 없음 | - | 격리 안은 V8 내장뿐이다 |
const HEAD: string = String.raw`(function (host) {
    "use strict";
    // ---------- 잡아 둔 내장 ----------
    const G = globalThis;
    const {
        Object, Array, String, Number, Symbol, Map, WeakMap, Promise,
        Error, EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError,
        ArrayBuffer, Uint8Array, DataView, FinalizationRegistry, Reflect, JSON, Math,
    } = G;
    const rApply = Reflect.apply, rDefineProperty = Reflect.defineProperty, rGetPrototypeOf = Reflect.getPrototypeOf, rOwnKeys = Reflect.ownKeys,
        rGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor, rDeleteProperty = Reflect.deleteProperty;
    const objectDefineProperty = Object.defineProperty, objectCreate = Object.create, objectFreeze = Object.freeze;
    const uncurry = (fn) => (self, ...rest) => rApply(fn, self, rest);
    const getter = (proto, name) => {
        const g = rGetOwnPropertyDescriptor(proto, name).get;
        return (self) => rApply(g, self, []);
    };
    const objToString = Object.prototype.toString, hasOwnFn = Object.prototype.hasOwnProperty;
    const hasOwn = (o, k) => rApply(hasOwnFn, o, [k]);
    const tagName = (v) => rApply(String.prototype.slice, rApply(objToString, v, []), [8, -1]);
    const isArray = Array.isArray;
    const aPush = uncurry(Array.prototype.push), aSort = uncurry(Array.prototype.sort);
    const jsonParse = JSON.parse, jsonStringify = JSON.stringify;
    const fromCharCode = String.fromCharCode;
    const sCharCodeAt = uncurry(String.prototype.charCodeAt), sSlice = uncurry(String.prototype.slice), sToLowerCase = uncurry(String.prototype.toLowerCase);
    const mathFloor = Math.floor, mathMin = Math.min, mathTrunc = Math.trunc;
    const mapGet = uncurry(Map.prototype.get), mapSet = uncurry(Map.prototype.set), mapHas = uncurry(Map.prototype.has), mapDelete = uncurry(Map.prototype.delete);
    const wmGet = uncurry(WeakMap.prototype.get), wmSet = uncurry(WeakMap.prototype.set), wmHas = uncurry(WeakMap.prototype.has);
    const promiseThen = uncurry(Promise.prototype.then);
    const promiseResolve = (v) => rApply(Promise.resolve, Promise, [v]);
    const promiseReject = (v) => rApply(Promise.reject, Promise, [v]);
    const isView = ArrayBuffer.isView;
    const abByteLength = getter(ArrayBuffer.prototype, "byteLength");
    const Uint8ArrayProto = Uint8Array.prototype;
    const TypedArrayProto = rGetPrototypeOf(Uint8Array.prototype);
    const taBuffer = getter(TypedArrayProto, "buffer"), taByteOffset = getter(TypedArrayProto, "byteOffset"),
        taByteLength = getter(TypedArrayProto, "byteLength"), taLength = getter(TypedArrayProto, "length");
    const taSet = uncurry(TypedArrayProto.set), taSlice = uncurry(TypedArrayProto.slice);
    const abTransfer = ArrayBuffer.prototype.transfer;
    const dvBuffer = getter(DataView.prototype, "buffer"), dvByteOffset = getter(DataView.prototype, "byteOffset"), dvByteLength = getter(DataView.prototype, "byteLength");
    const frRegister = uncurry(FinalizationRegistry.prototype.register);
    const SymbolIterator = Symbol.iterator, SymbolToStringTag = Symbol.toStringTag;
    const isObjectLike = (v) => (typeof v === "object" && v !== null) || typeof v === "function";
    // 잡아 둔 getPrototypeOf 로 프로토타입 사슬에 proto 가 있는지 본다(전역 생성자의 instanceof 를 쓰지 않는다)
    const isInstanceOf = (v, proto) => {
        if (!isObjectLike(v)) return false;
        let p = rGetPrototypeOf(v);
        while (p !== null) {
            if (p === proto) return true;
            p = rGetPrototypeOf(p);
        }
        return false;
    };

    // 스트림 라이브러리(web-streams-polyfill)는 컨텍스트 전역에 WebStreamsPolyfill 로 올라와 있다. 잡아 두고 전역에서 지운다.
    const WSP = G.WebStreamsPolyfill;
    rDeleteProperty(G, "WebStreamsPolyfill");
    if (WSP === undefined) throw new Error("web streams library is missing");
    const RS = WSP.ReadableStream;
    const RSProto = RS.prototype;

    const def = (name, value) => objectDefineProperty(G, name, { __proto__: null, value, writable: true, enumerable: false, configurable: true });
    // 인터페이스 클래스의 표지(Symbol.toStringTag)를 붙인다. 규격(WebIDL)에서 인터페이스의 속성·메서드(정적 포함)는 열거되는데 class 문법은 열거하지 않으므로 여기서 켠다.
    // 심볼 속성(Symbol.iterator 등)은 규격에서도 열거되지 않는다.
    const enumerateMembers = (o) => {
        const keys = rOwnKeys(o);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (typeof k !== "string" || k === "constructor" || k === "prototype" || k === "name" || k === "length") continue;
            const d = rGetOwnPropertyDescriptor(o, k);
            if (d !== undefined && d.configurable) objectDefineProperty(o, k, { __proto__: null, enumerable: true });
        }
    };
    const tagOf = (C, name) => {
        objectDefineProperty(C.prototype, SymbolToStringTag, { __proto__: null, value: name, configurable: true });
        enumerateMembers(C.prototype);
        enumerateMembers(C);
    };

    // ---------- 글자 바꾸기 ----------
    const fmt = (v) => {
        try {
            if (typeof v === "string") return v.length > 20000 ? sSlice(v, 0, 20000) : v;
            if (rApply(objToString, v, []) === "[object Error]") {
                // stack 의 머리줄이 이름·메시지와 다르면(생성 뒤에 name·message 를 정한 오류 등) 이름: 메시지 를 앞에 붙여 남긴다.
                const head = String(v), st = v.stack;
                return typeof st === "string" && st !== "" ? (sSlice(st, 0, head.length) === head ? st : head + "\n" + st) : head;
            }
            const s = jsonStringify(v);
            return s === undefined ? String(v) : (s.length > 20000 ? sSlice(s, 0, 20000) : s);
        } catch (_) {
            try { return String(v); } catch (__) { return "[unprintable]"; }
        }
    };
    const log = (level, args) => {
        try {
            const strings = [];
            for (let i = 0; i < args.length; i++) aPush(strings, fmt(args[i]));
            host.log(level, jsonStringify(strings));
        } catch (_) {}
    };
    const logError = (e) => log("error", [e]);
    // 오류의 message 만 남긴다(플러그인 코드의 처리되지 않은 오류와 본체 메시지 처리 오류)
    const describeError = (e) => {
        try {
            const message = e === null || e === undefined ? undefined : e.message;
            return typeof message === "string" && message !== "" ? message : String(e);
        } catch (_) {
            return "unprintable error";
        }
    };
    const logDescribed = (e) => log("error", [describeError(e)]);
    // 버퍼 소스의 바이트(버퍼나 보기가 아니면 null). 분리된(detached) 버퍼는 빈 바이트다.
    // 근거: WebIDL "get a copy of the bytes held by the buffer source" 는 분리된 버퍼에 빈 바이트열을 돌려준다(브라우저 내장은 오류를 내지 않는다).
    const bytesOf = (v) => {
        if (!isObjectLike(v)) return null;
        let isBuffer = true;
        try { abByteLength(v); } catch (_) { isBuffer = false; }
        if (isBuffer) {
            try { return new Uint8Array(v); } catch (_) { return new Uint8Array(0); }
        }
        if (isView(v)) {
            let isTyped = true, buf;
            try { buf = taBuffer(v); } catch (_) { isTyped = false; try { buf = dvBuffer(v); } catch (__) { return null; } }
            try {
                return isTyped ? new Uint8Array(buf, taByteOffset(v), taByteLength(v)) : new Uint8Array(buf, dvByteOffset(v), dvByteLength(v));
            } catch (_) { return new Uint8Array(0); }
        }
        return null;
    };

    // ---------- 오류 ----------
    const CODES = {
        IndexSizeError: 1, HierarchyRequestError: 3, WrongDocumentError: 4, InvalidCharacterError: 5, NoModificationAllowedError: 7,
        NotFoundError: 8, NotSupportedError: 9, InvalidStateError: 11, SyntaxError: 12, InvalidModificationError: 13, NamespaceError: 14,
        InvalidAccessError: 15, TypeMismatchError: 17, SecurityError: 18, NetworkError: 19, AbortError: 20, URLMismatchError: 21,
        QuotaExceededError: 22, TimeoutError: 23, InvalidNodeTypeError: 24, DataCloneError: 25,
    };
    class DOMException extends Error {
        constructor(message = "", name = "Error") {
            super();
            let n = name;
            if (n !== null && typeof n === "object") n = n.name === undefined ? "Error" : n.name;
            const hidden = (k, value) => objectDefineProperty(this, k, { __proto__: null, value, writable: true, enumerable: false, configurable: true });
            hidden("message", String(message));
            hidden("name", String(n));
            hidden("code", hasOwn(CODES, String(n)) ? CODES[String(n)] : 0);
        }
    }
    def("DOMException", DOMException);
    const makeError = (name, message) => {
        switch (name) {
            case "TypeError": return new TypeError(message);
            case "RangeError": return new RangeError(message);
            case "SyntaxError": return new SyntaxError(message);
            case "EvalError": return new EvalError(message);
            case "ReferenceError": return new ReferenceError(message);
            case "URIError": return new URIError(message);
            case "Error": return new Error(message);
            default: return new DOMException(message, name);
        }
    };
    // host.call(op, payload): 인자와 결과는 구조 복제된 값이다. 결과는 {ok:true, v} 나 {ok:false, name, message} 이다(서버 쪽 함수는 던지지 않는다).
    const call = (op, payload) => {
        let r;
        try { r = host.call(op, payload); } catch (e) { throw asCloneError(e); }
        if (r.ok) return r.v;
        throw makeError(r.name, r.message);
    };

    const descriptorOf = (value, enumerable) => ({ __proto__: null, value, writable: true, enumerable, configurable: true });

    // ---------- 서버 쪽으로 보내는 값 ----------
    // 값을 바깥(이 격리를 띄운 프로세스)과 주고받는 일은 isolated-vm 이 구조 복제(원본 postMessage 와 같은 V8 의 직렬화)로 한다. host 함수의 인자와 결과가 그대로 복사된다.
    // 같은 버퍼를 가리키는 보기 여럿, byteOffset, 길이 0, DataView, Map, Set, Date, 오류, 순환, BigInt 를 이 파일이 따로 다루지 않는다.
    // 복제할 수 없는 값(함수, Symbol, Proxy, 떼어 낸 ArrayBuffer 등)은 호출하는 자리에서 V8 이 "... could not be cloned." 로 시작하는 TypeError 를 던진다.
    // 원본 postMessage 와 structuredClone 은 같은 자리에서 DataCloneError(DOMException)를 던지므로 그것으로 바꿔 던진다.
    const sIncludes = uncurry(String.prototype.includes);
    const asCloneError = (e) => {
        try {
            if (isInstanceOf(e, TypeError.prototype)) {
                const m = e.message;
                if (typeof m === "string" && (sIncludes(m, "could not be cloned") || sIncludes(m, "cannot be cloned"))) return new DOMException(m, "DataCloneError");
            }
        } catch (_) {}
        return e;
    };

    // ---------- console ----------
    {
        const make = (level) => (...args) => log(level, args);
        const counts = new Map();
        const timersByLabel = new Map();
        const label = (l) => (l === undefined ? "default" : String(l));
        const withFirst = (first, rest) => {
            const out = [first];
            for (let i = 0; i < rest.length; i++) aPush(out, rest[i]);
            return out;
        };
        const c = {
            log: make("log"), info: make("info"), warn: make("warn"), error: make("error"), debug: make("debug"),
            trace: make("log"), dir: make("log"), table: make("log"), group: make("log"), groupCollapsed: make("log"),
            groupEnd: () => {},
            assert: (cond, ...args) => { if (!cond) log("error", withFirst("Assertion failed", args)); },
            count: (l) => {
                const k = label(l);
                const n = (mapGet(counts, k) || 0) + 1;
                mapSet(counts, k, n);
                log("log", [k + ": " + n]);
            },
            countReset: (l) => { mapSet(counts, label(l), 0); },
            time: (l) => { const k = label(l); if (!mapHas(timersByLabel, k)) mapSet(timersByLabel, k, performanceNow()); },
            timeLog: (l, ...args) => {
                const k = label(l);
                if (!mapHas(timersByLabel, k)) { log("warn", ["Timer '" + k + "' does not exist"]); return; }
                log("log", withFirst(k + ": " + (performanceNow() - mapGet(timersByLabel, k)).toFixed(3) + " ms", args));
            },
            timeEnd: (l) => {
                const k = label(l);
                if (!mapHas(timersByLabel, k)) { log("warn", ["Timer '" + k + "' does not exist"]); return; }
                log("log", [k + ": " + (performanceNow() - mapGet(timersByLabel, k)).toFixed(3) + " ms"]);
                mapDelete(timersByLabel, k);
            },
        };
        // Node 의 전역 console 은 열거되지 않는다(enumerable false). 값을 정하는 것(writable, configurable)은 같다.
        objectDefineProperty(G, "console", { __proto__: null, value: c, writable: true, enumerable: false, configurable: true });
        G.window = G;
        G.self = G;
    }

    // ---------- performance ----------
    function performanceNow() { return call("perf.now"); }
    {
        const timeOrigin = call("perf.origin");
        // Node 24.19 의 전역 performance 는 get 과 set 이 있는 접근자다(enumerable, configurable 참). set 은 값을 갈아 끼울 뿐 데이터 속성으로 바꾸지 않는다
        // (실행해 확인함: globalThis.performance = 1 뒤에도 접근자이고 get 이 1 을 돌려준다). 이 구현도 같은 모양으로 둔다.
        let performanceValue = { now: performanceNow, timeOrigin };
        const performanceHolder = {
            get performance() { return performanceValue; },
            set performance(value) { performanceValue = value; },
        };
        const performanceDescriptor = rGetOwnPropertyDescriptor(performanceHolder, "performance");
        objectDefineProperty(G, "performance", { __proto__: null, get: performanceDescriptor.get, set: performanceDescriptor.set, enumerable: true, configurable: true });
    }

    // ---------- queueMicrotask, 타이머 ----------
    def("queueMicrotask", function queueMicrotask(callback) {
        if (typeof callback !== "function") throw new TypeError("Failed to execute 'queueMicrotask' on 'Window': parameter 1 is not of type 'Function'.");
        promiseThen(promiseResolve(undefined), () => { try { callback(); } catch (e) { logError(e); } });
    });
    const EVAL_REFUSED = "EvalError: Refused to evaluate a string as JavaScript because 'unsafe-eval' is not an allowed source of script in the following Content Security Policy directive";
    let timerSeq = 0;
    const timers = new Map();
    const addTimer = (name, handler, timeout, args, repeat) => {
        let ms = Number(timeout);
        if (!(ms > 0)) ms = 0;
        ms = mathMin(mathFloor(ms), 2147483647);
        const id = ++timerSeq;
        mapSet(timers, id, { handler, args, repeat });
        try { host.timer(id, ms, repeat); } catch (e) { mapDelete(timers, id); throw e; }
        return id;
    };
    const needArg = (name, n) => {
        if (n === 0) throw new TypeError("Failed to execute '" + name + "' on 'Window': 1 argument required, but only 0 present.");
    };
    def("setTimeout", function setTimeout(handler, timeout, ...args) {
        needArg("setTimeout", arguments.length);
        return addTimer("setTimeout", handler, timeout, args, false);
    });
    def("setInterval", function setInterval(handler, timeout, ...args) {
        needArg("setInterval", arguments.length);
        return addTimer("setInterval", handler, timeout, args, true);
    });
    const clearTimer = (id) => {
        if (typeof id !== "number") return;
        if (mapDelete(timers, id)) host.clearTimer(id);
    };
    def("clearTimeout", function clearTimeout(id) { clearTimer(id); });
    def("clearInterval", function clearInterval(id) { clearTimer(id); });
    const onTimer = (id) => {
        const rec = mapGet(timers, id);
        if (!rec) return;
        if (!rec.repeat) mapDelete(timers, id);
        if (typeof rec.handler !== "function") { log("error", [EVAL_REFUSED]); return; }
        try { rApply(rec.handler, G, rec.args); } catch (e) { logError(e); }
    };

    // ---------- Event, EventTarget ----------
    const evState = new WeakMap();
    class Event {
        constructor(type, init) {
            if (arguments.length === 0) throw new TypeError("Failed to construct 'Event': 1 argument required, but only 0 present.");
            const i = init === undefined || init === null ? {} : Object(init);
            evState.set(this, {
                type: String(type), bubbles: !!i.bubbles, cancelable: !!i.cancelable, composed: !!i.composed,
                defaultPrevented: false, stop: false, dispatching: false, target: null, currentTarget: null, timeStamp: performanceNow(),
            });
        }
        get type() { return evState.get(this).type; }
        get bubbles() { return evState.get(this).bubbles; }
        get cancelable() { return evState.get(this).cancelable; }
        get composed() { return evState.get(this).composed; }
        get defaultPrevented() { return evState.get(this).defaultPrevented; }
        get target() { return evState.get(this).target; }
        get srcElement() { return evState.get(this).target; }
        get currentTarget() { return evState.get(this).currentTarget; }
        get timeStamp() { return evState.get(this).timeStamp; }
        get isTrusted() { return false; }
        get eventPhase() { return evState.get(this).dispatching ? 2 : 0; }
        preventDefault() { const s = evState.get(this); if (s.cancelable) s.defaultPrevented = true; }
        stopPropagation() {}
        stopImmediatePropagation() { evState.get(this).stop = true; }
    }
    tagOf(Event, "Event");
    class CustomEvent extends Event {
        constructor(type, init) {
            super(type, init);
            const d = init === undefined || init === null ? undefined : Object(init).detail;
            objectDefineProperty(this, "detail", { __proto__: null, value: d === undefined ? null : d, enumerable: true, configurable: true });
        }
    }
    tagOf(CustomEvent, "CustomEvent");

    const etListeners = new WeakMap();
    class EventTarget {
        addEventListener(type, listener, options) {
            if (listener === undefined || listener === null) return;
            const t = String(type);
            let capture = false, once = false, signal;
            if (typeof options === "boolean") capture = options;
            else if (options !== undefined && options !== null && typeof options === "object") {
                capture = !!options.capture; once = !!options.once; signal = options.signal;
            }
            if (signal && signal.aborted) return;
            let m = etListeners.get(this);
            if (!m) { m = new Map(); etListeners.set(this, m); }
            let arr = m.get(t);
            if (!arr) { arr = []; m.set(t, arr); }
            for (const r of arr) if (r.listener === listener && r.capture === capture) return;
            arr.push({ listener, capture, once, removed: false });
            if (signal) signal.addEventListener("abort", () => this.removeEventListener(t, listener, capture), { once: true });
        }
        removeEventListener(type, listener, options) {
            const m = etListeners.get(this);
            if (!m) return;
            const arr = m.get(String(type));
            if (!arr) return;
            const capture = typeof options === "boolean" ? options : !!(options && options.capture);
            const i = arr.findIndex((r) => r.listener === listener && r.capture === capture);
            if (i >= 0) { arr[i].removed = true; arr.splice(i, 1); }
        }
        dispatchEvent(event) {
            if (!(event instanceof Event)) throw new TypeError("Failed to execute 'dispatchEvent' on 'EventTarget': parameter 1 is not of type 'Event'.");
            const s = evState.get(event);
            if (s.dispatching) throw new DOMException("The event is already being dispatched.", "InvalidStateError");
            s.target = this; s.currentTarget = this; s.dispatching = true; s.stop = false;
            try {
                const m = etListeners.get(this);
                const arr = m && m.get(s.type);
                if (arr) {
                    for (const r of arr.slice()) {
                        if (r.removed) continue;
                        if (r.once) this.removeEventListener(s.type, r.listener, r.capture);
                        try {
                            if (typeof r.listener === "function") r.listener.call(this, event);
                            else if (r.listener && typeof r.listener.handleEvent === "function") r.listener.handleEvent(event);
                        } catch (e) { logError(e); }
                        if (s.stop) break;
                    }
                }
            } finally {
                s.currentTarget = null; s.dispatching = false;
            }
            return !s.defaultPrevented;
        }
    }
    tagOf(EventTarget, "EventTarget");

    // ---------- AbortController, AbortSignal ----------
    const sigState = new WeakMap();
    let allowSignal = false;
    class AbortSignal extends EventTarget {
        constructor() {
            if (!allowSignal) throw new TypeError("Illegal constructor");
            super();
            sigState.set(this, { aborted: false, reason: undefined, onabort: null, hooked: false });
        }
        get aborted() { return sigState.get(this).aborted; }
        get reason() { return sigState.get(this).reason; }
        get onabort() { return sigState.get(this).onabort; }
        set onabort(fn) {
            const s = sigState.get(this);
            s.onabort = typeof fn === "function" ? fn : null;
            if (!s.hooked) {
                s.hooked = true;
                this.addEventListener("abort", (ev) => { const h = sigState.get(this).onabort; if (h) h.call(this, ev); });
            }
        }
        throwIfAborted() { const s = sigState.get(this); if (s.aborted) throw s.reason; }
        static abort(reason) { const sig = makeSignal(); signalAbort(sig, reason); return sig; }
        static timeout(ms) {
            const sig = makeSignal();
            G.setTimeout(() => signalAbort(sig, new DOMException("signal timed out", "TimeoutError")), ms);
            return sig;
        }
        static any(signals) {
            const sig = makeSignal();
            const list = Array.from(signals);
            for (const o of list) {
                if (o.aborted) { signalAbort(sig, o.reason); return sig; }
            }
            for (const o of list) o.addEventListener("abort", () => signalAbort(sig, o.reason), { once: true });
            return sig;
        }
    }
    tagOf(AbortSignal, "AbortSignal");
    function makeSignal() {
        allowSignal = true;
        try { return new AbortSignal(); } finally { allowSignal = false; }
    }
    function signalAbort(sig, reason) {
        const s = sigState.get(sig);
        if (s.aborted) return;
        s.aborted = true;
        s.reason = reason === undefined ? new DOMException("This operation was aborted", "AbortError") : reason;
        sig.dispatchEvent(new Event("abort"));
    }
    const ctrlSignal = new WeakMap();
    class AbortController {
        constructor() { ctrlSignal.set(this, makeSignal()); }
        get signal() { return ctrlSignal.get(this); }
        abort(reason) { signalAbort(ctrlSignal.get(this), reason); }
    }
    tagOf(AbortController, "AbortController");
    def("Event", Event);
    def("CustomEvent", CustomEvent);
    def("EventTarget", EventTarget);
    def("AbortSignal", AbortSignal);
    def("AbortController", AbortController);

    // ---------- atob, btoa ----------
    // 변환은 서버 쪽(같은 V8 을 가진 Node)의 atob·btoa 가 한다. 글자는 구조 복제로 널 글자까지 그대로 오간다.
    // 인자 검사와 오류 글은 원본 iframe(Chrome)의 것이다: 인자 수, Symbol, InvalidCharacterError 의 문구. 글자 바꾸기(인자의 toString·Symbol.toPrimitive 가 던지는 오류)는
    // InvalidCharacterError 로 바꾸지 않고 그대로 퍼뜨린다(WebIDL 변환이 먼저다). Symbol 은 String() 이 받아 주지만 규격의 ToString 은 TypeError 를 던진다: Chrome 의 문구를 쓴다.
    const toDOMString = (v) => {
        if (typeof v === "symbol") throw new TypeError("Cannot convert a Symbol value to a string");
        return String(v);
    };
    const hostBase64 = (op, data) => {
        try {
            return call(op, data);
        } catch (e) {
            if (isInstanceOf(e, DOMException.prototype) && e.name === "InvalidCharacterError") {
                throw new DOMException(op === "btoa"
                    ? "Failed to execute 'btoa' on 'Window': The string to be encoded contains characters outside of the Latin1 range."
                    : "Failed to execute 'atob' on 'Window': The string to be decoded is not correctly encoded.", "InvalidCharacterError");
            }
            throw e;
        }
    };
    def("atob", function atob(data) {
        if (arguments.length === 0) throw new TypeError("Failed to execute 'atob' on 'Window': 1 argument required, but only 0 present.");
        return hostBase64("atob", toDOMString(data));
    });
    def("btoa", function btoa(data) {
        if (arguments.length === 0) throw new TypeError("Failed to execute 'btoa' on 'Window': 1 argument required, but only 0 present.");
        return hostBase64("btoa", toDOMString(data));
    });

    // ---------- TextEncoder, TextDecoder ----------
    // UTF-8 변환은 서버 쪽 Node 의 TextEncoder 가 한다(짝 없는 서로게이트는 U+FFFD 로 바뀐다).
    const encodeUtf8 = (s) => call("te.encode", s);
    class TextEncoder {
        get encoding() { return "utf-8"; }
        encode(input) { return encodeUtf8(input === undefined ? "" : String(input)); }
        encodeInto(source, destination) {
            if (!isInstanceOf(destination, Uint8ArrayProto)) throw new TypeError("The \"dest\" argument must be an instance of Uint8Array.");
            const r = call("te.encodeInto", { s: String(source), n: taLength(destination) });
            taSet(destination, r.b, 0);
            return { read: r.read, written: r.written };
        }
    }
    tagOf(TextEncoder, "TextEncoder");
    const tdState = new WeakMap();
    const tdRegistry = new FinalizationRegistry((id) => { try { call("td.release", id); } catch (_) {} });
    class TextDecoder {
        constructor(label, options) {
            const o = options === undefined || options === null ? {} : Object(options);
            const r = call("td.new", { label: label === undefined ? "utf-8" : String(label), fatal: !!o.fatal, ignoreBOM: !!o.ignoreBOM });
            tdState.set(this, { id: r.id, encoding: r.encoding, fatal: !!o.fatal, ignoreBOM: !!o.ignoreBOM });
            frRegister(tdRegistry, this, r.id);
        }
        get encoding() { return tdState.get(this).encoding; }
        get fatal() { return tdState.get(this).fatal; }
        get ignoreBOM() { return tdState.get(this).ignoreBOM; }
        decode(input, options) {
            const s = tdState.get(this);
            let bytes = new Uint8Array(0);
            if (input !== undefined) {
                bytes = bytesOf(input);
                if (bytes === null) throw new TypeError("The \"input\" argument must be an instance of ArrayBuffer or ArrayBufferView.");
            }
            const o = options === undefined || options === null ? {} : Object(options);
            // 보기가 큰 버퍼의 일부여도 그 바이트만 복사해 보낸다(구조 복제는 보기가 가리키는 버퍼 전체를 복사한다)
            return call("td.decode", { id: s.id, b: taSlice(bytes), stream: !!o.stream });
        }
    }
    tagOf(TextDecoder, "TextDecoder");
    def("TextEncoder", TextEncoder);
    def("TextDecoder", TextDecoder);

    // ---------- URL, URLSearchParams ----------
    const urlState = new WeakMap();
    const uspState = new WeakMap();
    const serializeList = (list) => call("usp.serialize", list);
    // 글자를 그대로 서버 쪽 Node 의 URLSearchParams 에 준다(규격의 USVString 변환도 거기서 된다).
    const parseQuery = (s) => call("usp.parse", s);
    const needArgs = (cls, n, have) => {
        if (have < n) throw new TypeError("Failed to construct '" + cls + "': " + n + " argument" + (n > 1 ? "s" : "") + " required, but only " + have + " present.");
    };
    class URLSearchParams {
        constructor(init) {
            let list = [];
            if (init === undefined) list = [];
            else if (init instanceof URLSearchParams) list = uspState.get(init).list.map((p) => [p[0], p[1]]);
            else if (init !== null && typeof init === "object") {
                if (typeof init[Symbol.iterator] === "function") {
                    for (const pair of init) {
                        const p = Array.from(pair);
                        if (p.length !== 2) throw new TypeError("Failed to construct 'URLSearchParams': Each query pair must be an iterable [name, value] tuple");
                        list.push([String(p[0]), String(p[1])]);
                    }
                } else {
                    for (const k of Object.keys(init)) list.push([k, String(init[k])]);
                }
            } else {
                list = parseQuery(String(init));
            }
            uspState.set(this, { list, url: null });
        }
        get size() { return uspState.get(this).list.length; }
        append(name, value) {
            needArgs("URLSearchParams", 2, arguments.length);
            uspState.get(this).list.push([String(name), String(value)]);
            changed(this);
        }
        delete(name, value) {
            const st = uspState.get(this);
            const n = String(name);
            if (arguments.length >= 2 && value !== undefined) {
                const v = String(value);
                st.list = st.list.filter((p) => !(p[0] === n && p[1] === v));
            } else {
                st.list = st.list.filter((p) => p[0] !== n);
            }
            changed(this);
        }
        get(name) {
            const n = String(name);
            const p = uspState.get(this).list.find((q) => q[0] === n);
            return p ? p[1] : null;
        }
        getAll(name) {
            const n = String(name);
            return uspState.get(this).list.filter((q) => q[0] === n).map((q) => q[1]);
        }
        has(name, value) {
            const n = String(name);
            const list = uspState.get(this).list;
            if (arguments.length >= 2 && value !== undefined) {
                const v = String(value);
                return list.some((q) => q[0] === n && q[1] === v);
            }
            return list.some((q) => q[0] === n);
        }
        set(name, value) {
            needArgs("URLSearchParams", 2, arguments.length);
            const st = uspState.get(this);
            const n = String(name), v = String(value);
            const i = st.list.findIndex((q) => q[0] === n);
            if (i < 0) st.list.push([n, v]);
            else {
                st.list[i][1] = v;
                st.list = st.list.filter((q, j) => j <= i || q[0] !== n);
            }
            changed(this);
        }
        sort() {
            const st = uspState.get(this);
            st.list = st.list.map((p, i) => [p, i]).sort((a, b) => (a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[1] - b[1])).map((x) => x[0]);
            changed(this);
        }
        forEach(callback, thisArg) {
            if (typeof callback !== "function") throw new TypeError("Failed to execute 'forEach' on 'URLSearchParams': parameter 1 is not of type 'Function'.");
            const list = uspState.get(this).list;
            for (let i = 0; i < list.length; i++) callback.call(thisArg, list[i][1], list[i][0], this);
        }
        *entries() {
            const list = uspState.get(this).list;
            for (let i = 0; i < list.length; i++) yield [list[i][0], list[i][1]];
        }
        *keys() {
            const list = uspState.get(this).list;
            for (let i = 0; i < list.length; i++) yield list[i][0];
        }
        *values() {
            const list = uspState.get(this).list;
            for (let i = 0; i < list.length; i++) yield list[i][1];
        }
        toString() { return serializeList(uspState.get(this).list); }
    }
    objectDefineProperty(URLSearchParams.prototype, SymbolIterator, { __proto__: null, value: URLSearchParams.prototype.entries, writable: true, configurable: true });
    tagOf(URLSearchParams, "URLSearchParams");
    function changed(sp) {
        const st = uspState.get(sp);
        if (!st.url) return;
        const us = urlState.get(st.url);
        us.c = call("url.set", [us.c.href, "search", serializeList(st.list)]);
    }
    class URL {
        constructor(url, base) {
            needArgs("URL", 1, arguments.length);
            urlState.set(this, { c: call("url.parse", [String(url), base === undefined ? null : String(base)]), sp: null });
        }
        get origin() { return urlState.get(this).c.origin; }
        get searchParams() {
            const us = urlState.get(this);
            if (!us.sp) {
                const sp = new URLSearchParams();
                const st = uspState.get(sp);
                st.list = parseQuery(us.c.search);
                st.url = this;
                us.sp = sp;
            }
            return us.sp;
        }
        toString() { return urlState.get(this).c.href; }
        toJSON() { return urlState.get(this).c.href; }
        static canParse(url, base) {
            needArgs("URL", 1, arguments.length);
            return call("url.canParse", [String(url), base === undefined ? null : String(base)]);
        }
        static parse(url, base) {
            needArgs("URL", 1, arguments.length);
            const args = [String(url), base === undefined ? null : String(base)];
            if (!call("url.canParse", args)) return null;
            return new URL(args[0], args[1] === null ? undefined : args[1]);
        }
    }
    const URL_PROPS = ["href", "protocol", "username", "password", "host", "hostname", "port", "pathname", "search", "hash"];
    for (let pi = 0; pi < URL_PROPS.length; pi++) {
        const prop = URL_PROPS[pi];
        objectDefineProperty(URL.prototype, prop, {
            __proto__: null,
            get() { return urlState.get(this).c[prop]; },
            set(value) {
                const us = urlState.get(this);
                us.c = call("url.set", [us.c.href, prop, String(value)]);
                if (us.sp && (prop === "search" || prop === "href")) uspState.get(us.sp).list = parseQuery(us.c.search);
            },
            enumerable: true, configurable: true,
        });
    }
    objectDefineProperty(URL.prototype, "origin", { __proto__: null, enumerable: true });
    tagOf(URL, "URL");
    def("URL", URL);
    def("URLSearchParams", URLSearchParams);

    // ---------- structuredClone ----------
    // transfer 에 든 ArrayBuffer 는 복제한 뒤 떼어 낸다.
    def("structuredClone", function structuredClone(value, options) {
        if (arguments.length === 0) throw new TypeError("Failed to execute 'structuredClone' on 'Window': 1 argument required, but only 0 present.");
        const transfer = options === undefined || options === null ? undefined : options.transfer;
        const moved = [];
        if (transfer !== undefined && transfer !== null) {
            const n = transfer.length;
            for (let i = 0; i < n; i++) {
                const item = transfer[i];
                let isBuffer = true;
                try { abByteLength(item); } catch (_) { isBuffer = false; }
                if (!isBuffer) throw new DOMException("Value not transferable", "DataCloneError");
                for (let j = 0; j < moved.length; j++) {
                    if (moved[j] === item) throw new DOMException("ArrayBuffer at index " + i + " is a duplicate of an earlier ArrayBuffer.", "DataCloneError");
                }
                aPush(moved, item);
            }
        }
        // 서버 쪽 함수에 보냈다가 돌려받는다: 인자와 결과가 구조 복제로 복사되는 것이 곧 구조 복제다(최상위 값을 객체로 감싼다: isolated-vm 은 최상위 형식 있는 배열을 따로 복사해 Float16Array 를 모른다).
        const clone = call("clone", { value }).value;
        for (let i = 0; i < moved.length; i++) rApply(abTransfer, moved[i], []);
        return clone;
    });

    // ---------- 스트림(원본 iframe 에 있는 전역. 컨텍스트 안의 web-streams-polyfill 구현) ----------
    const STREAM_NAMES = [
        "ReadableStream", "ReadableStreamDefaultReader", "ReadableStreamBYOBReader", "ReadableStreamDefaultController", "ReadableByteStreamController",
        "ReadableStreamBYOBRequest", "WritableStream", "WritableStreamDefaultWriter", "WritableStreamDefaultController", "TransformStream",
        "TransformStreamDefaultController", "ByteLengthQueuingStrategy", "CountQueuingStrategy",
    ];
    for (let si = 0; si < STREAM_NAMES.length; si++) def(STREAM_NAMES[si], WSP[STREAM_NAMES[si]]);

    // ---------- crypto ----------
    let allowCrypto = false;
    const keyState = new WeakMap();
    const keyRegistry = new FinalizationRegistry((id) => { try { call("key.release", id); } catch (_) {} });
    const illegal = () => { if (!allowCrypto) throw new TypeError("Illegal constructor"); };
    const create = (C) => { allowCrypto = true; try { return new C(); } finally { allowCrypto = false; } };
    class CryptoKey {
        constructor() { illegal(); }
        get type() { return keyState.get(this).type; }
        get extractable() { return keyState.get(this).extractable; }
        get algorithm() { return keyState.get(this).algorithm; }
        get usages() { return keyState.get(this).usages; }
    }
    tagOf(CryptoKey, "CryptoKey");
    // 서버 쪽이 돌려준 결과에서 {$k, ...} 를 CryptoKey 로 바꾼다. 바이트(ArrayBuffer, 보기)는 구조 복제로 이미 이 격리의 객체다.
    const decodeResult = (v) => {
        if (v === null || typeof v !== "object") return v;
        if (isView(v) || tagName(v) === "ArrayBuffer") return v;
        if (isArray(v)) return v.map(decodeResult);
        if (hasOwn(v, "$k")) {
            const key = create(CryptoKey);
            wmSet(keyState, key, { id: v.$k, type: v.type, extractable: v.extractable, algorithm: v.algorithm, usages: v.usages });
            frRegister(keyRegistry, key, v.$k);
            return key;
        }
        const out = {};
        for (const k of Object.keys(v)) objectDefineProperty(out, k, descriptorOf(decodeResult(v[k]), true));
        return out;
    };
    // subtle 에 줄 인자를 JSON 으로 바꾼다. 키는 {$k: 번호}, undefined 는 {$u: 1}, 바이트는 {$b: 번호}(번호는 stash 의 자리. 그 바이트만 복사해 stash 에 담아 따로 보낸다).
    const encodeArg = (stash) => (_k, v) => {
        if (v === undefined) return { $u: 1 };
        if (v !== null && typeof v === "object") {
            const ks = wmGet(keyState, v);
            if (ks !== undefined) return { $k: ks.id };
            const bytes = bytesOf(v);
            if (bytes !== null) { aPush(stash, taSlice(bytes)); return { $b: stash.length - 1 }; }
        }
        return v;
    };
    const asyncPending = new Map();
    let asyncSeq = 0;
    const onAsyncResult = (reqId, r) => {
        const p = mapGet(asyncPending, reqId);
        if (!p) return;
        mapDelete(asyncPending, reqId);
        try {
            if (r.ok) p.resolve(decodeResult(r.v));
            else p.reject(makeError(r.name, r.message));
        } catch (e) { p.reject(e); }
    };
    // 서버 쪽에서 끝나는 데 시간이 걸리는 일(subtle, 압축 스트림)을 부른다. 결과는 onAsyncResult 가 약속에 채운다.
    const hostAsync = (op, payload) => new Promise((resolve, reject) => {
        const reqId = ++asyncSeq;
        mapSet(asyncPending, reqId, { resolve, reject });
        try { host.callAsync(reqId, op, payload); } catch (e) { mapDelete(asyncPending, reqId); throw asCloneError(e); }
    });
    const SUBTLE = ["digest", "encrypt", "decrypt", "sign", "verify", "generateKey", "deriveKey", "deriveBits", "importKey", "exportKey", "wrapKey", "unwrapKey"];
    class SubtleCrypto { constructor() { illegal(); } }
    tagOf(SubtleCrypto, "SubtleCrypto");
    for (let mi = 0; mi < SUBTLE.length; mi++) {
        const m = SUBTLE[mi];
        objectDefineProperty(SubtleCrypto.prototype, m, {
            __proto__: null,
            value: { [m](...args) {
                try {
                    if (this !== subtle) throw new TypeError("Illegal invocation");
                    const stash = [];
                    return hostAsync(m, { json: jsonStringify(args, encodeArg(stash)), bytes: stash });
                } catch (e) {
                    return promiseReject(e);
                }
            } }[m],
            writable: true, enumerable: true, configurable: true,
        });
    }
    const INTEGER_VIEWS = ["Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "BigInt64Array", "BigUint64Array"];
    const isIntegerView = (view) => {
        if (!isView(view)) return false;
        const name = tagName(view);
        for (let i = 0; i < INTEGER_VIEWS.length; i++) if (INTEGER_VIEWS[i] === name) return true;
        return false;
    };
    const subtle = create(SubtleCrypto);
    class Crypto {
        constructor() { illegal(); }
        get subtle() { return subtle; }
        getRandomValues(view) {
            if (!isIntegerView(view)) {
                throw new DOMException("The data argument must be an integer-type TypedArray", "TypeMismatchError");
            }
            const length = taByteLength(view);
            if (length > 65536) {
                throw new DOMException("The ArrayBufferView's byte length (" + length + ") exceeds the number of bytes of entropy available via this API (65536)", "QuotaExceededError");
            }
            taSet(new Uint8Array(taBuffer(view), taByteOffset(view), length), call("crypto.random", length), 0);
            return view;
        }
        randomUUID() { return call("crypto.uuid", ""); }
    }
    tagOf(Crypto, "Crypto");
    def("Crypto", Crypto);
    def("SubtleCrypto", SubtleCrypto);
    def("CryptoKey", CryptoKey);
    {
        // Node 24.19 의 전역 crypto 는 get 만 있는 접근자다(enumerable, configurable 참, set 없음).
        const cryptoValue = create(Crypto);
        const cryptoHolder = { get crypto() { return cryptoValue; } };
        objectDefineProperty(G, "crypto", { __proto__: null, get: rGetOwnPropertyDescriptor(cryptoHolder, "crypto").get, set: undefined, enumerable: true, configurable: true });
    }

    // Node 의 전역에서 아래 여덟 개는 열거된다(enumerable true). 클래스와 URL 등은 열거되지 않는다(위 def). 나머지 속성은 그대로 두고 열거만 켠다.
    {
        const enumerated = ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask", "atob", "btoa", "structuredClone"];
        for (let i = 0; i < enumerated.length; i++) objectDefineProperty(G, enumerated[i], { __proto__: null, enumerable: true });
    }
`

const TAIL: string = String.raw`

    // ---------- 본체와 주고받기(다리 코드가 쓴다) ----------
    let receiver = null;
    // 다리 코드의 hostSend. 보낼 수 없는 값이면 오류를 던진다(원본 postMessage 의 DataCloneError 자리).
    // 메시지를 host.send(message) 로 그대로 넘긴다. 구조 복제로 복사된다(바이트도 글자로 바꾸지 않는다). 서버 쪽 함수는 던지지 않고 실패하면 {name, message} 를 돌려준다.
    const guestSend = (payload) => {
        let r;
        try { r = host.send(payload); } catch (e) { throw asCloneError(e); }
        if (r !== null) throw makeError(r.name, r.message);
    };
    const setReceiver = (fn) => { receiver = fn; };
    // 부모가 보낸 메시지(구조 복제로 이 격리에 복사돼 온 값)를 다리 코드에 넘긴다. 항상 undefined 를 돌려준다.
    const receive = (message) => {
        try {
            const fn = receiver;
            if (fn === null) return;
            const result = fn(message);
            promiseThen(promiseResolve(result), undefined, logDescribed);
        } catch (e) { logDescribed(e); }
    };
    // 다리 코드를 돌린다. 끝나면 host.bridgeReady() 로 플러그인 코드를 시작하게 한다.
    const boot = (bridgeFunction) => {
        try {
            const result = bridgeFunction(guestSend, setReceiver);
            promiseThen(promiseResolve(result), () => { try { host.bridgeReady(); } catch (e) { logDescribed(e); } }, logDescribed);
        } catch (e) { logDescribed(e); }
    };
    // 플러그인 코드를 돌린다. 거부는 오류 로그로 남기고 샌드박스는 산다.
    const run = (starter) => {
        try {
            const result = starter();
            promiseThen(promiseResolve(result), undefined, logDescribed);
        } catch (e) { logDescribed(e); }
    };

    return objectFreeze({ __proto__: null, onTimer, onAsyncResult, receive, boot, run });
})`

// 이어 붙이는 차례가 뜻을 가진다: Blob·File·FormData(iterToArray 등 공용 도우미) -> Headers -> 본문·Response·Request -> 변환 스트림 -> 메시지 -> URLPattern·navigator -> ClientInfo 기본 언어
export const CONTEXT_GLOBALS_SCRIPT: string = HEAD + CONTEXT_BLOB_SCRIPT + CONTEXT_FETCH_SCRIPT + CONTEXT_BODY_SCRIPT + CONTEXT_STREAMS_SCRIPT + CONTEXT_MESSAGE_SCRIPT + CONTEXT_CLIENT_SCRIPT + CONTEXT_LOCALE_SCRIPT + TAIL
