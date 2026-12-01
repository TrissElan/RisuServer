// 플러그인 컨텍스트 안의 기본 로캘(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각).
// 원본 iframe 은 사용자 브라우저의 기본 언어를 쓴다(AGENTS.md 순수 서버 기반이라서 생기는 차이).
// Windows 의 Node 는 시작할 때의 LANG·LC_ALL 을 보지 않으므로, 로캘 인자가 undefined 인 자리에만 ClientInfo 의 언어를 넣는다.
// Proxy 는 원래 함수의 name·length·prototype·정적 함수·new 없이 부르기·instanceof·상속을 그대로 보여 준다.
// Date.prototype.toString 의 괄호 안 시간대 이름은 V8 이 정하는 글이고 로캘 인자가 없어, 원래 형식을 유지한 채 받은 언어로 바꿀 수 없어 감싸지 않는다.
export const CONTEXT_LOCALE_SCRIPT: string = String.raw`
    // ---------- ClientInfo 의 기본 언어 ----------
    {
        const defaultLocale = navInfo.language;
        const engineLocale = new Intl.DateTimeFormat().resolvedOptions().locale;
        // 받은 언어가 없거나 엔진의 언어와 같으면 원래 내장을 그대로 둔다.
        if (defaultLocale && defaultLocale !== engineLocale) {
            const NativeProxy = G.Proxy;
            // 잡아 둔 내장: 플러그인이 Reflect, Error, RegExp 등을 바꿔도 감싼 함수는 이 참조만 쓴다.
            const NativeError = Error;
            const rConstruct = Reflect.construct;
            const rReflectSet = Reflect.set;
            const sSplit = uncurry(String.prototype.split);
            const aJoin = uncurry(Array.prototype.join);
            const regexTest = uncurry(RegExp.prototype.test);
            const errorToString = NativeError.prototype.toString;
            const localeCtor = G.Intl.Locale;
            const localeToString = typeof localeCtor === "function" ? localeCtor.prototype.toString : undefined;
            // ---------- 감싼 함수의 오류 스택 ----------
            // 감싼 함수(Proxy 의 trap)는 JS 프레임을 하나 더 만든다. 그 프레임이 오류의 stack 줄과 Error.stackTraceLimit 한도에 드러나지 않게 한다(원본 브라우저에는 없는 줄).
            // 감싼 호출 동안만 한도를 STACK_EXTRA 만큼 올려 두고, 호출이 끝난 뒤 감싼 프레임을 걷어 내고 원래 한도만큼만 남긴다.
            // 플러그인이 prepareStackTrace 를 둔 경우 걷어 낸 호출 목록을 그 함수에 준다.
            const STACK_EXTRA = 16;
            const WRAPPER_FRAME = /^Object\.(apply|construct) \(sandbox-globals:\d+:\d+\)$/;
            const stackState = { depth: 0, orig: undefined, bumped: undefined };
            const openStackWindow = () => {
                if (stackState.depth === 0) {
                    const d = rGetOwnPropertyDescriptor(NativeError, "stackTraceLimit");
                    stackState.orig = d !== undefined && typeof d.value === "number" && d.writable === true ? d.value : undefined;
                    if (stackState.orig !== undefined) {
                        stackState.bumped = stackState.orig + STACK_EXTRA;
                        NativeError.stackTraceLimit = stackState.bumped;
                    }
                }
                stackState.depth++;
            };
            const closeStackWindow = () => {
                stackState.depth--;
                if (stackState.depth === 0 && stackState.orig !== undefined) {
                    const d = rGetOwnPropertyDescriptor(NativeError, "stackTraceLimit");
                    // 플러그인이 호출 중에 한도를 바꿨다면 그 값을 그대로 둔다.
                    if (d !== undefined && d.value === stackState.bumped) NativeError.stackTraceLimit = stackState.orig;
                }
            };
            const currentLimit = () => (stackState.depth > 0 ? stackState.orig : undefined);
            const keepFrames = (sites, max) => {
                const kept = [];
                for (let i = 0; i < sites.length && kept.length < max; i++) {
                    if (!regexTest(WRAPPER_FRAME, String(sites[i]))) aPush(kept, sites[i]);
                }
                return kept;
            };
            // 오류(또는 호출 스택을 받은 객체)의 stack 에서 감싼 프레임을 걷어 내고 한도만큼만 남긴다. 실패하면 아무것도 바꾸지 않는다.
            const fixErrorStack = (err, limit) => {
                const max = typeof limit === "number" ? limit : Infinity;
                try {
                    const prepDesc = rGetOwnPropertyDescriptor(NativeError, "prepareStackTrace");
                    const plugin = prepDesc !== undefined && typeof prepDesc.value === "function" ? prepDesc.value : undefined;
                    const formatter = (e, sites) => {
                        const kept = keepFrames(sites, max);
                        if (plugin !== undefined) return rApply(plugin, NativeError, [e, kept]);
                        let text = rApply(errorToString, e, []);
                        for (let i = 0; i < kept.length; i++) text = text + "\n    at " + String(kept[i]);
                        return text;
                    };
                    objectDefineProperty(NativeError, "prepareStackTrace", { __proto__: null, value: formatter, writable: true, enumerable: false, configurable: true });
                    let text;
                    try {
                        text = err.stack;
                    } finally {
                        if (prepDesc === undefined) rDeleteProperty(NativeError, "prepareStackTrace");
                        else objectDefineProperty(NativeError, "prepareStackTrace", prepDesc);
                    }
                    if (typeof text !== "string") return;
                    const parts = sSplit(text, "\n");
                    const out = [];
                    let frames = 0;
                    let changed = false;
                    for (let i = 0; i < parts.length; i++) {
                        const line = parts[i];
                        if (sSlice(line, 0, 7) === "    at ") {
                            if (regexTest(WRAPPER_FRAME, sSlice(line, 7)) || frames >= max) {
                                changed = true;
                                continue;
                            }
                            frames++;
                        }
                        aPush(out, line);
                    }
                    if (changed) rReflectSet(err, "stack", aJoin(out, "\n"));
                } catch (_) {
                    // 고치지 못하면 원래 오류를 그대로 둔다.
                }
            };
            const fixThrown = (e) => {
                if (isObjectLike(e)) fixErrorStack(e, currentLimit());
                return e;
            };
            // 감싼 함수 -> 원래 함수. 감싼 함수의 toString 은 원래 함수의 글(브라우저 내장과 같은 "function NAME() { [native code] }")을 돌려줘야 한다.
            const originalOf = new WeakMap();
            // 감싼 함수가 Function.prototype.toString 에 들어오면 원래 함수로 바꿔 부른다. 이 toString 자신도 감싼 것이므로 원래 함수 목록에 넣어 같은 글이 나오게 한다.
            const fpToStringDesc = rGetOwnPropertyDescriptor(G.Function.prototype, "toString");
            const fpToString = fpToStringDesc.value;
            const fpToStringWrapped = new NativeProxy(fpToString, {
                __proto__: null,
                apply(target, thisArg, args) {
                    const real = wmHas(originalOf, thisArg) ? wmGet(originalOf, thisArg) : thisArg;
                    openStackWindow();
                    try {
                        return rApply(fpToString, real, args);
                    } catch (e) {
                        throw fixThrown(e);
                    } finally {
                        closeStackWindow();
                    }
                },
            });
            wmSet(originalOf, fpToStringWrapped, fpToString);
            objectDefineProperty(G.Function.prototype, "toString", { __proto__: null, value: fpToStringWrapped, writable: fpToStringDesc.writable, enumerable: fpToStringDesc.enumerable, configurable: fpToStringDesc.configurable });
            // 로캘 인자가 없거나(undefined) 빈 배열이면 받은 언어를 넣는다. 브라우저의 new Intl.NumberFormat([]) 도 기본 로캘을 쓴다.
            const isLocaleObject = (v) => {
                if (localeToString === undefined) return false;
                try {
                    rApply(localeToString, v, []);
                    return true;
                } catch (_) {
                    return false;
                }
            };
            // 기본 로캘을 넣을 로캘 인자: undefined, 또는 원본 엔진의 CanonicalizeLocaleList 가 빈 목록으로 보는 값(길이 ToLength 가 0 인 것: 빈 배열, 길이 0 인 객체, 숫자·불리언·기호 같은 원시 값).
            // 문자열(빈 문자열 포함)과 Intl.Locale 은 빈 목록이 아니다. null 은 감싸지 않은 엔진처럼 TypeError 가 나도록 그대로 둔다.
            const needsDefaultLocale = (locales) => {
                if (locales === undefined) return true;
                if (locales === null || typeof locales === "string") return false;
                if (isLocaleObject(locales)) return false;
                try {
                    return !(mathTrunc(Number(Object(locales).length)) > 0);
                } catch (_) {
                    return false;
                }
            };
            const wrapDefaultLocale = (original, localesIndex) => {
                const wrapped = new NativeProxy(original, {
                    __proto__: null,
                    apply(target, thisArg, args) {
                        if (needsDefaultLocale(args[localesIndex])) args[localesIndex] = defaultLocale;
                        openStackWindow();
                        try {
                            return rApply(target, thisArg, args);
                        } catch (e) {
                            throw fixThrown(e);
                        } finally {
                            closeStackWindow();
                        }
                    },
                    construct(target, args, newTarget) {
                        if (needsDefaultLocale(args[localesIndex])) args[localesIndex] = defaultLocale;
                        openStackWindow();
                        try {
                            return rConstruct(target, args, newTarget);
                        } catch (e) {
                            throw fixThrown(e);
                        } finally {
                            closeStackWindow();
                        }
                    },
                });
                wmSet(originalOf, wrapped, original);
                return wrapped;
            };
            const replaceLocaleMember = (object, name, localesIndex) => {
                const original = object[name];
                if (typeof original !== "function") return undefined;
                const wrapped = wrapDefaultLocale(original, localesIndex);
                const d = rGetOwnPropertyDescriptor(object, name);
                objectDefineProperty(object, name, { __proto__: null, value: wrapped, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable });
                return { original, wrapped };
            };

            const intl = G.Intl;
            const constructors = ["Collator", "DateTimeFormat", "NumberFormat", "PluralRules", "RelativeTimeFormat", "ListFormat", "Segmenter", "DisplayNames", "DurationFormat"];
            for (let i = 0; i < constructors.length; i++) {
                const name = constructors[i];
                const replaced = replaceLocaleMember(intl, name, 0);
                if (replaced === undefined) continue;
                // 원래 생성자의 프로토타입을 그대로 쓰므로, 그곳의 constructor 도 감싼 생성자를 가리켜야 한다.
                const proto = replaced.original.prototype;
                const d = rGetOwnPropertyDescriptor(proto, "constructor");
                objectDefineProperty(proto, "constructor", { __proto__: null, value: replaced.wrapped, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable });
            }

            const methods = [
                [Number.prototype, "toLocaleString", 0],
                [G.BigInt.prototype, "toLocaleString", 0],
                [G.Date.prototype, "toLocaleString", 0],
                [G.Date.prototype, "toLocaleDateString", 0],
                [G.Date.prototype, "toLocaleTimeString", 0],
                [Array.prototype, "toLocaleString", 0],
                [TypedArrayProto, "toLocaleString", 0],
                [String.prototype, "localeCompare", 1],
                [String.prototype, "toLocaleLowerCase", 0],
                [String.prototype, "toLocaleUpperCase", 0],
            ];
            for (let i = 0; i < methods.length; i++) {
                const row = methods[i];
                replaceLocaleMember(row[0], row[1], row[2]);
            }

            // Error.captureStackTrace: 감싼 호출 안에서 부르면 목록에 감싼 프레임이 남는다. trap 을 "이 위의 프레임을 숨길 함수"로 넘겨 그 프레임을 숨긴다.
            // 플러그인이 넘긴 함수(두 번째 인자)가 있으면 그것을 쓰고, 그 위의 프레임은 trap 자신이 덮어 숨긴다.
            const captureHandler = {
                __proto__: null,
                apply(target, thisArg, args) {
                    const hide = typeof args[1] === "function" ? args[1] : captureTrap;
                    try {
                        const result = rApply(target, thisArg, [args[0], hide]);
                        if (stackState.depth > 0 && isObjectLike(args[0])) fixErrorStack(args[0], currentLimit());
                        return result;
                    } catch (e) {
                        throw fixThrown(e);
                    }
                },
            };
            const captureTrap = captureHandler.apply;
            const captureDesc = rGetOwnPropertyDescriptor(NativeError, "captureStackTrace");
            if (captureDesc !== undefined && typeof captureDesc.value === "function") {
                const capturedOriginal = captureDesc.value;
                const capturedWrapped = new NativeProxy(capturedOriginal, captureHandler);
                wmSet(originalOf, capturedWrapped, capturedOriginal);
                objectDefineProperty(NativeError, "captureStackTrace", { __proto__: null, value: capturedWrapped, writable: captureDesc.writable, enumerable: captureDesc.enumerable, configurable: captureDesc.configurable });
            }
        }
    }
`
