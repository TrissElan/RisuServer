// 플러그인 컨텍스트 안에서 도는 Headers(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각). 본문(Body)·Response·Request 는 contextBodyScript.ts 가 만든다.
// 바깥 객체를 하나도 쓰지 않는다.
// 원본: GUEST_BRIDGE_SCRIPT 의 `new Response(val.value, val.init)` = reference/src/ts/plugins/apiV3/factory.ts:131-136,
//   본체 쪽 모양 = reference/src/ts/plugins/apiV3/factory.ts:553-563, 플러그인이 받는 자리 = reference/src/ts/plugins/apiV3/risuai.d.ts:1561 (nativeFetch)
// 원본 iframe 의 Headers 는 브라우저(Chrome)가 준다. 같은 입력에 같은 결과가 나오도록 WHATWG Fetch 표준대로 만든다.
// 오류 문구는 Chrome 식으로 맞췄다(원본이 Chrome iframe 이라는 추정. 시험은 오류 이름만 비교한다).
//
// 이 조각은 contextBlobScript.ts 뒤에 들어간다(iterToArray 를 거기서 가져다 쓴다). contextGlobalsScript.ts 에서 정의한 이름을 쓴다:
//   def, tagOf, rApply, rOwnKeys, rGetOwnPropertyDescriptor, aPush, aSort, sCharCodeAt, sSlice, sToLowerCase, wmGet, wmSet, SymbolIterator, isObjectLike
// 규칙: 메서드는 잡아 둔 것을 rApply 로 부른다. for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다. 서술자는 { __proto__: null, ... } 로 쓴다.
export const CONTEXT_FETCH_SCRIPT: string = String.raw`
    // ---------- Headers ----------
    const hdrState = new WeakMap();
    const hdrOf = (self) => {
        const st = isObjectLike(self) ? wmGet(hdrState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    const needHdrArgs = (method, have, n) => {
        if (have < n) throw new TypeError("Failed to execute '" + method + "' on 'Headers': " + n + " argument" + (n > 1 ? "s" : "") + " required, but only " + have + " present.");
    };
    // 토큰 글자: ! # $ % & ' * + - . ^ _ (백틱) | ~ 숫자 영문
    const isTokenCode = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 33 || (c >= 35 && c <= 39) || c === 42 || c === 43 || c === 45 || c === 46 || c === 94 || c === 95 || c === 96 || c === 124 || c === 126;
    const checkHeaderName = (name) => {
        const s = String(name);
        if (s.length === 0) throw new TypeError("Failed to execute on 'Headers': Invalid name");
        for (let i = 0; i < s.length; i++) {
            if (!isTokenCode(sCharCodeAt(s, i))) throw new TypeError("Failed to execute on 'Headers': Invalid name");
        }
        return sToLowerCase(s);
    };
    const isHttpSpace = (c) => c === 9 || c === 10 || c === 13 || c === 32;
    const normHeaderValue = (value) => {
        const s = String(value);
        let a = 0, b = s.length;
        while (a < b && isHttpSpace(sCharCodeAt(s, a))) a++;
        while (b > a && isHttpSpace(sCharCodeAt(s, b - 1))) b--;
        const t = sSlice(s, a, b);
        for (let i = 0; i < t.length; i++) {
            const c = sCharCodeAt(t, i);
            if (c === 0 || c === 10 || c === 13 || c > 255) throw new TypeError("Failed to execute on 'Headers': Invalid value");
        }
        return t;
    };
    const appendHeader = (st, name, value) => {
        const n = checkHeaderName(name);
        const v = normHeaderValue(value);
        aPush(st.list, [n, v]);
    };
    const fillHeaders = (st, init) => {
        if (!isObjectLike(init)) throw new TypeError("Failed to construct 'Headers': The provided value is not of type '(record<ByteString, ByteString> or sequence<sequence<ByteString>>)'.");
        const other = wmGet(hdrState, init);
        if (other !== undefined) {
            for (let i = 0; i < other.list.length; i++) aPush(st.list, [other.list[i][0], other.list[i][1]]);
            return;
        }
        const method = init[SymbolIterator];
        if (method !== undefined && method !== null) {
            if (typeof method !== "function") throw new TypeError("Failed to construct 'Headers': The provided value is not iterable");
            const pairs = iterToArray(init, method);
            for (let i = 0; i < pairs.length; i++) {
                const p = iterToArray(pairs[i]);
                if (p.length !== 2) throw new TypeError("Failed to construct 'Headers': Invalid value");
                appendHeader(st, p[0], p[1]);
            }
        } else {
            const keys = rOwnKeys(init);
            for (let i = 0; i < keys.length; i++) {
                const key = keys[i];
                if (typeof key !== "string") continue;
                const d = rGetOwnPropertyDescriptor(init, key);
                if (d !== undefined && d.enumerable) appendHeader(st, key, init[key]);
            }
        }
    };
    // 이름 순으로 정렬하고 같은 이름은 ', ' 로 잇는다(set-cookie 는 따로따로)
    const sortedHeaders = (st) => {
        const names = [];
        for (let i = 0; i < st.list.length; i++) {
            const n = st.list[i][0];
            let known = false;
            for (let j = 0; j < names.length; j++) if (names[j] === n) { known = true; break; }
            if (!known) aPush(names, n);
        }
        aSort(names, (a, b) => (a < b ? -1 : a > b ? 1 : 0));
        const out = [];
        for (let i = 0; i < names.length; i++) {
            const n = names[i];
            let joined = null;
            for (let j = 0; j < st.list.length; j++) {
                if (st.list[j][0] !== n) continue;
                if (n === "set-cookie") aPush(out, [n, st.list[j][1]]);
                else joined = joined === null ? st.list[j][1] : joined + ", " + st.list[j][1];
            }
            if (joined !== null) aPush(out, [n, joined]);
        }
        return out;
    };
    class Headers {
        constructor(init) {
            const st = { list: [] };
            wmSet(hdrState, this, st);
            if (init !== undefined) fillHeaders(st, init);
        }
        append(name, value) {
            needHdrArgs("append", arguments.length, 2);
            appendHeader(hdrOf(this), name, value);
        }
        delete(name) {
            needHdrArgs("delete", arguments.length, 1);
            const st = hdrOf(this);
            const n = checkHeaderName(name);
            const kept = [];
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] !== n) aPush(kept, st.list[i]);
            st.list = kept;
        }
        get(name) {
            needHdrArgs("get", arguments.length, 1);
            const st = hdrOf(this);
            const n = checkHeaderName(name);
            let out = null;
            for (let i = 0; i < st.list.length; i++) {
                if (st.list[i][0] === n) out = out === null ? st.list[i][1] : out + ", " + st.list[i][1];
            }
            return out;
        }
        getSetCookie() {
            const st = hdrOf(this);
            const out = [];
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] === "set-cookie") aPush(out, st.list[i][1]);
            return out;
        }
        has(name) {
            needHdrArgs("has", arguments.length, 1);
            const st = hdrOf(this);
            const n = checkHeaderName(name);
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] === n) return true;
            return false;
        }
        set(name, value) {
            needHdrArgs("set", arguments.length, 2);
            const st = hdrOf(this);
            const n = checkHeaderName(name);
            const v = normHeaderValue(value);
            const kept = [];
            let placed = false;
            for (let i = 0; i < st.list.length; i++) {
                if (st.list[i][0] === n) {
                    if (!placed) { aPush(kept, [n, v]); placed = true; }
                } else aPush(kept, st.list[i]);
            }
            if (!placed) aPush(kept, [n, v]);
            st.list = kept;
        }
        forEach(callback, thisArg) {
            needHdrArgs("forEach", arguments.length, 1);
            if (typeof callback !== "function") throw new TypeError("Failed to execute 'forEach' on 'Headers': The callback provided as parameter 1 is not a function.");
            const list = sortedHeaders(hdrOf(this));
            for (let i = 0; i < list.length; i++) rApply(callback, thisArg, [list[i][1], list[i][0], this]);
        }
        *entries() {
            const list = sortedHeaders(hdrOf(this));
            for (let i = 0; i < list.length; i++) yield [list[i][0], list[i][1]];
        }
        *keys() {
            const list = sortedHeaders(hdrOf(this));
            for (let i = 0; i < list.length; i++) yield list[i][0];
        }
        *values() {
            const list = sortedHeaders(hdrOf(this));
            for (let i = 0; i < list.length; i++) yield list[i][1];
        }
    }
    objectDefineProperty(Headers.prototype, SymbolIterator, { __proto__: null, value: Headers.prototype.entries, writable: true, configurable: true });
    tagOf(Headers, "Headers");
    def("Headers", Headers);

`
