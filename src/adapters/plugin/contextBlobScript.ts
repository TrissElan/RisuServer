// 플러그인 컨텍스트 안에서 도는 Blob, File, FormData(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각. Headers·Response·Request 를 만드는 contextFetchScript.ts 보다 앞에 들어간다).
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절(플러그인이 쓰는 전역 가운데 네트워크·파일·화면과 상관없는 것)
// 동작의 기준은 웹 표준(WHATWG File API, XHR 의 FormData)이다. 오류 문구는 Chrome 식이다(시험은 오류 이름만 비교한다).
// 바깥 객체를 하나도 쓰지 않는다: 바이트는 이 컨텍스트의 Uint8Array 이고, 글자 바꾸기만 서버 쪽 함수(call 의 te.encode)를 부른다.
// Node 와 Chromium 이 다르다고 알려진 자리: Node 의 Blob 은 줄바꿈 'native' 를 서버의 줄바꿈으로 바꾼다. 여기서는 브라우저가 도는 플랫폼의 것(client.info 의 eol)으로 바꾼다.
// Blob 의 URL.createObjectURL 은 화면(문서)에 닿는 일이라 넣지 않는다. FileReader, 파일 시스템 접근은 넣지 않는다.
//
// 이 조각은 contextGlobalsScript.ts 의 (function (host) { ... }) 안, URL·TextDecoder·스트림 정의 뒤에 들어간다. 거기서 정의한 이름을 쓴다:
//   def, tagOf, G, rApply, rGetPrototypeOf, rOwnKeys, objectCreate, objectDefineProperty, aPush, sCharCodeAt, sSlice, sToLowerCase, wmGet, wmSet, wmHas, promiseResolve, promiseReject,
//   Uint8Array, Uint8ArrayProto, TypedArrayProto, taLength, taSet, taSlice, bytesOf, call, encodeUtf8, TextDecoder, RS, isObjectLike, isInstanceOf, SymbolIterator, DOMException, mathTrunc, mathMin
// 규칙: 메서드는 잡아 둔 것을 rApply 로 부른다. for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다. 서술자는 { __proto__: null, ... } 로 쓴다.
export const CONTEXT_BLOB_SCRIPT: string = String.raw`
    // ---------- 공용 도우미 ----------
    const taSubarray = uncurry(TypedArrayProto.subarray);
    const dateNow = Date.now;
    // 반복 가능한 것을 배열로 푼다(반복자 규약을 직접 따른다)
    const iterToArray = (obj, method) => {
        if (!isObjectLike(obj)) throw new TypeError("The provided value is not iterable");
        const fn = method === undefined ? obj[SymbolIterator] : method;
        if (typeof fn !== "function") throw new TypeError("The provided value is not iterable");
        const it = rApply(fn, obj, []);
        if (!isObjectLike(it)) throw new TypeError("Result of the Symbol.iterator method is not an object");
        const next = it.next;
        const out = [];
        for (;;) {
            const r = rApply(next, it, []);
            if (!isObjectLike(r)) throw new TypeError("Iterator result is not an object");
            if (r.done) break;
            aPush(out, r.value);
        }
        return out;
    };
    const decodeUtf8 = (bytes) => new TextDecoder().decode(bytes);
    // 규격의 "UTF-8 decode without BOM": 맨 앞의 BOM 도 글자로 남긴다
    const decodeUtf8Raw = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    const concatBytes = (list) => {
        let total = 0;
        for (let i = 0; i < list.length; i++) total += taLength(list[i]);
        const out = new Uint8Array(total);
        let offset = 0;
        for (let i = 0; i < list.length; i++) {
            taSet(out, list[i], offset);
            offset += taLength(list[i]);
        }
        return out;
    };
    // 줄바꿈(CRLF, CR, LF)을 eol 로 바꾼다
    const replaceLineEndings = (s, eol) => {
        let out = "", start = 0;
        for (let i = 0; i < s.length; i++) {
            const c = sCharCodeAt(s, i);
            if (c === 13 || c === 10) {
                out += sSlice(s, start, i) + eol;
                if (c === 13 && i + 1 < s.length && sCharCodeAt(s, i + 1) === 10) i++;
                start = i + 1;
            }
        }
        return out + sSlice(s, start);
    };
    const toLongLong = (v) => {
        const n = Number(v);
        return n !== n ? 0 : mathTrunc(n);
    };

    // ---------- Blob ----------
    const blobState = new WeakMap();
    const blobOf = (self) => {
        const st = isObjectLike(self) ? wmGet(blobState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    const isBlob = (v) => isObjectLike(v) && wmHas(blobState, v);
    // 규격: 유형은 U+0020~U+007E 만 담을 수 있고 소문자로 바뀐다. 그 밖의 글자가 있으면 빈 글자다.
    const blobType = (t) => {
        const s = String(t);
        for (let i = 0; i < s.length; i++) {
            const c = sCharCodeAt(s, i);
            if (c < 0x20 || c > 0x7e) return "";
        }
        return sToLowerCase(s);
    };
    // 생성자 이름(File 이 Blob 의 생성자를 부를 때 오류 글에 File 이 나오도록)
    let blobCtorName = "Blob";
    const buildBlobBytes = (ctor, parts, endings) => {
        let list = [];
        if (parts !== undefined) {
            if (!isObjectLike(parts) || typeof parts[SymbolIterator] !== "function") throw new TypeError("Failed to construct '" + ctor + "': The provided value cannot be converted to a sequence.");
            list = iterToArray(parts);
        }
        const pieces = [];
        for (let i = 0; i < list.length; i++) {
            const part = list[i];
            if (isBlob(part)) { aPush(pieces, blobOf(part).bytes); continue; }
            const raw = bytesOf(part);
            if (raw !== null) { aPush(pieces, taSlice(raw)); continue; }
            if (typeof part === "symbol") throw new TypeError("Cannot convert a Symbol value to a string");
            let s = String(part);
            if (endings === "native") s = replaceLineEndings(s, call("client.info").eol);
            aPush(pieces, encodeUtf8(s));
        }
        return concatBytes(pieces);
    };
    const makeBlobObject = (bytes, type) => {
        const self = objectCreate(Blob.prototype);
        wmSet(blobState, self, { bytes, type });
        return self;
    };
    class Blob {
        constructor(blobParts, options) {
            const ctor = blobCtorName;
            blobCtorName = "Blob";
            let endings = "transparent", type = "";
            if (options !== undefined && options !== null) {
                if (!isObjectLike(options)) throw new TypeError("Failed to construct '" + ctor + "': The provided value is not of type '" + (ctor === "File" ? "FilePropertyBag" : "BlobPropertyBag") + "'.");
                const e = options.endings;
                if (e !== undefined) {
                    endings = String(e);
                    if (endings !== "transparent" && endings !== "native") throw new TypeError("Failed to construct '" + ctor + "': The provided value '" + endings + "' is not a valid enum value of type EndingType.");
                }
                if (options.type !== undefined) type = blobType(options.type);
            }
            wmSet(blobState, this, { bytes: buildBlobBytes(ctor, blobParts, endings), type });
        }
        get size() { return taLength(blobOf(this).bytes); }
        get type() { return blobOf(this).type; }
        slice(start, end, contentType) {
            const st = blobOf(this);
            const size = taLength(st.bytes);
            const rel = (v, dflt) => {
                if (v === undefined) return dflt;
                const n = toLongLong(v);
                return n < 0 ? (size + n < 0 ? 0 : size + n) : (n > size ? size : n);
            };
            const from = rel(start, 0), to = rel(end, size);
            const bytes = to > from ? taSubarray(st.bytes, from, to) : new Uint8Array(0);
            return makeBlobObject(bytes, contentType === undefined ? "" : blobType(contentType));
        }
        text() {
            try { return promiseResolve(decodeUtf8(blobOf(this).bytes)); } catch (e) { return promiseReject(e); }
        }
        arrayBuffer() {
            try { return promiseResolve(taBuffer(taSlice(blobOf(this).bytes))); } catch (e) { return promiseReject(e); }
        }
        bytes() {
            try { return promiseResolve(taSlice(blobOf(this).bytes)); } catch (e) { return promiseReject(e); }
        }
        stream() {
            const bytes = blobOf(this).bytes;
            let offset = 0;
            return new RS({
                pull(controller) {
                    if (offset >= taLength(bytes)) { controller.close(); return; }
                    const n = mathMin(65536, taLength(bytes) - offset);
                    controller.enqueue(taSlice(bytes, offset, offset + n));
                    offset += n;
                },
            });
        }
    }
    tagOf(Blob, "Blob");
    def("Blob", Blob);

    // ---------- File ----------
    const fileState = new WeakMap();
    const fileOf = (self) => {
        const st = isObjectLike(self) ? wmGet(fileState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    const isFile = (v) => isObjectLike(v) && wmHas(fileState, v);
    class File extends Blob {
        constructor(fileBits, fileName, options) {
            if (arguments.length < 2) throw new TypeError("Failed to construct 'File': 2 arguments required, but only " + arguments.length + " present.");
            blobCtorName = "File";
            try { super(fileBits, options); } finally { blobCtorName = "Blob"; }
            let lastModified;
            if (options !== undefined && options !== null && options.lastModified !== undefined) lastModified = toLongLong(options.lastModified);
            else lastModified = dateNow();
            wmSet(fileState, this, { name: String(fileName), lastModified });
        }
        get name() { return fileOf(this).name; }
        get lastModified() { return fileOf(this).lastModified; }
        get webkitRelativePath() { fileOf(this); return ""; }
    }
    tagOf(File, "File");
    def("File", File);
    // Blob 의 바이트를 가진 File 을 만든다(FormData 가 Blob 을 담을 때)
    const makeFileFrom = (blob, name, lastModified) => {
        const self = objectCreate(File.prototype);
        const st = blobOf(blob);
        wmSet(blobState, self, { bytes: st.bytes, type: st.type });
        wmSet(fileState, self, { name, lastModified });
        return self;
    };

    // ---------- FormData ----------
    const fdState = new WeakMap();
    const fdOf = (self) => {
        const st = isObjectLike(self) ? wmGet(fdState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    const isFormData = (v) => isObjectLike(v) && wmHas(fdState, v);
    const needFdArgs = (method, have, n) => {
        if (have < n) throw new TypeError("Failed to execute '" + method + "' on 'FormData': " + n + " argument" + (n > 1 ? "s" : "") + " required, but only " + have + " present.");
    };
    // 이름은 USVString 이다(짝 없는 서로게이트는 서버 쪽 인코더가 바꿔 주므로 여기서는 글자만 만든다)
    const fdName = (name) => String(name);
    // 값을 항목 값으로 바꾼다: Blob 은 File 이 되고(이미 File 이고 파일 이름이 없으면 그대로), 나머지는 글자가 된다.
    const fdValue = (method, value, filename, have) => {
        if (isBlob(value)) {
            if (filename !== undefined) return makeFileFrom(value, String(filename), isFile(value) ? fileOf(value).lastModified : dateNow());
            if (isFile(value)) return value;
            return makeFileFrom(value, "blob", dateNow());
        }
        if (have >= 3) throw new TypeError("Failed to execute '" + method + "' on 'FormData': parameter 2 is not of type 'Blob'.");
        return String(value);
    };
    class FormData {
        constructor(form) {
            if (form !== undefined) throw new TypeError("Failed to construct 'FormData': parameter 1 is not of type 'HTMLFormElement'.");
            wmSet(fdState, this, { list: [] });
        }
        append(name, value, filename) {
            needFdArgs("append", arguments.length, 2);
            const st = fdOf(this);
            aPush(st.list, [fdName(name), fdValue("append", value, filename, arguments.length)]);
        }
        delete(name) {
            needFdArgs("delete", arguments.length, 1);
            const st = fdOf(this);
            const n = fdName(name);
            const kept = [];
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] !== n) aPush(kept, st.list[i]);
            st.list = kept;
        }
        get(name) {
            needFdArgs("get", arguments.length, 1);
            const st = fdOf(this);
            const n = fdName(name);
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] === n) return st.list[i][1];
            return null;
        }
        getAll(name) {
            needFdArgs("getAll", arguments.length, 1);
            const st = fdOf(this);
            const n = fdName(name);
            const out = [];
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] === n) aPush(out, st.list[i][1]);
            return out;
        }
        has(name) {
            needFdArgs("has", arguments.length, 1);
            const st = fdOf(this);
            const n = fdName(name);
            for (let i = 0; i < st.list.length; i++) if (st.list[i][0] === n) return true;
            return false;
        }
        set(name, value, filename) {
            needFdArgs("set", arguments.length, 2);
            const st = fdOf(this);
            const n = fdName(name);
            const v = fdValue("set", value, filename, arguments.length);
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
            needFdArgs("forEach", arguments.length, 1);
            if (typeof callback !== "function") throw new TypeError("Failed to execute 'forEach' on 'FormData': The callback provided as parameter 1 is not a function.");
            const st = fdOf(this);
            for (let i = 0; i < st.list.length; i++) rApply(callback, thisArg, [st.list[i][1], st.list[i][0], this]);
        }
        *entries() {
            const st = fdOf(this);
            for (let i = 0; i < st.list.length; i++) yield [st.list[i][0], st.list[i][1]];
        }
        *keys() {
            const st = fdOf(this);
            for (let i = 0; i < st.list.length; i++) yield st.list[i][0];
        }
        *values() {
            const st = fdOf(this);
            for (let i = 0; i < st.list.length; i++) yield st.list[i][1];
        }
    }
    objectDefineProperty(FormData.prototype, SymbolIterator, { __proto__: null, value: FormData.prototype.entries, writable: true, configurable: true });
    tagOf(FormData, "FormData");
    def("FormData", FormData);

    // ---------- multipart/form-data 쓰기와 읽기(Request·Response 의 본문이 쓴다) ----------
    // 규격(HTML 의 multipart/form-data encoding algorithm): 이름과 값의 줄바꿈은 CRLF 로, 이름과 파일 이름의 CR, LF, 큰따옴표는 %0D, %0A, %22 로 바꾼다.
    const escapeDisposition = (s) => {
        let out = "";
        for (let i = 0; i < s.length; i++) {
            const c = sCharCodeAt(s, i);
            out += c === 10 ? "%0A" : c === 13 ? "%0D" : c === 34 ? "%22" : s[i];
        }
        return out;
    };
    // escapeDisposition 의 반대: %0A, %0D, %22 를 LF, CR, 큰따옴표로 되돌린다(대소문자 구분 없이)
    const unescapeDisposition = (s) => {
        let out = "";
        for (let i = 0; i < s.length; i++) {
            if (s[i] === "%" && i + 2 < s.length) {
                const code = sToLowerCase(sSlice(s, i + 1, i + 3));
                if (code === "0a") { out += "\n"; i += 2; continue; }
                if (code === "0d") { out += "\r"; i += 2; continue; }
                if (code === "22") { out += "\""; i += 2; continue; }
            }
            out += s[i];
        }
        return out;
    };
    const BOUNDARY_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const newBoundary = () => {
        const random = call("crypto.random", 16);
        let out = "----WebKitFormBoundary";
        for (let i = 0; i < 16; i++) out += BOUNDARY_CHARS[random[i] % 62];
        return out;
    };
    const encodeMultipart = (list) => {
        const boundary = newBoundary();
        const pieces = [];
        for (let i = 0; i < list.length; i++) {
            const name = replaceLineEndings(list[i][0], "\r\n"), value = list[i][1];
            let head = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + escapeDisposition(name) + "\"";
            if (isFile(value)) {
                const t = blobOf(value).type;
                head += "; filename=\"" + escapeDisposition(fileOf(value).name) + "\"\r\nContent-Type: " + (t === "" ? "application/octet-stream" : t) + "\r\n\r\n";
                aPush(pieces, encodeUtf8(head));
                aPush(pieces, blobOf(value).bytes);
            } else {
                aPush(pieces, encodeUtf8(head + "\r\n\r\n" + replaceLineEndings(value, "\r\n")));
            }
            aPush(pieces, encodeUtf8("\r\n"));
        }
        aPush(pieces, encodeUtf8("--" + boundary + "--\r\n"));
        return { bytes: concatBytes(pieces), type: "multipart/form-data; boundary=" + boundary };
    };
    const sIndexOf = uncurry(String.prototype.indexOf);
    // 바이트를 한 바이트 한 글자(latin1)로 읽어 찾기에 쓴다(글자 위치와 바이트 위치가 같다)
    const latin1Of = (bytes) => {
        let out = "";
        for (let i = 0; i < taLength(bytes); i += 8192) out += rApply(fromCharCode, null, taSubarray(bytes, i, mathMin(i + 8192, taLength(bytes))));
        return out;
    };
    // Content-Disposition 같은 머리의 매개변수(이름="값"; ...)를 읽는다. 큰따옴표 안의 ';' 는 가르지 않는다.
    const headerParams = (value) => {
        const params = { __proto__: null };
        let i = sIndexOf(value, ";");
        if (i < 0) return params;
        i++;
        while (i < value.length) {
            while (i < value.length && (value[i] === " " || value[i] === "\t" || value[i] === ";")) i++;
            let key = "";
            while (i < value.length && value[i] !== "=" && value[i] !== ";") key += value[i++];
            key = sToLowerCase(key);
            let val = "";
            if (value[i] === "=") {
                i++;
                if (value[i] === "\"") {
                    i++;
                    while (i < value.length && value[i] !== "\"") {
                        if (value[i] === "\\" && i + 1 < value.length) i++;
                        val += value[i++];
                    }
                    i++;
                } else {
                    while (i < value.length && value[i] !== ";") val += value[i++];
                    // 따옴표 없는 값은 끝의 공백을 뗀다
                    let end = val.length;
                    while (end > 0 && (val[end - 1] === " " || val[end - 1] === String.fromCharCode(9))) end--;
                    val = sSlice(val, 0, end);
                }
            }
            if (key !== "" && !hasOwn(params, key)) params[key] = val;
        }
        return params;
    };
    // Content-Type 값을 MIME 형식 글자로 다시 쓴다(WHATWG MIME Sniffing 의 parse 와 serialize 를 줄인 것): 형식·하위 형식은 소문자, 매개변수는 ";이름=값" 으로 공백 없이 잇는다.
    // 값에 토큰이 아닌 글자가 있으면 큰따옴표로 감싼다. 형식이나 하위 형식이 토큰이 아니면 빈 글자다. Response.blob() 의 유형이 이것이다.
    const mimeSerialize = (value) => {
        const semi = sIndexOf(value, ";");
        let essence = sToLowerCase(semi < 0 ? value : sSlice(value, 0, semi));
        let a = 0, b = essence.length;
        while (a < b && (essence[a] === " " || essence[a] === "\t")) a++;
        while (b > a && (essence[b - 1] === " " || essence[b - 1] === "\t")) b--;
        essence = sSlice(essence, a, b);
        const slash = sIndexOf(essence, "/");
        if (slash <= 0 || slash === essence.length - 1) return "";
        for (let i = 0; i < essence.length; i++) if (i !== slash && !isTokenCode(sCharCodeAt(essence, i))) return "";
        let out = essence;
        if (semi >= 0) {
            const params = headerParams(value);
            const names = rOwnKeys(params);
            for (let i = 0; i < names.length; i++) {
                const name = names[i], v = params[name];
                let nameOk = name.length > 0;
                for (let j = 0; j < name.length; j++) if (!isTokenCode(sCharCodeAt(name, j))) nameOk = false;
                if (!nameOk) continue;
                let plain = v.length > 0;
                for (let j = 0; j < v.length; j++) if (!isTokenCode(sCharCodeAt(v, j))) plain = false;
                let text = v;
                if (!plain) {
                    text = "\"";
                    for (let j = 0; j < v.length; j++) text += (v[j] === "\"" || v[j] === "\\" ? "\\" : "") + v[j];
                    text += "\"";
                }
                out += ";" + name + "=" + text;
            }
        }
        return out;
    };
    // 읽을 수 없으면 TypeError. 큰따옴표로 감싼 boundary 도 받는다.
    const parseMultipart = (bytes, boundary) => {
        const text = latin1Of(bytes);
        const delim = "--" + boundary;
        const form = new FormData();
        const st = fdOf(form);
        let pos = sIndexOf(text, delim);
        if (pos < 0) throw new TypeError("Failed to fetch");
        for (;;) {
            pos += delim.length;
            if (sSlice(text, pos, pos + 2) === "--") break;
            if (sSlice(text, pos, pos + 2) !== "\r\n") throw new TypeError("Failed to fetch");
            pos += 2;
            const headEnd = sIndexOf(text, "\r\n\r\n", pos - 2);
            if (headEnd < 0) throw new TypeError("Failed to fetch");
            const headText = headEnd > pos ? decodeUtf8Raw(taSlice(bytes, pos, headEnd)) : "";
            const bodyStart = headEnd + 4;
            const next = sIndexOf(text, "\r\n" + delim, bodyStart);
            if (next < 0) throw new TypeError("Failed to fetch");
            let disposition = null, contentType = null;
            const lines = headText === "" ? [] : splitLines(headText);
            for (let i = 0; i < lines.length; i++) {
                const colon = sIndexOf(lines[i], ":");
                if (colon < 0) continue;
                const key = sToLowerCase(sSlice(lines[i], 0, colon));
                let v = sSlice(lines[i], colon + 1);
                let a = 0;
                while (a < v.length && (v[a] === " " || v[a] === "\t")) a++;
                v = sSlice(v, a);
                if (key === "content-disposition") disposition = v;
                else if (key === "content-type") contentType = v;
            }
            if (disposition === null) throw new TypeError("Failed to fetch");
            const params = headerParams(disposition);
            if (!hasOwn(params, "name")) throw new TypeError("Failed to fetch");
            const body = taSlice(bytes, bodyStart, next);
            const name = unescapeDisposition(params.name);
            if (hasOwn(params, "filename")) {
                const file = new File([body], unescapeDisposition(params.filename), { type: contentType === null ? "" : contentType });
                aPush(st.list, [name, file]);
            } else {
                aPush(st.list, [name, decodeUtf8Raw(body)]);
            }
            pos = next + 2;
        }
        return form;
    };
    function splitLines(s) {
        const out = [];
        let start = 0;
        for (let i = 0; i < s.length; i++) {
            if (sCharCodeAt(s, i) === 13 && sCharCodeAt(s, i + 1) === 10) {
                aPush(out, sSlice(s, start, i));
                start = i + 2;
                i++;
            }
        }
        aPush(out, sSlice(s, start));
        return out;
    }
`
