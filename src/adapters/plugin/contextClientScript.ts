// 플러그인 컨텍스트 안의 URLPattern 과 navigator(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각).
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절(플러그인이 쓰는 전역 가운데 네트워크·파일·화면과 상관없는 것)
//  - URLPattern: 서버 쪽 Node(24)의 URLPattern 이 한다(call 의 up.*). 서버가 패턴 객체를 쥐고 이 컨텍스트에는 번호와 읽기 전용 성분 글자만 있다. exec 의 결과는 값 객체다.
//    패턴이 틀렸을 때의 오류 글은 Node 의 것이다(Chrome 과 다를 수 있다. 시험은 오류 이름만 비교한다). 한 컨텍스트가 쥘 수 있는 패턴 수에는 한도가 있다(sandboxChild.ts MAX_PATTERNS).
//  - navigator: 읽기 전용 값만 둔다. language, languages, userAgent 는 플러그인을 띄울 때 가장 최근에 쓰인 세션의 브라우저 값이다(없으면 서버의 것. AGENTS.md 순수 서버 기반이라서 생기는 차이).
//    language 는 뒤의 contextLocaleScript.ts 가 Intl·로캘 메서드의 기본값에도 쓴다.
//    appCodeName, appName, product, productSub 은 브라우저가 늘 같은 값으로 주는 것이고, appVersion 은 userAgent 에서 맨 앞 "Mozilla/" 를 뗀 것이다(Chrome 규칙).
//    화면(maxTouchPoints, userAgentData 등)과 네트워크(onLine, connection), 장비(hardwareConcurrency, deviceMemory), 저장(cookieEnabled, storage), 권한(permissions, clipboard)에 닿는 것은 넣지 않는다.
//
// 이 조각은 contextGlobalsScript.ts 에서 정의한 이름을 쓴다:
//   def, tagOf, G, call, rApply, objectDefineProperty, rGetOwnPropertyDescriptor, objectFreeze, frRegister, FinalizationRegistry, isObjectLike, isInstanceOf, URL, sSlice, wmSet, wmHas
// 규칙: 메서드는 잡아 둔 것을 rApply 로 부른다. for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다. 서술자는 { __proto__: null, ... } 로 쓴다.
export const CONTEXT_CLIENT_SCRIPT: string = String.raw`
    // ---------- URLPattern ----------
    const patState = new WeakMap();
    const patRegistry = new FinalizationRegistry((id) => { try { call("up.release", id); } catch (_) {} });
    const PATTERN_INIT_KEYS = ["protocol", "username", "password", "hostname", "port", "pathname", "search", "hash", "baseURL"];
    // 규격의 URLPatternInput: 글자이거나 URLPatternInit 사전. 사전은 알려진 이름의 글자 값만 서버로 보낸다.
    const patternInput = (v) => {
        if (typeof v === "string") return v;
        if (!isObjectLike(v)) return String(v);
        const out = {};
        for (let i = 0; i < PATTERN_INIT_KEYS.length; i++) {
            const k = PATTERN_INIT_KEYS[i];
            if (v[k] !== undefined) objectDefineProperty(out, k, { __proto__: null, value: String(v[k]), writable: true, enumerable: true, configurable: true });
        }
        return out;
    };
    const patOf = (self) => {
        const st = isObjectLike(self) ? wmGet(patState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    class URLPattern {
        // new URLPattern(input, options) 또는 new URLPattern(input, baseURL, options). input 이 없으면 모든 성분이 "*" 이다.
        constructor(input, baseURLOrOptions, options) {
            let base = null, opts = null;
            if (typeof baseURLOrOptions === "string" || (isObjectLike(baseURLOrOptions) && isInstanceOf(baseURLOrOptions, URL.prototype))) {
                base = String(baseURLOrOptions);
                if (options !== undefined && options !== null) opts = { ignoreCase: !!options.ignoreCase };
            } else if (baseURLOrOptions !== undefined && baseURLOrOptions !== null) {
                opts = { ignoreCase: !!baseURLOrOptions.ignoreCase };
            }
            let r;
            try {
                r = call("up.new", { input: input === undefined ? {} : patternInput(input), base, options: opts });
            } catch (e) {
                if (isInstanceOf(e, TypeError.prototype)) throw new TypeError("Failed to construct 'URLPattern': " + e.message);
                throw e;
            }
            wmSet(patState, this, r);
            frRegister(patRegistry, this, r.id);
        }
        get protocol() { return patOf(this).protocol; }
        get username() { return patOf(this).username; }
        get password() { return patOf(this).password; }
        get hostname() { return patOf(this).hostname; }
        get port() { return patOf(this).port; }
        get pathname() { return patOf(this).pathname; }
        get search() { return patOf(this).search; }
        get hash() { return patOf(this).hash; }
        get hasRegExpGroups() { return patOf(this).hasRegExpGroups; }
        test(input, baseURL) { return runPattern(this, "test", input, baseURL); }
        exec(input, baseURL) { return runPattern(this, "exec", input, baseURL); }
    }
    function runPattern(self, method, input, baseURL) {
        const st = patOf(self);
        const base = baseURL === undefined ? null : String(baseURL);
        try {
            return call("up.run", { id: st.id, method, input: input === undefined ? {} : patternInput(input), base });
        } catch (e) {
            if (isInstanceOf(e, TypeError.prototype)) throw new TypeError("Failed to execute '" + method + "' on 'URLPattern': " + e.message);
            throw e;
        }
    }
    tagOf(URLPattern, "URLPattern");
    def("URLPattern", URLPattern);

    // ---------- navigator ----------
    const navInfo = call("client.info");
    const navLanguages = objectFreeze(navInfo.languages);
    let allowNavigator = false;
    const navBrand = new WeakMap();
    const brand = (self) => { if (!isObjectLike(self) || !wmHas(navBrand, self)) throw new TypeError("Illegal invocation"); };
    class Navigator {
        constructor() { if (!allowNavigator) throw new TypeError("Illegal constructor"); wmSet(navBrand, this, true); }
        get language() { brand(this); return navInfo.language; }
        get languages() { brand(this); return navLanguages; }
        get userAgent() { brand(this); return navInfo.userAgent; }
        get appCodeName() { brand(this); return "Mozilla"; }
        get appName() { brand(this); return "Netscape"; }
        get appVersion() { brand(this); return sSlice(navInfo.userAgent, 0, 8) === "Mozilla/" ? sSlice(navInfo.userAgent, 8) : navInfo.userAgent; }
        get product() { brand(this); return "Gecko"; }
        get productSub() { brand(this); return "20030107"; }
    }
    tagOf(Navigator, "Navigator");
    def("Navigator", Navigator);
    {
        allowNavigator = true;
        let navigatorValue;
        try { navigatorValue = new Navigator(); } finally { allowNavigator = false; }
        // 전역 navigator 는 get 만 있는 접근자다(Node 24.19 와 Chrome 모두 같다).
        const holder = { get navigator() { return navigatorValue; } };
        objectDefineProperty(G, "navigator", { __proto__: null, get: rGetOwnPropertyDescriptor(holder, "navigator").get, set: undefined, enumerable: true, configurable: true });
    }
`
