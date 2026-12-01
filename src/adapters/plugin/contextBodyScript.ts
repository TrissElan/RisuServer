// 플러그인 컨텍스트 안에서 도는 본문(Body), Response, Request(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각).
// 바깥 객체를 하나도 쓰지 않는다: 스트림은 컨텍스트 안의 web-streams-polyfill, 글자 바꾸기는 서버 쪽 Node 의 TextEncoder 를 call 로 부른다.
// 원본: GUEST_BRIDGE_SCRIPT 의 `new Response(val.value, val.init)` = reference/src/ts/plugins/apiV3/factory.ts:131-136,
//   본체 쪽 모양 = reference/src/ts/plugins/apiV3/factory.ts:553-563, 플러그인이 받는 자리 = reference/src/ts/plugins/apiV3/risuai.d.ts:1561 (nativeFetch)
// 원본 iframe 의 Response, Request 는 브라우저(Chrome)가 준다. 같은 입력에 같은 결과가 나오도록 WHATWG Fetch 표준대로 만든다.
// 오류 문구는 Chrome 식으로 맞췄다(원본이 Chrome iframe 이라는 추정. 시험은 오류 이름만 비교한다).
// Request 는 값 객체다. 네트워크로 보내는 fetch 는 AGENTS.md 플러그인 절에 따라 넣지 않는다.
// 채우지 않은 것: Request 의 상대 주소 풀이(원본 iframe 은 srcdoc 이라 부모 페이지의 주소를 물려받지만 이 컨텍스트에는 기준 주소가 없다), Request headers 의 금지된 머리 이름 걸러 내기(Chrome 은 request 가드로 걸러 낸다).
//
// 이 조각은 contextBlobScript.ts, contextFetchScript.ts(Headers) 뒤에 들어간다. 거기와 contextGlobalsScript.ts 에서 정의한 이름을 쓴다:
//   def, tagOf, G, rApply, rDefineProperty, objectCreate, aPush, sCharCodeAt, sSlice, sToLowerCase, wmGet, wmSet, wmHas, promiseThen, promiseResolve, promiseReject, jsonParse, jsonStringify,
//   getter, hasOwn, abByteLength, taBuffer, taByteOffset, taByteLength, taLength, taSet, taSlice, bytesOf, uspState, URL, URLSearchParams, TextDecoder, encodeUtf8, decodeUtf8, decodeUtf8Raw,
//   RS, RSProto, WSP, AbortController, AbortSignal, Headers, isTokenCode, isObjectLike, isInstanceOf, Blob 쪽의 isBlob, blobOf, blobType, mimeSerialize, makeBlobObject, isFormData, fdOf, FormData,
//   encodeMultipart, parseMultipart, headerParams, sIndexOf
// 규칙: 메서드는 잡아 둔 것을 rApply 로 부른다. for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다. 서술자는 { __proto__: null, ... } 로 쓴다.
export const CONTEXT_BODY_SCRIPT: string = String.raw`
    // ---------- 본문(Response 와 Request 가 함께 쓰는 Body) ----------
    // 상태 st 는 { headers, hasBody, bytes, stream, used }. body 가 없으면 hasBody 가 거짓이고, 있으면 bytes(처음 읽기 전의 바이트·글자 body) 나 stream 중 하나가 쓰인다.
    const copyBytes = (src) => {
        const out = new Uint8Array(taLength(src));
        taSet(out, src, 0);
        return out;
    };
    const rsGetReader = RSProto.getReader, rsTee = RSProto.tee;
    const rsLocked = getter(RSProto, "locked");
    const rdrRead = WSP.ReadableStreamDefaultReader.prototype.read;
    const isDisturbed = (stream) => hasOwn(stream, "_disturbed") && stream._disturbed === true;
    const sToUpperCase = uncurry(String.prototype.toUpperCase);
    const hdrGet = Headers.prototype.get, hdrHas = Headers.prototype.has, hdrAppend = Headers.prototype.append;
    // 규격의 extract a body. 돌려주는 type 은 Content-Type 으로 넣을 값(없으면 null)이다.
    const extractBody = (body, who, jsonType) => {
        let bytes = null, stream = null, type = null;
        if (typeof body === "string") {
            bytes = encodeUtf8(body);
            type = jsonType !== undefined ? jsonType : "text/plain;charset=UTF-8";
        } else if (isObjectLike(body) && wmHas(uspState, body)) {
            bytes = encodeUtf8(rApply(URLSearchParams.prototype.toString, body, []));
            type = "application/x-www-form-urlencoded;charset=UTF-8";
        } else if (isBlob(body)) {
            bytes = copyBytes(blobOf(body).bytes);
            type = blobOf(body).type === "" ? null : blobOf(body).type;
        } else if (isFormData(body)) {
            const m = encodeMultipart(fdOf(body).list);
            bytes = m.bytes;
            type = m.type;
        } else if (isObjectLike(body) && isInstanceOf(body, RSProto)) {
            if (rsLocked(body) || isDisturbed(body)) throw new TypeError("Failed to construct '" + who + "': " + who + " body object should not be disturbed or locked");
            stream = body;
        } else {
            const raw = bytesOf(body);
            if (raw !== null) bytes = copyBytes(raw);
            else {
                bytes = encodeUtf8(String(body));
                type = "text/plain;charset=UTF-8";
            }
        }
        return { bytes, stream, type };
    };
    const bodyUsedOf = (st) => st.used || (st.stream !== null && isDisturbed(st.stream));
    // 바이트·글자 body 는 처음 읽을 때 조각 하나짜리 ReadableStream 을 만든다.
    const bodyStreamOf = (st) => {
        if (!st.hasBody) return null;
        if (st.stream === null) {
            const bytes = st.bytes === null ? new Uint8Array(0) : st.bytes;
            st.bytes = null;
            const stream = new RS({
                start(controller) {
                    if (bytes.length > 0) controller.enqueue(bytes);
                    controller.close();
                },
            });
            st.stream = stream;
            if (st.used) {
                rApply(rsGetReader, stream, []);
                rDefineProperty(stream, "_disturbed", { __proto__: null, value: true, writable: true, enumerable: true, configurable: true });
            }
        }
        return st.stream;
    };
    const readAll = async (stream) => {
        const reader = rApply(rsGetReader, stream, []);
        const chunks = [];
        let total = 0;
        for (;;) {
            const r = await rApply(rdrRead, reader, []);
            if (r.done) break;
            const chunk = r.value;
            if (!isInstanceOf(chunk, Uint8ArrayProto)) throw new TypeError("Received non-Uint8Array chunk");
            aPush(chunks, chunk);
            total += taLength(chunk);
        }
        const out = new Uint8Array(total);
        let offset = 0;
        for (let i = 0; i < chunks.length; i++) {
            taSet(out, chunks[i], offset);
            offset += taLength(chunks[i]);
        }
        return out;
    };
    // 읽기 메서드가 쓴다. bodyUsed 이거나 스트림이 잠겨 있으면 TypeError.
    const consumeBody = (st, who) => {
        if (!st.hasBody) return promiseResolve(new Uint8Array(0));
        if (st.used || (st.stream !== null && (rsLocked(st.stream) || isDisturbed(st.stream)))) {
            return promiseReject(new TypeError("Failed to execute on '" + who + "': body stream already read"));
        }
        st.used = true;
        if (st.stream === null) {
            const bytes = st.bytes;
            st.bytes = null;
            return promiseResolve(bytes);
        }
        return readAll(st.stream);
    };
    // 바이트가 정확히 한 ArrayBuffer 인지(보기가 큰 버퍼의 일부이면 그 부분만 복사한다)
    const exactBuffer = (bytes) => (taByteOffset(bytes) === 0 && taByteLength(bytes) === abByteLength(taBuffer(bytes)) ? taBuffer(bytes) : taBuffer(taSlice(bytes)));
    const bodyText = (st, who) => promiseThen(consumeBody(st, who), decodeUtf8);
    const bodyJson = (st, who) => promiseThen(consumeBody(st, who), (bytes) => jsonParse(decodeUtf8(bytes)));
    const bodyArrayBuffer = (st, who) => promiseThen(consumeBody(st, who), exactBuffer);
    const bodyBytes = (st, who) => promiseThen(consumeBody(st, who), (bytes) => bytes);
    const bodyBlob = (st, who) => promiseThen(consumeBody(st, who), (bytes) => {
        const type = rApply(hdrGet, st.headers, ["content-type"]);
        return makeBlobObject(bytes, type === null ? "" : blobType(mimeSerialize(type)));
    });
    // Content-Type 가 multipart/form-data 나 application/x-www-form-urlencoded 일 때 읽을 수 있다(규격의 consume body 의 FormData 갈래).
    const bodyFormData = (st, who) => promiseThen(consumeBody(st, who), (bytes) => {
        const type = rApply(hdrGet, st.headers, ["content-type"]);
        if (type === null) throw new TypeError("Failed to fetch");
        const semi = sIndexOf(type, ";");
        let essence = sToLowerCase(semi < 0 ? type : sSlice(type, 0, semi));
        let a = 0, b = essence.length;
        while (a < b && (essence[a] === " " || essence[a] === "\t")) a++;
        while (b > a && (essence[b - 1] === " " || essence[b - 1] === "\t")) b--;
        essence = sSlice(essence, a, b);
        if (essence === "multipart/form-data") {
            const params = headerParams(type);
            if (!hasOwn(params, "boundary") || params.boundary === "") throw new TypeError("Failed to fetch");
            return parseMultipart(bytes, params.boundary);
        }
        if (essence === "application/x-www-form-urlencoded") {
            const form = new FormData();
            const list = wmGet(uspState, new URLSearchParams(decodeUtf8Raw(bytes))).list;
            for (let i = 0; i < list.length; i++) aPush(fdOf(form).list, [list[i][0], list[i][1]]);
            return form;
        }
        throw new TypeError("Failed to fetch");
    });
    // clone 의 본문 상태: 읽기 전의 바이트는 복사하고, 스트림은 둘로 가른다.
    const cloneBodyState = (st) => {
        let bytes = null, stream = null;
        if (st.hasBody) {
            if (st.stream === null) bytes = copyBytes(st.bytes);
            else {
                const pair = rApply(rsTee, st.stream, []);
                st.stream = pair[0];
                stream = pair[1];
            }
        }
        return { hasBody: st.hasBody, bytes, stream, used: false };
    };

    // ---------- Response ----------
    const rspState = new WeakMap();
    const rspOf = (self) => {
        const st = isObjectLike(self) ? wmGet(rspState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    const isNullBodyStatus = (s) => s === 101 || s === 103 || s === 204 || s === 205 || s === 304;
    const toStatus = (x) => {
        let n = Number(x);
        n = n !== n || n === Infinity || n === -Infinity ? 0 : mathTrunc(n) % 65536;
        if (n < 0) n += 65536;
        if (n < 200 || n > 599) throw new RangeError("Failed to construct 'Response': The status provided (" + n + ") is outside the range [200, 599].");
        return n;
    };
    const checkReason = (s) => {
        for (let i = 0; i < s.length; i++) {
            const c = sCharCodeAt(s, i);
            if (!(c === 9 || (c >= 32 && c <= 126) || (c >= 128 && c <= 255))) throw new TypeError("Failed to construct 'Response': Invalid statusText");
        }
        return s;
    };
    const initResponse = (self, body, init, jsonType) => {
        let status = 200, statusText = "", headers = null;
        if (init !== undefined && init !== null) {
            if (!isObjectLike(init)) throw new TypeError("Failed to construct 'Response': The provided value is not of type 'ResponseInit'.");
            const h = init.headers;
            if (h !== undefined) headers = new Headers(h);
            const s = init.status;
            if (s !== undefined) status = toStatus(s);
            const t = init.statusText;
            if (t !== undefined) statusText = checkReason(String(t));
        }
        if (headers === null) headers = new Headers();
        let bytes = null, stream = null, hasBody = false;
        if (body !== undefined && body !== null) {
            hasBody = true;
            const ex = extractBody(body, "Response", jsonType);
            bytes = ex.bytes;
            stream = ex.stream;
            if (isNullBodyStatus(status)) throw new TypeError("Failed to construct 'Response': Response with null body status cannot have body");
            if (ex.type !== null && !rApply(hdrHas, headers, ["content-type"])) rApply(hdrAppend, headers, ["content-type", ex.type]);
        }
        wmSet(rspState, self, { type: "default", url: "", redirected: false, status, statusText, headers, hasBody, bytes, stream, used: false });
    };
    const makeResponse = (st) => {
        const self = objectCreate(ResponseProto);
        wmSet(rspState, self, st);
        return self;
    };
    class Response {
        constructor(body, init) {
            initResponse(this, body, init, undefined);
        }
        get type() { return rspOf(this).type; }
        get url() { return rspOf(this).url; }
        get redirected() { return rspOf(this).redirected; }
        get status() { return rspOf(this).status; }
        get ok() { const s = rspOf(this).status; return s >= 200 && s <= 299; }
        get statusText() { return rspOf(this).statusText; }
        get headers() { return rspOf(this).headers; }
        get body() { return bodyStreamOf(rspOf(this)); }
        get bodyUsed() { return bodyUsedOf(rspOf(this)); }
        text() { return bodyText(rspOf(this), "Response"); }
        json() { return bodyJson(rspOf(this), "Response"); }
        arrayBuffer() { return bodyArrayBuffer(rspOf(this), "Response"); }
        bytes() { return bodyBytes(rspOf(this), "Response"); }
        blob() { return bodyBlob(rspOf(this), "Response"); }
        formData() { return bodyFormData(rspOf(this), "Response"); }
        clone() {
            const st = rspOf(this);
            if (bodyUsedOf(st)) throw new TypeError("Failed to execute 'clone' on 'Response': Response body is already used");
            const body = cloneBodyState(st);
            return makeResponse({
                type: st.type, url: st.url, redirected: st.redirected, status: st.status, statusText: st.statusText,
                headers: new Headers(st.headers), hasBody: body.hasBody, bytes: body.bytes, stream: body.stream, used: false,
            });
        }
        static error() {
            return makeResponse({ type: "error", url: "", redirected: false, status: 0, statusText: "", headers: new Headers(), hasBody: false, bytes: null, stream: null, used: false });
        }
        static json(data, init) {
            if (arguments.length === 0) throw new TypeError("Failed to execute 'json' on 'Response': 1 argument required, but only 0 present.");
            const text = jsonStringify(data);
            if (text === undefined) throw new TypeError("Failed to execute 'json' on 'Response': The data is not JSON serializable");
            const self = objectCreate(ResponseProto);
            initResponse(self, text, init, "application/json");
            return self;
        }
        static redirect(url, status) {
            if (arguments.length === 0) throw new TypeError("Failed to execute 'redirect' on 'Response': 1 argument required, but only 0 present.");
            const code = status === undefined ? 302 : Number(status);
            if (!(code === 301 || code === 302 || code === 303 || code === 307 || code === 308)) {
                throw new RangeError("Failed to execute 'redirect' on 'Response': Invalid status code " + code);
            }
            const href = new URL(String(url)).href;
            const self = objectCreate(ResponseProto);
            initResponse(self, null, { status: code, headers: [["location", href]] }, undefined);
            return self;
        }
    }
    const ResponseProto = Response.prototype;
    tagOf(Response, "Response");
    def("Response", Response);

    // ---------- Request ----------
    const reqState = new WeakMap();
    const reqOf = (self) => {
        const st = isObjectLike(self) ? wmGet(reqState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    const MODES = ["same-origin", "no-cors", "cors", "navigate"];
    const CREDENTIALS = ["omit", "same-origin", "include"];
    const CACHES = ["default", "no-store", "reload", "no-cache", "force-cache", "only-if-cached"];
    const REDIRECTS = ["follow", "error", "manual"];
    const REFERRER_POLICIES = ["", "no-referrer", "no-referrer-when-downgrade", "same-origin", "origin", "strict-origin", "origin-when-cross-origin", "strict-origin-when-cross-origin", "unsafe-url"];
    const enumValue = (v, list, typeName) => {
        const s = String(v);
        for (let i = 0; i < list.length; i++) if (list[i] === s) return s;
        throw new TypeError("Failed to construct 'Request': The provided value '" + s + "' is not a valid enum value of type " + typeName + ".");
    };
    const normalizeMethod = (m) => {
        const s = String(m);
        let token = s.length > 0;
        for (let i = 0; i < s.length; i++) if (!isTokenCode(sCharCodeAt(s, i))) token = false;
        if (!token) throw new TypeError("Failed to construct 'Request': '" + s + "' is not a valid HTTP method.");
        const u = sToUpperCase(s);
        if (u === "CONNECT" || u === "TRACE" || u === "TRACK") throw new TypeError("Failed to construct 'Request': '" + s + "' HTTP method is unsupported.");
        return u === "DELETE" || u === "GET" || u === "HEAD" || u === "OPTIONS" || u === "POST" || u === "PUT" ? u : s;
    };
    // 새 신호가 source 를 따른다(Request 의 signal 은 init 에 준 신호 자체가 아니라 그것을 따르는 새 신호다)
    const followSignal = (source) => {
        const controller = new AbortController();
        if (source !== null) {
            if (source.aborted) controller.abort(source.reason);
            else source.addEventListener("abort", () => { controller.abort(source.reason); }, { once: true });
        }
        return controller.signal;
    };
    const makeRequest = (st) => {
        const self = objectCreate(RequestProto);
        wmSet(reqState, self, st);
        return self;
    };
    class Request {
        constructor(input, init) {
            if (arguments.length === 0) throw new TypeError("Failed to construct 'Request': 1 argument required, but only 0 present.");
            if (init !== undefined && init !== null && !isObjectLike(init)) throw new TypeError("Failed to construct 'Request': The provided value is not of type 'RequestInit'.");
            const o = init === undefined || init === null ? {} : init;
            const from = isObjectLike(input) ? wmGet(reqState, input) : undefined;
            let st;
            if (from !== undefined) {
                if (bodyUsedOf(from)) throw new TypeError("Failed to construct 'Request': Cannot construct a Request with a Request object that has already been used.");
                st = {
                    url: from.url, method: from.method, headers: new Headers(from.headers), mode: from.mode, credentials: from.credentials, cache: from.cache, redirect: from.redirect,
                    referrer: from.referrer, referrerPolicy: from.referrerPolicy, integrity: from.integrity, keepalive: from.keepalive, duplex: "half",
                    hasBody: from.hasBody, bytes: null, stream: null, used: false, signal: null,
                };
            } else {
                const text = String(input);
                let parsed;
                try { parsed = new URL(text); } catch (_) { throw new TypeError("Failed to construct 'Request': Failed to parse URL from " + text); }
                if (parsed.username !== "" || parsed.password !== "") throw new TypeError("Failed to construct 'Request': Request cannot be constructed from a URL that includes credentials: " + text);
                st = {
                    url: parsed.href, method: "GET", headers: new Headers(), mode: "cors", credentials: "same-origin", cache: "default", redirect: "follow",
                    referrer: "about:client", referrerPolicy: "", integrity: "", keepalive: false, duplex: "half",
                    hasBody: false, bytes: null, stream: null, used: false, signal: null,
                };
            }
            if (o.method !== undefined) st.method = normalizeMethod(o.method);
            if (o.mode !== undefined) {
                st.mode = enumValue(o.mode, MODES, "RequestMode");
                if (st.mode === "navigate") throw new TypeError("Failed to construct 'Request': Cannot construct a Request with a RequestInit whose mode member is set as 'navigate'.");
            }
            if (o.credentials !== undefined) st.credentials = enumValue(o.credentials, CREDENTIALS, "RequestCredentials");
            if (o.cache !== undefined) st.cache = enumValue(o.cache, CACHES, "RequestCache");
            if (o.redirect !== undefined) st.redirect = enumValue(o.redirect, REDIRECTS, "RequestRedirect");
            if (o.referrerPolicy !== undefined) st.referrerPolicy = enumValue(o.referrerPolicy, REFERRER_POLICIES, "ReferrerPolicy");
            if (o.duplex !== undefined) st.duplex = enumValue(o.duplex, ["half"], "RequestDuplex");
            if (o.integrity !== undefined) st.integrity = String(o.integrity);
            if (o.keepalive !== undefined) st.keepalive = !!o.keepalive;
            if (o.referrer !== undefined) {
                const r = String(o.referrer);
                if (r === "" || r === "about:client") st.referrer = r;
                else {
                    try { st.referrer = new URL(r).href; } catch (_) { throw new TypeError("Failed to construct 'Request': Invalid referrer URL " + r); }
                }
            }
            if (o.headers !== undefined) st.headers = new Headers(o.headers);
            let source = from !== undefined ? from.signal : null;
            if (o.signal !== undefined) {
                if (o.signal !== null && !isInstanceOf(o.signal, AbortSignal.prototype)) throw new TypeError("Failed to construct 'Request': Failed to read the 'signal' property from 'RequestInit': Failed to convert value to 'AbortSignal'.");
                source = o.signal;
            }
            // 본문: init 에 body 가 있으면 그것, null 이면 없앤다, 없으면 입력 Request 의 것을 넘겨받는다(넘겨준 쪽은 읽은 것으로 친다).
            const noBodyMethod = st.method === "GET" || st.method === "HEAD";
            if (o.body !== undefined && o.body !== null) {
                if (noBodyMethod) throw new TypeError("Failed to construct 'Request': Request with GET/HEAD method cannot have body.");
                const ex = extractBody(o.body, "Request", undefined);
                if (ex.stream !== null && o.duplex !== "half") throw new TypeError("Failed to construct 'Request': The \u0060duplex\u0060 member must be specified for a request with a streaming body");
                st.hasBody = true;
                st.bytes = ex.bytes;
                st.stream = ex.stream;
                if (ex.type !== null && !rApply(hdrHas, st.headers, ["content-type"])) rApply(hdrAppend, st.headers, ["content-type", ex.type]);
            } else if (o.body === null) {
                st.hasBody = false;
            } else if (from !== undefined && from.hasBody) {
                if (noBodyMethod) throw new TypeError("Failed to construct 'Request': Request with GET/HEAD method cannot have body.");
                st.stream = bodyStreamOf(from);
                from.used = true;
            }
            st.signal = followSignal(source);
            wmSet(reqState, this, st);
        }
        get method() { return reqOf(this).method; }
        get url() { return reqOf(this).url; }
        get headers() { return reqOf(this).headers; }
        get destination() { reqOf(this); return ""; }
        get referrer() { return reqOf(this).referrer; }
        get referrerPolicy() { return reqOf(this).referrerPolicy; }
        get mode() { return reqOf(this).mode; }
        get credentials() { return reqOf(this).credentials; }
        get cache() { return reqOf(this).cache; }
        get redirect() { return reqOf(this).redirect; }
        get integrity() { return reqOf(this).integrity; }
        get keepalive() { return reqOf(this).keepalive; }
        get isReloadNavigation() { reqOf(this); return false; }
        get isHistoryNavigation() { reqOf(this); return false; }
        get signal() { return reqOf(this).signal; }
        get duplex() { return reqOf(this).duplex; }
        get body() { return bodyStreamOf(reqOf(this)); }
        get bodyUsed() { return bodyUsedOf(reqOf(this)); }
        text() { return bodyText(reqOf(this), "Request"); }
        json() { return bodyJson(reqOf(this), "Request"); }
        arrayBuffer() { return bodyArrayBuffer(reqOf(this), "Request"); }
        bytes() { return bodyBytes(reqOf(this), "Request"); }
        blob() { return bodyBlob(reqOf(this), "Request"); }
        formData() { return bodyFormData(reqOf(this), "Request"); }
        clone() {
            const st = reqOf(this);
            if (bodyUsedOf(st)) throw new TypeError("Failed to execute 'clone' on 'Request': Request body is already used");
            const body = cloneBodyState(st);
            return makeRequest({
                url: st.url, method: st.method, headers: new Headers(st.headers), mode: st.mode, credentials: st.credentials, cache: st.cache, redirect: st.redirect,
                referrer: st.referrer, referrerPolicy: st.referrerPolicy, integrity: st.integrity, keepalive: st.keepalive, duplex: st.duplex,
                hasBody: body.hasBody, bytes: body.bytes, stream: body.stream, used: false, signal: followSignal(st.signal),
            });
        }
    }
    const RequestProto = Request.prototype;
    tagOf(Request, "Request");
    def("Request", Request);
`
