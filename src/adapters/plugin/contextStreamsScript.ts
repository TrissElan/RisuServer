// 플러그인 컨텍스트 안에서 도는 TextEncoderStream, TextDecoderStream, CompressionStream, DecompressionStream(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각).
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절(플러그인이 쓰는 전역 가운데 네트워크·파일·화면과 상관없는 것)
// 동작의 기준은 WHATWG Encoding, Compression Streams 표준이다. 변환 스트림은 컨텍스트 안의 web-streams-polyfill 의 TransformStream 이다.
//  - TextEncoderStream, TextDecoderStream: 글자 바꾸기는 컨텍스트 안의 TextEncoder, TextDecoder(서버 쪽 Node 의 구현을 call 로 부른다)가 한다.
//  - CompressionStream, DecompressionStream: 압축·풀기는 서버 쪽 Node 의 같은 이름 스트림이 한다(brotli 를 포함해 Node 가 아는 형식만 된다). 스트림은 서버 쪽이 쥐고 이 컨텍스트에는
//    번호만 있다. 조각을 쓸 때마다 callAsync 로 서버에 보내고, 그때까지 나온 출력 조각을 받는다(출력 조각의 경계는 서버의 압축기가 정한다. 이어 붙인 바이트는 Node 와 같다).
//    gzip 머리의 운영체제 표지는 서버가 도는 플랫폼의 것이다(zlib 이 정한다).
//
// 이 조각은 contextGlobalsScript.ts 에서 정의한 이름을 쓴다:
//   def, tagOf, WSP, rApply, aPush, objectDefineProperty, wmGet, wmSet, call, hostAsync, frRegister, FinalizationRegistry, isView, bytesOf, taSlice, taLength, isInstanceOf,
//   TextEncoder, TextDecoder, encodeUtf8, sCharCodeAt, sSlice, String, TypeError
// 규칙: 메서드는 잡아 둔 것을 rApply 로 부른다. for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다. 서술자는 { __proto__: null, ... } 로 쓴다.
export const CONTEXT_STREAMS_SCRIPT: string = String.raw`
    // ---------- TextEncoderStream, TextDecoderStream ----------
    const TS = WSP.TransformStream;
    const tsReadable = getter(TS.prototype, "readable"), tsWritable = getter(TS.prototype, "writable");
    const tesState = new WeakMap();
    const tesOf = (self) => {
        const st = isObjectLike(self) ? wmGet(tesState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    class TextEncoderStream {
        constructor() {
            // 앞 조각이 짝의 앞 절반(high surrogate)으로 끝났으면 다음 조각과 이어서 변환한다. 끝까지 짝이 안 맞으면 U+FFFD 가 된다.
            let pending = "";
            const stream = new TS({
                transform(chunk, controller) {
                    let s = pending + String(chunk);
                    pending = "";
                    if (s.length > 0) {
                        const last = sCharCodeAt(s, s.length - 1);
                        if (last >= 0xD800 && last <= 0xDBFF) { pending = sSlice(s, s.length - 1); s = sSlice(s, 0, s.length - 1); }
                    }
                    if (s.length > 0) controller.enqueue(encodeUtf8(s));
                },
                flush(controller) {
                    if (pending !== "") controller.enqueue(encodeUtf8(pending));
                },
            });
            wmSet(tesState, this, stream);
        }
        get encoding() { tesOf(this); return "utf-8"; }
        get readable() { return tsReadable(tesOf(this)); }
        get writable() { return tsWritable(tesOf(this)); }
    }
    tagOf(TextEncoderStream, "TextEncoderStream");
    def("TextEncoderStream", TextEncoderStream);

    const tdsState = new WeakMap();
    const tdsOf = (self) => {
        const st = isObjectLike(self) ? wmGet(tdsState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    class TextDecoderStream {
        constructor(label, options) {
            const decoder = new TextDecoder(label === undefined ? "utf-8" : label, options);
            const stream = new TS({
                transform(chunk, controller) {
                    if (bytesOf(chunk) === null) throw new TypeError("Failed to execute 'decode' on 'TextDecoder': The provided value is not of type '(ArrayBuffer or ArrayBufferView)'.");
                    const s = decoder.decode(chunk, { stream: true });
                    if (s.length > 0) controller.enqueue(s);
                },
                flush(controller) {
                    const s = decoder.decode();
                    if (s.length > 0) controller.enqueue(s);
                },
            });
            wmSet(tdsState, this, { stream, decoder });
        }
        get encoding() { return tdsOf(this).decoder.encoding; }
        get fatal() { return tdsOf(this).decoder.fatal; }
        get ignoreBOM() { return tdsOf(this).decoder.ignoreBOM; }
        get readable() { return tsReadable(tdsOf(this).stream); }
        get writable() { return tsWritable(tdsOf(this).stream); }
    }
    tagOf(TextDecoderStream, "TextDecoderStream");
    def("TextDecoderStream", TextDecoderStream);

    // ---------- CompressionStream, DecompressionStream ----------
    const csState = new WeakMap();
    const csRegistry = new FinalizationRegistry((id) => { try { call("cs.release", id); } catch (_) {} });
    // 압축·풀기가 실패하면(깨진 입력 등) 스트림은 TypeError 로 끝난다(규격). 서버 쪽 Node 는 zlib 의 오류를 내므로 글만 가져다 TypeError 로 바꾼다.
    const asStreamError = (e) => { throw new TypeError(e !== null && typeof e === "object" && typeof e.message === "string" ? e.message : String(e)); };
    const makeCompressionClass = (className, decompress) => {
        const C = {
            [className]: class {
                constructor(format) {
                    if (arguments.length === 0) throw new TypeError("Failed to construct '" + className + "': 1 argument required, but only 0 present.");
                    const name = String(format);
                    let id;
                    try {
                        id = call("cs.new", { format: name, decompress }).id;
                    } catch (e) {
                        if (isInstanceOf(e, TypeError.prototype)) throw new TypeError("Failed to construct '" + className + "': Unsupported compression format: '" + name + "'");
                        throw e;
                    }
                    const stream = new TS({
                        transform(chunk, controller) {
                            const raw = bytesOf(chunk);
                            if (raw === null) throw new TypeError("Failed to execute 'write' on 'WritableStreamDefaultWriter': The provided value is not of type '(ArrayBuffer or ArrayBufferView)'.");
                            return promiseThen(hostAsync("cs.write", { id, b: taSlice(raw) }), (outs) => {
                                for (let i = 0; i < outs.length; i++) controller.enqueue(outs[i]);
                            }, asStreamError);
                        },
                        flush(controller) {
                            return promiseThen(hostAsync("cs.close", { id }), (outs) => {
                                for (let i = 0; i < outs.length; i++) controller.enqueue(outs[i]);
                            }, asStreamError);
                        },
                    });
                    wmSet(csState, this, stream);
                    // 서버 쪽 스트림은 변환 스트림(readable·writable 이 붙들고 있다)이 사라질 때 놓는다. 껍데기 객체(this)는 pipeThrough(new CompressionStream()) 처럼 곧바로 버려질 수 있어 기준으로 삼지 않는다.
                    frRegister(csRegistry, stream, id);
                }
                get readable() {
                    const st = isObjectLike(this) ? wmGet(csState, this) : undefined;
                    if (st === undefined) throw new TypeError("Illegal invocation");
                    return tsReadable(st);
                }
                get writable() {
                    const st = isObjectLike(this) ? wmGet(csState, this) : undefined;
                    if (st === undefined) throw new TypeError("Illegal invocation");
                    return tsWritable(st);
                }
            },
        }[className];
        tagOf(C, className);
        return C;
    };
    def("CompressionStream", makeCompressionClass("CompressionStream", false));
    def("DecompressionStream", makeCompressionClass("DecompressionStream", true));
`
