import { execFileSync } from 'node:child_process'
import { webcrypto } from 'node:crypto'
import vm from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import { BYTES_SAMPLE_SRC, BYTES_SHAPE_SRC, bytesTools, closeAll, runPlugin, start, reports, waitGone } from './nodePluginSandbox.testkit'

// 플러그인 컨텍스트에 넣은 전역(contextGlobalsScript.ts)을 진짜 자식 프로세스에서 확인한다.
// 기대값은 표준 벡터, 또는 이 시험 프로세스(Node 의 WHATWG 구현. 브라우저와 같은 표준)에서 같은 연산을 돌린 값이다.
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절 43행

afterEach(() => {
    closeAll()
})

const COMPONENTS = ['href', 'origin', 'protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'] as const
const partsOf = (u: URL): Record<string, string> => Object.fromEntries(COMPONENTS.map((k) => [k, u[k]]))

describe('sandboxGlobals: 타이머', () => {
    it('실행 순서, 인자, this, id, 취소, interval', async () => {
        const { h, args } = await runPlugin(`
            const order = [];
            order.push('sync');
            queueMicrotask(() => order.push('micro'));
            setTimeout(() => order.push('t30'), 30);
            setTimeout(() => order.push('t0'), 0);
            const ids = [];
            let thisOk = null, argv = null;
            ids.push(setTimeout(function (a, b) { thisOk = this === globalThis; argv = [a, b]; }, 5, 'x', 7));
            const cancelled = setTimeout(() => order.push('CANCELLED'), 10);
            clearTimeout(cancelled);
            ids.push(cancelled);
            let n = 0;
            const iv = setInterval(() => { n++; }, 5);
            ids.push(iv);
            const iv2 = setInterval(() => order.push('IV2'), 5);
            clearTimeout(iv2);
            clearTimeout('nope'); clearInterval(99999); clearInterval(undefined);
            // 부하가 크면 5ms 간격이 120ms 안에 세 번 못 울 수 있어 고정 시간 대신 조건이 될 때까지(최대 10초) 기다린다.
            const giveUp = Date.now() + 10000;
            while ((n < 3 || order.length < 4) && Date.now() < giveUp) await new Promise((r) => setTimeout(r, 10));
            clearInterval(iv);
            const seen = n;
            await new Promise((r) => setTimeout(r, 60));
            await risuai.report({ order, ids, thisOk, argv, seen, after: n });
        `)
        const r = args[0]
        expect(r.order).toEqual(['sync', 'micro', 't0', 't30'])
        expect(r.thisOk).toBe(true)
        expect(r.argv).toEqual(['x', 7])
        expect(r.ids.every((i: number) => Number.isInteger(i) && i > 0)).toBe(true)
        expect(r.ids[0]).toBeLessThan(r.ids[1])
        expect(r.ids[1]).toBeLessThan(r.ids[2])
        expect(r.seen).toBeGreaterThanOrEqual(3)
        expect(r.after).toBe(r.seen)
        void h
    }, 30000)

    it('글자 handler 는 실행되지 않고 EvalError 로그가 남는다. 콜백이 던져도 다음 타이머는 돈다', async () => {
        const { h, args } = await runPlugin(`
            let ran = false;
            globalThis.flag = 'no';
            const id = setTimeout("globalThis.flag = 'yes'", 0);
            setTimeout(() => { throw new Error('boom in timer'); }, 0);
            let next = false;
            setTimeout(() => { next = true; }, 20);
            await new Promise((r) => setTimeout(r, 80));
            await risuai.report({ idIsNumber: typeof id === 'number' && id > 0, flag: globalThis.flag, next });
        `)
        expect(args[0]).toEqual({ idIsNumber: true, flag: 'no', next: true })
        expect(h.logs.some(([l, a]) => l === 'error' && a.some((x) => x.includes('EvalError') && x.includes('unsafe-eval')))).toBe(true)
        expect(h.logs.some(([l, a]) => l === 'error' && a.some((x) => x.includes('boom in timer')))).toBe(true)
    }, 30000)

    it('performance.now 는 늘어나는 숫자이고 console 의 새 메서드가 로그로 온다', async () => {
        const { h, args } = await runPlugin(`
            const a = performance.now();
            await new Promise((r) => setTimeout(r, 20));
            const b = performance.now();
            console.trace('tr'); console.dir({ d: 1 }); console.table([1]); console.group('g'); console.groupCollapsed('gc'); console.groupEnd();
            console.assert(true, 'no'); console.assert(false, 'bad', 1);
            console.count(); console.count(); console.countReset(); console.count('x');
            console.time('t'); console.timeLog('t', 'mid'); console.timeEnd('t');
            await risuai.report({ a, b, origin: typeof performance.timeOrigin });
        `)
        const r = args[0]
        expect(typeof r.a).toBe('number')
        expect(r.b).toBeGreaterThan(r.a)
        expect(r.origin).toBe('number')
        const find = (level: string, text: string) => h.logs.some(([l, a]) => l === level && a.join(' ').includes(text))
        expect(find('log', 'tr')).toBe(true)
        expect(find('log', '{"d":1}')).toBe(true)
        expect(find('log', 'gc')).toBe(true)
        expect(find('error', 'Assertion failed')).toBe(true)
        expect(h.logs.filter(([, a]) => a.join(' ') === 'default: 1').length).toBe(1)
        expect(find('log', 'default: 2')).toBe(true)
        expect(find('log', 'x: 1')).toBe(true)
        expect(find('log', 't: ')).toBe(true)
        expect(find('log', 'mid')).toBe(true)
    }, 30000)
})

describe('sandboxGlobals: URL', () => {
    const cases: [string, string | undefined][] = [
        ['https://a.example/p/q', undefined],
        ['../b?x=1#h', 'https://a.example/p/q'],
        ['HTTP://EXAMPLE.com:80/%7Efoo', undefined],
        ['https://user:pw@\u4F8B\u3048.jp:8080/a b?c d#e f', undefined],
        ['file:///C:/x', undefined],
        ['blob:https://a.example/uuid', undefined],
    ]

    it('모든 성분이 WHATWG 구현과 같고 setter 와 searchParams 가 같다', async () => {
        const { args } = await runPlugin(`
            const cases = ${JSON.stringify(cases)};
            const parts = (u) => ({ href: u.href, origin: u.origin, protocol: u.protocol, username: u.username, password: u.password, host: u.host, hostname: u.hostname, port: u.port, pathname: u.pathname, search: u.search, hash: u.hash });
            const out = cases.map(([u, b]) => parts(b === null ? new URL(u) : new URL(u, b)));
            let bad = null;
            try { new URL('not a url'); } catch (e) { bad = [e instanceof TypeError, e.message]; }
            const can = [URL.canParse('https://x.y/'), URL.canParse('not a url'), URL.canParse('/p', 'https://x.y'), URL.parse('not a url'), URL.parse('/p', 'https://x.y').href];
            const u = new URL('https://a.example:8080/p/q?x=1#h');
            u.pathname = '/new path'; u.search = 'a=b c'; u.hash = 'frag ment'; u.port = '9090'; u.host = 'other.example:1234';
            const afterSet = parts(u);
            const v = new URL('https://a.example/p?x=1');
            v.searchParams.append('y', 'a b');
            v.searchParams.set('x', '2&3');
            const afterAppend = v.href;
            const w = new URL('https://a.example/p?x=1');
            const sp = w.searchParams;
            w.search = '?k=v';
            const relinked = [sp.get('k'), sp.get('x'), String(sp)];
            const ua = new URL('https://a.example/');
            const tagged = [String(ua), JSON.stringify({ ua }), Object.prototype.toString.call(ua)];
            await risuai.report({ out, bad, can, afterSet, afterAppend, relinked, tagged });
        `)
        const r = args[0]
        expect(r.out).toEqual(cases.map(([u, b]) => partsOf(b === null ? new URL(u) : new URL(u, b))))
        expect(r.bad).toEqual([true, (() => { try { new URL('not a url') } catch (e) { return (e as Error).message } })()])
        expect(r.can).toEqual([true, false, true, null, 'https://x.y/p'])
        const u = new URL('https://a.example:8080/p/q?x=1#h')
        u.pathname = '/new path'
        u.search = 'a=b c'
        u.hash = 'frag ment'
        u.port = '9090'
        u.host = 'other.example:1234'
        expect(r.afterSet).toEqual(partsOf(u))
        const v = new URL('https://a.example/p?x=1')
        v.searchParams.append('y', 'a b')
        v.searchParams.set('x', '2&3')
        expect(r.afterAppend).toBe(v.href)
        expect(r.relinked).toEqual(['v', null, 'k=v'])
        expect(r.tagged).toEqual(['https://a.example/', '{"ua":"https://a.example/"}', '[object URL]'])
    }, 30000)

    it('URLSearchParams', async () => {
        const { args } = await runPlugin(`
            const p = new URLSearchParams('?a=1&b=2&a=3');
            const all = p.getAll('a');
            const s = new URLSearchParams();
            s.append('q', 'a b'); s.append('z', '1'); s.append('a', 'x&y');
            const ser = s.toString();
            s.sort();
            const sorted = s.toString();
            const fromObj = new URLSearchParams({ k: 'v', n: 1 }).toString();
            const fromArr = new URLSearchParams([['a', '1'], ['b', '2']]).toString();
            const fromOther = new URLSearchParams(p).toString();
            const q = new URLSearchParams('a=1&a=2&b=3');
            q.delete('a', '1');
            const afterDel = q.toString();
            q.set('b', '9'); q.set('c', '0');
            const entries = [...q]; const keys = [...q.keys()]; const values = [...q.values()];
            const each = []; q.forEach((v, k) => each.push(k + '=' + v));
            await risuai.report({ all, size: p.size, has: [p.has('a'), p.has('a', '9'), p.has('z')], ser, sorted, fromObj, fromArr, fromOther, afterDel, entries, keys, values, each, get: [p.get('b'), p.get('none')] });
        `)
        const r = args[0]
        const p = new URLSearchParams('?a=1&b=2&a=3')
        expect(r.all).toEqual(['1', '3'])
        expect(r.size).toBe(3)
        expect(r.has).toEqual([true, false, false])
        const s = new URLSearchParams()
        s.append('q', 'a b')
        s.append('z', '1')
        s.append('a', 'x&y')
        expect(r.ser).toBe(s.toString())
        expect(r.ser).toContain('q=a+b')
        s.sort()
        expect(r.sorted).toBe(s.toString())
        expect(r.fromObj).toBe(new URLSearchParams({ k: 'v', n: '1' }).toString())
        expect(r.fromArr).toBe('a=1&b=2')
        expect(r.fromOther).toBe(p.toString())
        const q = new URLSearchParams('a=1&a=2&b=3')
        q.delete('a', '1')
        expect(r.afterDel).toBe(q.toString())
        q.set('b', '9')
        q.set('c', '0')
        expect(r.entries).toEqual([...q])
        expect(r.keys).toEqual([...q.keys()])
        expect(r.values).toEqual([...q.values()])
        expect(r.each).toEqual([...q].map(([k, v]) => `${k}=${v}`))
        expect(r.get).toEqual(['2', null])
    }, 30000)
})

describe('sandboxGlobals: TextEncoder, TextDecoder, atob, btoa', () => {
    it('TextEncoder 와 TextDecoder', async () => {
        const { args } = await runPlugin(`
            const e = new TextEncoder();
            const a = e.encode('h\\u00e9llo\\ud83d\\ude00');
            const lone = e.encode('\\ud800');
            const dest = new Uint8Array(6);
            const into = e.encodeInto('a\\u00e9\\ud83d\\ude00b', dest);
            const into2 = e.encodeInto('\\ud83d\\ude00', new Uint8Array(3));
            const bom = new Uint8Array([0xEF, 0xBB, 0xBF, 0x41]);
            const dflt = new TextDecoder().decode(bom);
            const keep = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bom);
            const u16 = new TextDecoder('utf-16le').decode(new Uint8Array([0x41, 0x00, 0x42, 0x00]));
            let range = null; try { new TextDecoder('no-such-label'); } catch (err) { range = [err instanceof RangeError, err.name]; }
            let fatal = null; try { new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([0xFF])); } catch (err) { fatal = [err instanceof TypeError, err.name]; }
            const st = new TextDecoder();
            const emoji = [0xF0, 0x9F, 0x98, 0x80];
            const part1 = st.decode(new Uint8Array(emoji.slice(0, 2)), { stream: true });
            const part2 = st.decode(new Uint8Array(emoji.slice(2)), { stream: true });
            const bad = []; try { st.decode('str'); } catch (err) { bad.push(err instanceof TypeError); }
            const fromBuf = new TextDecoder().decode(new Uint8Array([104, 105]).buffer);
            await risuai.report({
                a: Array.from(a), lone: Array.from(lone), isU8: [a instanceof Uint8Array, a instanceof Object], into: [into.read, into.written, Array.from(dest)], into2: [into2.read, into2.written],
                dflt, keep, u16, range, fatal, part1, part2, bad, fromBuf, enc: [e.encoding, new TextDecoder().encoding, new TextDecoder('utf-16le').encoding, new TextDecoder('latin1').encoding, new TextDecoder().decode()],
            });
        `)
        const r = args[0]
        const enc = new TextEncoder()
        expect(r.a).toEqual(Array.from(enc.encode('h\u00e9llo\u{1F600}')))
        expect(r.lone).toEqual(Array.from(enc.encode('\ud800')))
        expect(r.lone).toEqual([0xef, 0xbf, 0xbd])
        expect(r.isU8).toEqual([true, true])
        const dest = new Uint8Array(6)
        const into = enc.encodeInto('a\u00e9\u{1F600}b', dest)
        expect(r.into).toEqual([into.read, into.written, Array.from(dest)])
        const into2 = enc.encodeInto('\u{1F600}', new Uint8Array(3))
        expect(r.into2).toEqual([into2.read, into2.written])
        const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x41])
        expect(r.dflt).toBe(new TextDecoder().decode(bom))
        expect(r.keep).toBe(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bom))
        expect(r.u16).toBe('AB')
        expect(r.range).toEqual([true, 'RangeError'])
        expect(r.fatal).toEqual([true, 'TypeError'])
        expect(r.part1 + r.part2).toBe('\u{1F600}')
        expect(r.part2).toBe('\u{1F600}')
        expect(r.bad).toEqual([true])
        expect(r.fromBuf).toBe('hi')
        expect(r.enc).toEqual(['utf-8', 'utf-8', 'utf-16le', new TextDecoder('latin1').encoding, ''])
    }, 30000)

    it('atob 와 btoa', async () => {
        const { args } = await runPlugin(`
            const fail = (f) => { try { f(); return null; } catch (e) { return [e instanceof DOMException, e.name, e.code, e instanceof Error, e instanceof Object]; } };
            const symFail = (f) => { try { f(); return null; } catch (e) { return [e instanceof TypeError, e instanceof Object, e.name, e.message]; } };
            await risuai.report({
                b: btoa('hello'), a: atob(' aGVs bG8= '), u: btoa(undefined), hi: btoa('\\u00ff\\u0000'),
                badBtoa: fail(() => btoa('\\ud55c')), badAtob: fail(() => atob('*')),
                symAtob: symFail(() => atob(Symbol())), symBtoa: symFail(() => btoa(Symbol())),
                objBtoa: [
                    btoa({ toString() { return 'ts'; } }),
                    btoa({ toString() { return 'ts'; }, [Symbol.toPrimitive](hint) { return 'p:' + hint; } }),
                    btoa({ valueOf() { return 'vo'; }, toString() { return 'ts'; } }),
                ],
                objAtob: atob({ [Symbol.toPrimitive](hint) { return hint === 'string' ? 'YQ==' : 'Yg=='; } }),
            });
        `)
        const r = args[0]
        // 문구는 이 시험 프로세스(V8)에서 템플릿 글자가 Symbol 에 던지는 것과 같다
        let v8Message = ''
        try {
            void `${Symbol() as unknown as string}`
        } catch (e) {
            v8Message = (e as Error).message
        }
        expect(v8Message).toBe('Cannot convert a Symbol value to a string')
        expect(r.symAtob).toEqual([true, true, 'TypeError', v8Message])
        expect(r.symBtoa).toEqual([true, true, 'TypeError', v8Message])
        // 객체 인자: 'string' 힌트로 글자가 된다(toString·Symbol.toPrimitive 의 결과). 바깥 V8 의 btoa 와 같다.
        expect(r.objBtoa).toEqual([btoa('ts'), btoa('p:string'), btoa('ts')])
        expect(r.objAtob).toBe(atob('YQ=='))
        expect(r.b).toBe('aGVsbG8=')
        expect(r.a).toBe('hello')
        expect(r.u).toBe('dW5kZWZpbmVk')
        expect(r.hi).toBe(btoa('\u00ff\u0000'))
        expect(r.badBtoa).toEqual([true, 'InvalidCharacterError', 5, true, true])
        expect(r.badAtob).toEqual([true, 'InvalidCharacterError', 5, true, true])
    }, 30000)
})

describe('sandboxGlobals: structuredClone', () => {
    it('복제한 값의 성질이 컨텍스트 안에서 유지된다', async () => {
        const { args } = await runPlugin(`
            const sparse = [1, , 3]; sparse.extra = 'e';
            const self = { name: 'self' }; self.me = self;
            const err = new TypeError('te');
            const src = { map: new Map([[1, { a: 1 }]]), set: new Set([1, 2]), date: new Date(1700000000000), re: /a+/gi, u8: new Uint8Array([1, 2, 3]), dv: new DataView(new ArrayBuffer(4)), self, sparse, err, str: new String('s'), big: 10n, nested: { list: [1, { z: 1 }] } };
            const c = structuredClone(src);
            const same = (a, b) => a !== b;
            const nameErr = [c.err instanceof TypeError, c.err.name, c.err.message];
            const plain = Object.getPrototypeOf(c) === Object.prototype;
            let fnErr = null; try { structuredClone({ f() {} }); } catch (e) { fnErr = [e instanceof DOMException, e.name, e.code]; }
            const buf = new ArrayBuffer(8);
            const moved = structuredClone(buf, { transfer: [buf] });
            let getterErr = null; try { structuredClone({ get x() { throw new RangeError('from getter'); } }); } catch (e) { getterErr = [e instanceof RangeError, e.message]; }
            await risuai.report({
                fresh: [same(c, src), same(c.map, src.map), same(c.nested, src.nested)],
                map: [c.map instanceof Map, c.map.get(1).a, c.map.get(1) !== src.map.get(1)],
                set: [c.set instanceof Set, c.set.has(2)], date: [c.date instanceof Date, c.date.getTime()], re: [c.re instanceof RegExp, c.re.source, c.re.flags],
                u8: [c.u8 instanceof Uint8Array, Array.from(c.u8)], dv: [c.dv instanceof DataView, c.dv.byteLength],
                circular: c.self.me === c.self && c.self !== self, sparseHole: [1 in c.sparse, c.sparse.length, c.sparse.extra, c.sparse instanceof Array],
                nameErr, str: [typeof c.str, c.str instanceof String, String(c.str)], big: [typeof c.big, String(c.big)], plain,
                fnErr, moved: [moved instanceof ArrayBuffer, moved.byteLength, buf.byteLength], getterErr,
                nested: c.nested.list[1].z,
            });
        `)
        const r = args[0]
        expect(r.fresh).toEqual([true, true, true])
        expect(r.map).toEqual([true, 1, true])
        expect(r.set).toEqual([true, true])
        expect(r.date).toEqual([true, 1700000000000])
        expect(r.re).toEqual([true, 'a+', 'gi'])
        expect(r.u8).toEqual([true, [1, 2, 3]])
        expect(r.dv).toEqual([true, 4])
        expect(r.circular).toBe(true)
        expect(r.sparseHole).toEqual([false, 3, 'e', true])
        expect(r.nameErr).toEqual([true, 'TypeError', 'te'])
        expect(r.str).toEqual(['object', true, 's'])
        expect(r.big).toEqual(['bigint', '10'])
        expect(r.plain).toBe(true)
        expect(r.fnErr).toEqual([true, 'DataCloneError', 25])
        expect(r.moved).toEqual([true, 8, 0])
        expect(r.getterErr).toEqual([true, 'from getter'])
        expect(r.nested).toBe(1)
    }, 30000)

    // 기대값은 이 시험 프로세스의 structuredClone(원본 Chromium 과 같은 V8)에서 같은 식을 돌려 구한다.
    it('타입 배열 12종과 DataView(byteOffset 이 0 이 아닌 보기), 같은 버퍼 공유, 길이 0 이 원본 structuredClone 과 같다', async () => {
        const tools = bytesTools()
        const expected = structuredClone(tools.sample())
        const { args } = await runPlugin(`
            const sampleOf = () => { ${BYTES_SAMPLE_SRC} };
            ${BYTES_SHAPE_SRC}
            const src = sampleOf();
            const c = structuredClone(src);
            await risuai.report(shape(c), sameBuf(c), c.b !== src.b, c.x !== src.x);
        `)
        expect(args[0]).toEqual(tools.shape(expected))
        // 같은 버퍼 위의 보기들과 그 버퍼가 복제본에서도 같은 버퍼를 본다
        expect(args[1]).toEqual(tools.sameBuf(expected))
        expect((args[1] as string[]).length).toBeGreaterThanOrEqual(3)
        expect(args[2]).toBe(true)
        expect(args[3]).toBe(true)
        // 12종과 DataView 가 모두 들어 있다
        const names = new Set(Object.values(args[0] as Record<string, unknown[]>).map((v) => v[0]))
        for (const n of ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array', 'DataView']) {
            expect(names.has(n), n).toBe(true)
        }
    }, 30000)

    it('떼어 낸 ArrayBuffer 와 그 위의 보기는 DataCloneError 다(글은 V8 과 같다)', async () => {
        const makes = [
            'const b = new ArrayBuffer(8); b.transfer(); return b',
            'const b = new ArrayBuffer(8); const v = new Uint8Array(b); b.transfer(); return v',
            'const b = new ArrayBuffer(8); const v = new DataView(b); b.transfer(); return { a: [v] }',
        ]
        const want = makes.map((make): string[] => {
            try {
                structuredClone(new Function(make)())
            } catch (e) {
                const err = e as DOMException
                return [String(err instanceof DOMException), err.name, err.message]
            }
            return ['false', 'none', '']
        })
        for (const w of want) expect(w).toEqual(['true', 'DataCloneError', 'An ArrayBuffer is detached and could not be cloned.'])
        const { args } = await runPlugin(`
            const out = [];
            const t = (f) => { try { structuredClone(f()); out.push(['false', 'none', '']); } catch (e) { out.push([String(e instanceof DOMException), e.name, e.message]); } };
            t(() => { const b = new ArrayBuffer(8); b.transfer(); return b; });
            t(() => { const b = new ArrayBuffer(8); const v = new Uint8Array(b); b.transfer(); return v; });
            t(() => { const b = new ArrayBuffer(8); const v = new DataView(b); b.transfer(); return { a: [v] }; });
            await risuai.report(out);
        `)
        expect(args[0]).toEqual(want)
    }, 30000)

    it('짝 없는 대리 문자가 복제 뒤에도 그대로다', async () => {
        const src = { s: 'a\ud800b\udc00', list: ['\udc00\ud800'] }
        const expected = structuredClone(src)
        const codes = (x: string) => Array.from({ length: x.length }, (_, i) => x.charCodeAt(i))
        const { args } = await runPlugin(`
            const c = structuredClone({ s: 'a\\ud800b\\udc00', list: ['\\udc00\\ud800'] });
            const codes = (x) => Array.from({ length: x.length }, (_, i) => x.charCodeAt(i));
            await risuai.report(c.s.length, codes(c.s), codes(c.list[0]));
        `)
        expect(args).toEqual([expected.s.length, codes(expected.s), codes(expected.list[0])])
        expect(codes(expected.s)).toEqual([0x61, 0xd800, 0x62, 0xdc00])
    }, 30000)
})

describe('sandboxGlobals: crypto', () => {
    const subtleCode = `
        const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
        const enc = new TextEncoder();
        const rawKey = new Uint8Array(Array.from({ length: 32 }, (_, i) => i));
        const fail = async (p) => { try { await p; return null; } catch (e) { return [e.name, e instanceof DOMException, e instanceof Error]; } };
        const digest = hex(await crypto.subtle.digest('SHA-256', enc.encode('abc')));
        const hk = await crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
        const sig = hex(await crypto.subtle.sign('HMAC', hk, enc.encode('message')));
        const verified = await crypto.subtle.verify('HMAC', hk, await crypto.subtle.sign('HMAC', hk, enc.encode('m')), enc.encode('m'));
        const ak = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', true, ['encrypt', 'decrypt']);
        const iv = new Uint8Array(12);
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ak, enc.encode('secret text'));
        const pt = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, ak, ct));
        const ctHex = hex(ct);
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const es = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, enc.encode('data'));
        const ecOk = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, es, enc.encode('data'));
        const jwk = await crypto.subtle.exportKey('jwk', ak);
        const misuse = await fail(crypto.subtle.sign('HMAC', ak, enc.encode('x')));
        const badAlg = await fail(crypto.subtle.digest('NOPE', enc.encode('x')));
        const rsa = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
        await risuai.report({
            digest, sig, verified, pt, ctHex,
            ecOk, isKey: [ak instanceof CryptoKey, pair.publicKey instanceof CryptoKey, pair.privateKey instanceof Object],
            keyProps: [ak.type, ak.extractable, ak.algorithm.name, ak.algorithm.length, ak.usages, pair.privateKey.type, pair.publicKey.algorithm.namedCurve],
            jwk: [jwk.kty, jwk.alg, jwk.ext], misuse, badAlg,
            rsa: [rsa.publicKey.algorithm.modulusLength, rsa.publicKey.algorithm.publicExponent instanceof Uint8Array, Array.from(rsa.publicKey.algorithm.publicExponent), rsa.publicKey.algorithm.hash.name],
            digestType: Object.prototype.toString.call(await crypto.subtle.digest('SHA-1', enc.encode('x'))),
        });
    `

    it('subtle: digest, HMAC, AES-GCM, ECDSA, RSA, exportKey, 오류', async () => {
        const { args } = await runPlugin(subtleCode, 30000)
        const r = args[0]
        expect(r.digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
        const rawKey = new Uint8Array(Array.from({ length: 32 }, (_, i) => i))
        const hmacKey = await webcrypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
        const expectedSig = Buffer.from(await webcrypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode('message'))).toString('hex')
        expect(r.sig).toBe(expectedSig)
        expect(r.verified).toBe(true)
        const aesKey = await webcrypto.subtle.importKey('raw', rawKey, 'AES-GCM', true, ['encrypt'])
        const expectedCt = Buffer.from(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, aesKey, new TextEncoder().encode('secret text'))).toString('hex')
        expect(r.ctHex).toBe(expectedCt)
        expect(r.pt).toBe('secret text')
        expect(r.ecOk).toBe(true)
        expect(r.isKey).toEqual([true, true, true])
        expect(r.keyProps).toEqual(['secret', true, 'AES-GCM', 256, ['encrypt', 'decrypt'], 'private', 'P-256'])
        expect(r.jwk).toEqual(['oct', 'A256GCM', true])
        expect(r.misuse).toEqual(['InvalidAccessError', true, true])
        expect(r.badAlg?.[1]).toBe(true)
        expect(r.rsa).toEqual([2048, true, [1, 0, 1], 'SHA-256'])
        expect(r.digestType).toBe('[object ArrayBuffer]')
    }, 60000)

    it('getRandomValues, randomUUID, 직접 생성 금지', async () => {
        const { args } = await runPlugin(`
            const arr = new Uint8Array(32);
            const back = crypto.getRandomValues(arr);
            const fail = (f) => { try { f(); return null; } catch (e) { return [e.name, e instanceof DOMException, e.code]; } };
            const ints = crypto.getRandomValues(new Uint32Array(4));
            const i16 = new Int16Array(8); crypto.getRandomValues(i16);
            await risuai.report({
                same: back === arr, nonZero: arr.some((x) => x !== 0), ints: ints.length, i16: Array.from(i16).some((x) => x !== 0),
                f32: fail(() => crypto.getRandomValues(new Float32Array(2))), big: fail(() => crypto.getRandomValues(new Uint8Array(65537))),
                ok64k: crypto.getRandomValues(new Uint8Array(65536)).length,
                uuid: [crypto.randomUUID(), crypto.randomUUID()],
                ctor: [fail(() => new Crypto()), fail(() => new SubtleCrypto()), fail(() => new CryptoKey())],
                inst: [crypto instanceof Crypto, crypto.subtle instanceof SubtleCrypto],
            });
        `)
        const r = args[0]
        expect(r.same).toBe(true)
        expect(r.nonZero).toBe(true)
        expect(r.ints).toBe(4)
        expect(r.i16).toBe(true)
        expect(r.f32).toEqual(['TypeMismatchError', true, 17])
        expect(r.big).toEqual(['QuotaExceededError', true, 22])
        expect(r.ok64k).toBe(65536)
        for (const u of r.uuid) expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        expect(r.uuid[0]).not.toBe(r.uuid[1])
        expect(r.ctor.map((x: string[] | null) => x?.[0])).toEqual(['TypeError', 'TypeError', 'TypeError'])
        expect(r.inst).toEqual([true, true])
    }, 30000)
})

describe('sandboxGlobals: AbortController', () => {
    it('abort, reason, onabort, once, throwIfAborted, timeout, any', async () => {
        const { args } = await runPlugin(`
            const c = new AbortController();
            let onabortCount = 0, listenerCount = 0, onceCount = 0;
            c.signal.onabort = () => { onabortCount++; };
            c.signal.addEventListener('abort', () => { listenerCount++; });
            c.signal.addEventListener('abort', () => { onceCount++; }, { once: true });
            const before = c.signal.aborted;
            c.abort(); c.abort('later');
            let thrown = null; try { c.signal.throwIfAborted(); } catch (e) { thrown = e === c.signal.reason; }
            const d = new AbortController(); d.abort('x');
            const t = AbortSignal.timeout(30);
            const tl = await new Promise((r) => t.addEventListener('abort', () => r([t.aborted, t.reason.name, t.reason.code, t.reason instanceof DOMException])));
            const e1 = new AbortController(), e2 = new AbortController();
            const any = AbortSignal.any([e1.signal, e2.signal]);
            e2.abort('second');
            const pre = AbortSignal.abort('pre');
            const anyPre = AbortSignal.any([pre]);
            let illegal = null; try { new AbortSignal(); } catch (e) { illegal = [e instanceof TypeError, e.message]; }
            const ev = await new Promise((r) => { const f = new AbortController(); f.signal.addEventListener('abort', (e) => r([e.type, e.target === f.signal, e.currentTarget === f.signal, e instanceof Event, typeof e.timeStamp, e.defaultPrevented])); f.abort(); });
            const custom = new CustomEvent('k', { detail: { a: 1 }, cancelable: true });
            const et = new EventTarget(); let got = null; et.addEventListener('k', (e) => { got = e.detail.a; e.preventDefault(); });
            const dispatchResult = et.dispatchEvent(custom);
            const obj = new EventTarget(); let handled = 0; const handler = { handleEvent() { handled++; } };
            obj.addEventListener('z', handler); obj.addEventListener('z', handler); obj.dispatchEvent(new Event('z')); obj.removeEventListener('z', handler); obj.dispatchEvent(new Event('z'));
            const order = []; const o2 = new EventTarget();
            o2.addEventListener('e', (ev) => { order.push(1); ev.stopImmediatePropagation(); }); o2.addEventListener('e', () => order.push(2)); o2.dispatchEvent(new Event('e'));
            await risuai.report({
                before, after: [c.signal.aborted, c.signal.reason.name, c.signal.reason.code, c.signal.reason instanceof DOMException], thrown, x: [d.signal.reason, d.signal.aborted],
                counts: [onabortCount, listenerCount, onceCount], tl, any: [any.aborted, any.reason], anyPre: [anyPre.aborted, anyPre.reason], illegal, ev,
                custom: [got, dispatchResult, custom.defaultPrevented, custom.detail.a], handled, order,
            });
        `)
        const r = args[0]
        expect(r.before).toBe(false)
        expect(r.after).toEqual([true, 'AbortError', 20, true])
        expect(r.thrown).toBe(true)
        expect(r.x).toEqual(['x', true])
        expect(r.counts).toEqual([1, 1, 1])
        expect(r.tl).toEqual([true, 'TimeoutError', 23, true])
        expect(r.any).toEqual([true, 'second'])
        expect(r.anyPre).toEqual([true, 'pre'])
        expect(r.illegal).toEqual([true, 'Illegal constructor'])
        expect(r.ev).toEqual(['abort', true, true, true, 'number', false])
        expect(r.custom).toEqual([1, false, true, 1])
        expect(r.handled).toBe(1)
        expect(r.order).toEqual([1])
    }, 30000)
})

// 엔진의 전역 목록. 격리 안의 전역은 V8 내장과 contextGlobalsScript.ts 가 넣은 것뿐이다(바깥 프로세스의 것이 하나도 없다). 아래 목록이 그 파일 머리의 전역 표와 같은지 진짜 자식에서 확인한다.
// 원본 iframe 에는 있지만 넣지 않은 것은 표의 '넣지 않는 것' 줄에 이유와 함께 있다. 새로 채운 전역의 동작은 browserGlobals.test.ts 가 본다.
describe('sandboxGlobals: 전역 목록', () => {
    const PRESENT_FUNCTIONS = [
        'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'queueMicrotask', 'atob', 'btoa', 'structuredClone', 'URL', 'URLSearchParams', 'URLPattern',
        'TextEncoder', 'TextDecoder', 'AbortController', 'AbortSignal', 'Event', 'CustomEvent', 'EventTarget', 'DOMException', 'Crypto', 'SubtleCrypto', 'CryptoKey',
        'Headers', 'Request', 'Response', 'Blob', 'File', 'FormData', 'ReadableStream', 'ReadableStreamDefaultReader', 'ReadableStreamBYOBReader', 'ReadableStreamDefaultController',
        'ReadableByteStreamController', 'ReadableStreamBYOBRequest', 'WritableStream', 'WritableStreamDefaultWriter', 'WritableStreamDefaultController',
        'TransformStream', 'TransformStreamDefaultController', 'ByteLengthQueuingStrategy', 'CountQueuingStrategy',
        'TextEncoderStream', 'TextDecoderStream', 'CompressionStream', 'DecompressionStream', 'MessageEvent', 'MessagePort', 'MessageChannel', 'BroadcastChannel', 'Navigator',
    ]
    const PRESENT_OBJECTS = ['console', 'performance', 'crypto', 'window', 'self', 'navigator']
    // 넣지 않는 전역: 네트워크, 화면·저장, 이 프로세스(Node)의 것
    const ABSENT = [
        'fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource', 'document', 'location', 'localStorage', 'sessionStorage', 'indexedDB',
        'process', 'Buffer', 'require', 'module', 'global', 'setImmediate', 'clearImmediate',
    ]
    // 격리 안의 V8 내장 이름은 이 시험 프로세스의 새 vm 컨텍스트(같은 V8 의 내장만 가진 전역)에서 구한다. 손으로 적지 않는다.
    // SharedArrayBuffer: 브라우저는 교차 출처 격리(cross-origin isolated)일 때만 준다. reference/ 에는 Cross-Origin-Opener-Policy·Cross-Origin-Embedder-Policy 머리가 없다
    //  (명세 작성자가 grep 으로 확인했다). 그래서 원본 iframe 에는 없다고 추정하지만 격리에는 있다(Chromium 에서 직접 확인하지 못했다. 지우는 코드는 두지 않았다).
    const V8_BUILTINS = vm.runInNewContext('Object.getOwnPropertyNames(globalThis)') as string[]
    // 다리 코드(Risuai, risuai, initOldApiGlobal)를 뺀 모든 전역 이름(정렬). 새 전역이 생기면 이 시험이 실패한다.
    const EXPECTED_NAMES = [...new Set([...V8_BUILTINS, ...PRESENT_FUNCTIONS, ...PRESENT_OBJECTS])].sort()
    // 전역 속성의 설명자 모양: [data|accessor, writable, enumerable, configurable, set 이 있는지]. 같은 식을 엔진과 이 시험 프로세스(Node)에서 돌려 견준다.
    // window 와 self 는 Node 에 없어 견줄 값이 없다. 격리에서는 열거되는 데이터 속성이다.
    const SHAPE_SRC = `(n) => { const d = Object.getOwnPropertyDescriptor(globalThis, n); if (!d) return null; return 'value' in d ? ['data', d.writable, d.enumerable, d.configurable, false] : ['accessor', false, d.enumerable, d.configurable, d.set !== undefined]; }`
    const NODE_HAS = (n: string): boolean => Object.getOwnPropertyDescriptor(globalThis, n) !== undefined
    const SHAPE_NAMES = [
        ...PRESENT_FUNCTIONS.filter(NODE_HAS), 'console', 'performance', 'crypto', 'navigator',
    ]

    it('넣은 전역은 있고, 넣지 않는 전역은 없고, 이름 목록이 표와 같다', async () => {
        const { args } = await runPlugin(`
            const types = {};
            for (const n of ${JSON.stringify([...PRESENT_FUNCTIONS, ...PRESENT_OBJECTS, ...ABSENT])}) types[n] = typeof globalThis[n];
            const bridge = ['Risuai', 'risuai', 'initOldApiGlobal'];
            const names = Object.getOwnPropertyNames(globalThis).filter((n) => !bridge.includes(n)).sort();
            const enumerable = Object.keys(globalThis);
            const shapeOf = ${SHAPE_SRC};
            const shapes = {};
            for (const n of ${JSON.stringify(SHAPE_NAMES)}) shapes[n] = shapeOf(n);
            const windowShapes = [shapeOf('window'), shapeOf('self')];
            await risuai.report({ types, names, enumerable, shapes, windowShapes, same: [window === globalThis, self === globalThis] });
        `)
        const r = args[0]
        for (const n of PRESENT_FUNCTIONS) expect({ n, t: r.types[n] }).toEqual({ n, t: 'function' })
        for (const n of PRESENT_OBJECTS) expect({ n, t: r.types[n] }).toEqual({ n, t: 'object' })
        for (const n of ABSENT) expect({ n, t: r.types[n] }).toEqual({ n, t: 'undefined' })
        expect(r.names).toEqual(EXPECTED_NAMES)
        // 전역 속성의 설명자 모양이 이 시험 프로세스의 Node 와 같다(연산 8개는 열거되고, 클래스는 열거되지 않고, console 은 열거되지 않고, performance 는 get·set 접근자, crypto 와 navigator 는 get 만 있는 접근자)
        const shapeOf = new Function('return ' + SHAPE_SRC)() as (n: string) => unknown
        const nodeShapes = Object.fromEntries(SHAPE_NAMES.map((n) => [n, shapeOf(n)]))
        expect(r.shapes).toEqual(nodeShapes)
        // window 와 self 는 Node 에 없어 견주지 않는다. 격리에서는 열거되는 데이터 속성이다.
        expect(r.windowShapes).toEqual([['data', true, true, true, false], ['data', true, true, true, false]])
        expect(r.same).toEqual([true, true])
    }, 30000)

    it('performance 와 crypto 에 값을 넣어 보는 동작이 Node 와 같다(performance 는 접근자인 채 값이 바뀌고, crypto 는 넣어지지 않는다)', async () => {
        // 이 시험 프로세스의 전역을 바꾸지 않으려고 같은 글을 별도의 Node 프로세스에서 돌려 기대값을 얻는다.
        const probe = `const sh = ${SHAPE_SRC}; const out = {}; for (const n of ['performance', 'crypto']) { const before = globalThis[n]; const ok = Reflect.set(globalThis, n, 1); out[n] = [ok, sh(n), globalThis[n] === before ? 'same' : String(globalThis[n])]; }`
        const nodeOut = JSON.parse(execFileSync(process.execPath, ['-e', probe + 'console.log(JSON.stringify(out))'], { encoding: 'utf8' }))
        const { args } = await runPlugin(probe + 'await risuai.report(out);')
        expect(args[0]).toEqual(nodeOut)
        // 확인한 값(Node 24.19): performance 는 [true, 접근자, 1], crypto 는 [false, 접근자, same]
        expect(nodeOut.performance[0]).toBe(true)
        expect(nodeOut.crypto[0]).toBe(false)
    }, 30000)

    it('Response 와 ReadableStream 에서 Function 생성자로 코드를 만들 수 없다(원본 CSP 처럼 EvalError)', async () => {
        const { args } = await runPlugin(`
            const paths = (v) => [
                () => v.constructor.constructor('return 1')(),
                () => Object.getPrototypeOf(v).constructor.constructor('return 1')(),
                () => Object.getPrototypeOf(Object.getPrototypeOf(v)).constructor.constructor('return 1')(),
            ];
            const res = [];
            for (const v of [Response, ReadableStream, new Response('x'), new ReadableStream(), Headers, new Headers(), WritableStream, TransformStream, new Response('x').body]) {
                for (const t of paths(v)) { try { res.push(t()); } catch (e) { res.push('threw:' + e.name); } }
            }
            await risuai.report(res);
        `)
        expect(args[0].length).toBeGreaterThan(20)
        // 원본: reference/src/ts/plugins/apiV3/factory.ts:466, 930 ('unsafe-eval' 없음)
        expect(args[0].every((x: string) => x === 'threw:EvalError')).toBe(true)
    }, 30000)
})

// 글자 변환(TextEncoder, atob, btoa)과 글자를 서버 쪽으로 넘기는 일(URL, Response, 메시지)은 서버 쪽 Node 의 구현을 쓴다. 글자는 구조 복제로 널 글자와 짝 없는 서로게이트까지 그대로 오간다.
// 기대값은 이 시험 프로세스의 Node 구현에서 구한다.
describe('sandboxGlobals: 서버 쪽 Node 구현을 쓰는 글자 변환', () => {
    const STRINGS = ['', 'a', 'a\u0000b', '\u0000', 'héllo\u{1F600}', '\ud800', 'a\ud800b', '\udc00\ud800', '\ud83d', '😀\ud83d', '߿ࠀ￿', 'x'.repeat(100000) + '€']

    it('TextEncoder.encode 와 encodeInto 는 Node 의 구현과 같다', async () => {
        const dests = [0, 1, 2, 3, 4, 5, 8, 20]
        const { args } = await runPlugin(`
            const strings = ${JSON.stringify(STRINGS)};
            const e = new TextEncoder();
            const enc = strings.map((s) => { const b = e.encode(s); return [b.length, Array.from(b.subarray(0, 40)), Array.from(b.subarray(Math.max(0, b.length - 4)))]; });
            const into = [];
            for (const s of strings.slice(0, 11)) for (const n of ${JSON.stringify(dests)}) { const d = new Uint8Array(n); const r = e.encodeInto(s, d); into.push([r.read, r.written, Array.from(d)]); }
            const sub = new Uint8Array(10); const r2 = e.encodeInto('abc', sub.subarray(2, 4));
            await risuai.report({ enc, into, sub: [r2.read, r2.written, Array.from(sub)], und: Array.from(e.encode()), num: Array.from(e.encode(12)) });
        `)
        const r = args[0]
        const node = new TextEncoder()
        expect(r.enc).toEqual(STRINGS.map((s) => { const b = node.encode(s); return [b.length, Array.from(b.subarray(0, 40)), Array.from(b.subarray(Math.max(0, b.length - 4)))] }))
        const into: unknown[] = []
        for (const s of STRINGS.slice(0, 11)) for (const n of dests) { const d = new Uint8Array(n); const x = node.encodeInto(s, d); into.push([x.read, x.written, Array.from(d)]) }
        expect(r.into).toEqual(into)
        const sub = new Uint8Array(10)
        const x2 = node.encodeInto('abc', sub.subarray(2, 4))
        expect(r.sub).toEqual([x2.read, x2.written, Array.from(sub)])
        expect(r.und).toEqual([])
        expect(r.num).toEqual([49, 50])
    }, 30000)

    it('btoa 와 atob 는 Node 의 구현과 같다(널 글자, 공백, 패딩, 잘못된 글자)', async () => {
        const encodeInputs = ['', 'a', 'ab', 'abc', 'abcd', 'a\u0000b', '\u0000\u0000\u0000', 'ÿþ\u0080', 'x'.repeat(1000), 'Ā', 'a\ud800', 'あ']
        const decodeInputs = ['', 'YQ==', 'YQ=', 'YQ', 'YWI=', 'YWI', 'YWJj', 'YWJjZA==', ' Y W J j\n', 'YQBi', 'AAAA', 'A', 'AA', 'AAA', 'AAAAA', 'YQ===', '=', '==', 'Y=Q=', 'YQ==YQ==', 'Y\u0000Q=', '-_', '+/+/', 'ĀAAA', 'YR==', 'a\tb c', '\f', 'YWJj ']
        const { args } = await runPlugin(`
            const enc = (s) => { try { return btoa(s); } catch (e) { return 'THROWN ' + e.name + ' ' + e.code; } };
            const dec = (s) => { try { return Array.from(atob(s), (c) => c.charCodeAt(0)); } catch (e) { return 'THROWN ' + e.name + ' ' + e.code; } };
            await risuai.report({ enc: ${JSON.stringify(encodeInputs)}.map(enc), dec: ${JSON.stringify(decodeInputs)}.map(dec), noArg: [(() => { try { btoa(); } catch (e) { return e.name; } })(), (() => { try { atob(); } catch (e) { return e.name; } })()] });
        `)
        const r = args[0]
        const nodeEnc = (s: string) => { try { return btoa(s) } catch (e) { return `THROWN ${(e as Error).name} ${(e as { code?: number }).code}` } }
        const nodeDec = (s: string) => { try { return Array.from(atob(s), (c) => c.charCodeAt(0)) } catch (e) { return `THROWN ${(e as Error).name} ${(e as { code?: number }).code}` } }
        expect(r.enc).toEqual(encodeInputs.map(nodeEnc))
        expect(r.dec).toEqual(decodeInputs.map(nodeDec))
        expect(r.noArg).toEqual(['TypeError', 'TypeError'])
        // 오류 문구는 Chrome 의 것이다
        const { args: msgs } = await runPlugin(`
            const m = (f) => { try { f(); } catch (e) { return e.message; } };
            await risuai.report([m(() => btoa('\\u3042')), m(() => atob('*')), m(() => atob()), m(() => btoa())]);
        `)
        expect(msgs[0]).toEqual([
            "Failed to execute 'btoa' on 'Window': The string to be encoded contains characters outside of the Latin1 range.",
            "Failed to execute 'atob' on 'Window': The string to be decoded is not correctly encoded.",
            "Failed to execute 'atob' on 'Window': 1 argument required, but only 0 present.",
            "Failed to execute 'btoa' on 'Window': 1 argument required, but only 0 present.",
        ])
    }, 30000)

    it('널 글자와 짝 없는 서로게이트가 URLSearchParams, URL, Response, 메시지로 끊김 없이 간다', async () => {
        const { args } = await runPlugin(`
            const nul = new URLSearchParams('a=b\\u0000c&d%00=e');
            const lone = new URLSearchParams('a=\\ud800x');
            const body = new Response('a\\u0000b\\ud800');
            const bytes = Array.from(new Uint8Array(await body.arrayBuffer()));
            const text = await new Response(new TextEncoder().encode('p\\u0000q')).text();
            const cloned = structuredClone('a\\u0000b\\ud800c');
            await risuai.report({
                nul: [nul.get('a').length, Array.from(nul.keys()), nul.get('a').charCodeAt(1)], lone: lone.get('a'), bytes, text: [text.length, text.charCodeAt(1)],
                cloned: [cloned.length, cloned.charCodeAt(1), cloned.charCodeAt(3)], echo: ['a\\u0000b', '\\ud800'],
            });
        `)
        const r = args[0]
        const nul = new URLSearchParams('a=b\u0000c&d%00=e')
        expect(r.nul).toEqual([nul.get('a')!.length, Array.from(nul.keys()), 0])
        expect(r.lone).toBe(new URLSearchParams('a=\ud800x').get('a'))
        expect(r.bytes).toEqual(Array.from(new TextEncoder().encode('a\u0000b\ud800')))
        expect(r.text).toEqual([3, 0])
        expect(r.cloned).toEqual([5, 0, 0xd800])
        // 본체로 가는 메시지(RPC)도 널 글자와 짝 없는 서로게이트를 그대로 둔다
        expect(r.echo).toEqual(['a\u0000b', '\ud800'])
    }, 30000)
})

// 같은 코드를 컨텍스트 안과 이 시험 프로세스(Node 의 WHATWG 구현. 원본 iframe 의 브라우저와 같은 표준)에서 돌려 값이 같은지 비교한다. 오류는 이름만 비교한다.
const FETCH_HELPERS = `
    const errName = async (f) => { try { await f(); return 'no-error'; } catch (e) { return (e && e.name) || String(e); } };
    const hdrs = (h) => { const out = []; h.forEach((v, k) => { out.push([k, v]); }); return out; };
    const collect = async (stream) => { const r = stream.getReader(); const out = []; for (;;) { const x = await r.read(); if (x.done) break; out.push(x.value); } return out; };
    const bytesOf = async (stream) => (await collect(stream)).map((u) => Array.from(u));
    const enc = (s) => new TextEncoder().encode(s);
`

function fetchProgram(cases: Record<string, string>, tail: string): string {
    const body = Object.entries(cases)
        .map(([label, src]) => `try { out[${JSON.stringify(label)}] = await (async () => {\n${src}\n})(); } catch (e) { out[${JSON.stringify(label)}] = 'THROWN ' + ((e && e.name) || e); }`)
        .join('\n')
    return `${FETCH_HELPERS}\nconst out = {};\n${body}\n${tail}`
}

async function compareCases(cases: Record<string, string>): Promise<void> {
    const { args } = await runPlugin(fetchProgram(cases, 'await risuai.report(out);'), 40000)
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => () => Promise<unknown>
    const expected = (await new AsyncFunction(fetchProgram(cases, 'return out;'))()) as Record<string, unknown>
    const actual = args[0] as Record<string, unknown>
    expect(Object.keys(actual)).toEqual(Object.keys(expected))
    for (const label of Object.keys(expected)) {
        expect({ label, value: actual[label] }).toEqual({ label, value: expected[label] })
    }
}

describe('sandboxGlobals: Headers, Response, 스트림', () => {
    it('Headers: 만들기, 이름과 값 검사, 정렬, set-cookie, 반복', async () => {
        await compareCases({
            'init 세 방식': `
                const a = new Headers({ B: '2', a: '1' }); const b = new Headers([['b', '2'], ['A', '1']]); const c = new Headers(a); const d = new Headers(new Map([['x', 'y']]));
                return [hdrs(a), hdrs(b), hdrs(c), hdrs(d), [...a.keys()], [...a.values()], [...a.entries()], [...a]];`,
            'append set delete get has': `
                const h = new Headers(); h.append('X-A', '1'); h.append('x-a', '2'); h.set('Y', 'y'); h.append('y', 'z'); h.set('X-A', 'only');
                const r = [h.get('x-a'), h.get('Y'), h.has('x-a'), h.has('nope'), h.get('nope')]; h.delete('x-a'); r.push(h.has('x-a'), hdrs(h)); return r;`,
            '이름 순서와 같은 이름 잇기': `const h = new Headers([['b', '1'], ['a', '2'], ['c', '3'], ['a', '4']]); return [hdrs(h), [...h.keys()], [...h.values()]];`,
            'set-cookie': `
                const h = new Headers(); h.append('Set-Cookie', 'a=1'); h.append('set-cookie', 'b=2'); h.append('x', 'y');
                return [hdrs(h), h.getSetCookie(), h.get('set-cookie'), [...h]];`,
            '값 앞뒤 공백': `const h = new Headers(); h.append('a', ' \\t v w \\t '); return [h.get('a'), h.get('A')];`,
            '잘못된 이름': `return [await errName(() => new Headers({ 'a b': 'x' })), await errName(() => new Headers().append('', 'x')), await errName(() => new Headers().set('a\\n', 'x')), await errName(() => new Headers().get('a:b'))];`,
            '잘못된 값': `return [await errName(() => new Headers().append('a', 'x\\ny')), await errName(() => new Headers().append('a', 'x\\0y')), await errName(() => new Headers().set('a', 'x\\ry'))];`,
            '잘못된 init': `return [await errName(() => new Headers([['a']])), await errName(() => new Headers([['a', 'b', 'c']])), await errName(() => new Headers(null)), await errName(() => new Headers('x')), await errName(() => new Headers([1]))];`,
            '인자 개수': `return [await errName(() => new Headers().append('a')), await errName(() => new Headers().get()), await errName(() => new Headers().set('a'))];`,
            forEach: `
                const h = new Headers({ b: '2', a: '1' }); const t = {}; const calls = [];
                h.forEach(function (v, k, o) { calls.push([v, k, o === h, this === t]); }, t);
                return [calls, await errName(() => h.forEach(1))];`,
            '태그와 instance': `return [Object.prototype.toString.call(new Headers()), new Headers() instanceof Headers, typeof Headers.prototype[Symbol.iterator], Headers.prototype[Symbol.iterator] === Headers.prototype.entries];`,
        })
    }, 60000)

    it('Response: 만들기, status, headers, body 종류, 오류', async () => {
        await compareCases({
            '글자 body': `const r = new Response('h\\u00e9llo'); return [r.status, r.ok, r.statusText, r.type, r.url, r.redirected, r.bodyUsed, hdrs(r.headers), await r.text(), r.bodyUsed];`,
            '바이트 body': `
                const a = new Response(new Uint8Array([104, 105])); const b = new Response(new Uint8Array([1, 2, 3, 4]).buffer); const c = new Response(new Uint8Array([1, 2, 3, 4]).subarray(1, 3));
                return [hdrs(a.headers), await a.text(), Array.from(new Uint8Array(await b.arrayBuffer())), Array.from(await c.bytes()), hdrs(c.headers)];`,
            'URLSearchParams body': `const r = new Response(new URLSearchParams({ a: '1 2', b: 'x&y' })); return [hdrs(r.headers), await r.text()];`,
            '스트림 body': `
                const r = new Response(new ReadableStream({ start(c) { c.enqueue(enc('ab')); c.enqueue(enc('cd')); c.close(); } }));
                return [hdrs(r.headers), await r.text()];`,
            '그 밖의 body': `return [await new Response(123).text(), await new Response({ a: 1 }).text(), hdrs(new Response(123).headers)];`,
            '빈 body': `
                const a = new Response(); const b = new Response(null); const c = new Response('');
                return [a.body, b.body, c.body !== null, await a.text(), await b.text(), await c.text(), a.bodyUsed, hdrs(c.headers)];`,
            'init 값': `
                const r = new Response('x', { status: 201, statusText: 'Made', headers: { 'X-A': '1', 'content-type': 'text/x' } });
                return [r.status, r.ok, r.statusText, hdrs(r.headers), r.headers === r.headers, new Response('x', { status: 404 }).ok, new Response('x', { status: 599 }).ok, new Response('x', { status: 299 }).ok, new Response('x', { status: 200.9 }).status];`,
            '범위 밖 status': `return [await errName(() => new Response('x', { status: 199 })), await errName(() => new Response('x', { status: 600 })), await errName(() => new Response('x', { status: 99 })), await errName(() => new Response(null, { status: 101 })), await errName(() => new Response('x', { status: -1 }))];`,
            'null body status': `return [await errName(() => new Response('x', { status: 204 })), await errName(() => new Response('x', { status: 205 })), await errName(() => new Response('x', { status: 304 })), new Response(null, { status: 204 }).status, new Response(null, { status: 304 }).status];`,
            '잘못된 statusText 와 init': `return [await errName(() => new Response('x', { statusText: 'a\\nb' })), await errName(() => new Response('x', 5)), await errName(() => new Response('x', { headers: { 'a b': 'c' } }))];`,
            '잠긴 스트림 body': `const s = new ReadableStream(); s.getReader(); return await errName(() => new Response(s));`,
            '읽기 메서드': `
                const j = await new Response('{"a":[1,2]}').json();
                const t = await new Response('x').text();
                const ab = Array.from(new Uint8Array(await new Response('ab').arrayBuffer()));
                const by = Array.from(await new Response('ab').bytes());
                const bom = await new Response(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])).text();
                const bad = await errName(() => new Response('not json').json());
                const u8 = Object.prototype.toString.call(await new Response('ab').bytes());
                return [j, t, ab, by, bom, bad, u8, Object.prototype.toString.call(await new Response('ab').arrayBuffer())];`,
            '두 번 읽기': `
                const r = new Response('x'); await r.text();
                return [r.bodyUsed, await errName(() => r.text()), await errName(() => r.json()), await errName(() => r.arrayBuffer()), await errName(() => r.bytes()), await errName(() => r.clone())];`,
            'body 가 null 이면 읽어도 bodyUsed 가 아니다': `const r = new Response(null); await r.text(); await r.text(); return r.bodyUsed;`,
            'bodyUsed 와 body': `
                const r = new Response('x'); const before = r.bodyUsed; const rd = r.body.getReader(); const mid = r.bodyUsed; await rd.read();
                return [before, mid, r.bodyUsed, r.body === r.body, r.body.locked, await errName(() => r.text())];`,
            '잠긴 body 읽기': `const r = new Response('x'); r.body.getReader(); return [await errName(() => r.text()), await errName(() => r.clone()), r.bodyUsed];`,
            '조각': `const r = new Response('abc'); const rd = r.body.getReader(); const x = await rd.read(); const y = await rd.read(); return [Object.prototype.toString.call(x.value), Array.from(x.value), x.done, y.done, y.value];`,
            clone: `
                const r = new Response('abc', { status: 202, statusText: 'Acc', headers: { a: '1' } }); const c = r.clone();
                return [await r.text(), await c.text(), c.status, c.statusText, hdrs(c.headers), c.headers !== r.headers, r.bodyUsed, c.bodyUsed];`,
            '스트림 body 의 clone': `
                const r = new Response(new ReadableStream({ start(c) { c.enqueue(enc('xy')); c.close(); } })); const c = r.clone();
                return [await c.text(), await r.text()];`,
            'body 를 만든 뒤 clone': `const r = new Response('abc'); r.body; const c = r.clone(); return [await c.text(), await r.text()];`,
            'Response.json': `
                const r = Response.json({ a: 1 }); const s = Response.json([1], { status: 201, headers: { 'content-type': 'x/y' } });
                return [await r.text(), hdrs(r.headers), r.status, hdrs(s.headers), s.status, await errName(() => Response.json(undefined)), await errName(() => Response.json(1n)), await errName(() => Response.json())];`,
            'Response.redirect': `
                const r = Response.redirect('http://a.example/p q', 301); const d = Response.redirect('http://a.example/');
                return [r.status, r.headers.get('location'), d.status, r.type, r.body, await errName(() => Response.redirect('http://a/', 200)), await errName(() => Response.redirect('not a url')), await errName(() => Response.redirect('http://a/', 304))];`,
            'Response.error': `const r = Response.error(); return [r.type, r.status, r.ok, r.statusText, hdrs(r.headers), r.body, r.bodyUsed, await r.text()];`,
            '태그': `return [Object.prototype.toString.call(new Response()), new Response() instanceof Response, typeof Response.prototype.clone, typeof Response.json, await errName(() => Response.prototype.text.call({}))];`,
        })
    }, 60000)

    it('ReadableStream, WritableStream, TransformStream: 읽기, tee, 파이프, for await, from, BYOB, 전략', async () => {
        await compareCases({
            읽기: `
                const rs = new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); c.enqueue(new Uint8Array([2, 3])); c.close(); } });
                return [rs.locked, await bytesOf(rs), rs.locked];`,
            tee: `
                const [a, b] = new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); c.enqueue(new Uint8Array([2])); c.close(); } }).tee();
                return [await bytesOf(a), await bytesOf(b)];`,
            pipeThrough: `
                const rs = new ReadableStream({ start(c) { c.enqueue(1); c.enqueue(2); c.close(); } });
                const out = rs.pipeThrough(new TransformStream({ transform(chunk, ctl) { ctl.enqueue(chunk * 10); } }));
                return await collect(out);`,
            pipeTo: `
                const written = []; let closed = false;
                const rs = new ReadableStream({ start(c) { c.enqueue('a'); c.enqueue('b'); c.close(); } });
                await rs.pipeTo(new WritableStream({ write(chunk) { written.push(chunk); }, close() { closed = true; } }));
                return [written, closed];`,
            'for await': `
                const rs = new ReadableStream({ start(c) { c.enqueue(1); c.enqueue(2); c.enqueue(3); c.close(); } });
                const got = []; for await (const x of rs) got.push(x);
                return [got, rs.locked];`,
            from: `
                const a = await collect(ReadableStream.from([1, 2, 3]));
                async function* gen() { yield 'x'; yield 'y'; }
                const b = await collect(ReadableStream.from(gen()));
                return [a, b];`,
            BYOB: `
                const rs = new ReadableStream({ type: 'bytes', start(c) { c.enqueue(new Uint8Array([1, 2, 3, 4])); c.close(); } });
                const r = rs.getReader({ mode: 'byob' });
                const x = await r.read(new Uint8Array(2)); const y = await r.read(new Uint8Array(2)); const z = await r.read(new Uint8Array(2));
                return [[x.done, Array.from(x.value)], [y.done, Array.from(y.value)], [z.done, z.value.length]];`,
            '전략': `
                const c = new CountQueuingStrategy({ highWaterMark: 3 }); const b = new ByteLengthQueuingStrategy({ highWaterMark: 5 });
                let desired = null; new ReadableStream({ start(ctl) { desired = ctl.desiredSize; } });
                return [c.highWaterMark, c.size(), b.highWaterMark, b.size(new Uint8Array(4)), desired];`,
            '잠금과 오류': `
                const s = new ReadableStream(); const rd = s.getReader();
                const r = [s.locked, await errName(() => s.getReader())]; rd.releaseLock(); r.push(s.locked);
                r.push(await errName(() => new ReadableStream({ pull() { throw new RangeError('p'); } }).getReader().read()));
                r.push(await errName(() => new WritableStream({ write() { throw new TypeError('w'); } }).getWriter().write(1)));
                return r;`,
            'cancel 과 오류 스트림': `
                let reason = null; const s = new ReadableStream({ cancel(r) { reason = r; } }); await s.cancel('why');
                const e = new ReadableStream({ start(c) { c.error(new TypeError('boom')); } });
                return [reason, await errName(() => e.getReader().read()), await errName(() => s.getReader().read())];`,
            '전역 이름': `
                const names = ['ReadableStream', 'ReadableStreamDefaultReader', 'ReadableStreamBYOBReader', 'ReadableStreamDefaultController', 'ReadableByteStreamController', 'ReadableStreamBYOBRequest', 'WritableStream', 'WritableStreamDefaultWriter', 'WritableStreamDefaultController', 'TransformStream', 'TransformStreamDefaultController', 'ByteLengthQueuingStrategy', 'CountQueuingStrategy'];
                return names.map((n) => [n, typeof globalThis[n], Object.prototype.toString.call(globalThis[n].prototype)]);`,
        })
    }, 60000)
})

describe('sandboxGlobals: 끝내기', () => {
    it('타이머와 setInterval 이 걸린 채로 terminate 해도 자식이 3초 안에 없어진다', async () => {
        const h = start(
            `setInterval(() => {}, 10); setTimeout(() => {}, 100000); await risuai.report(1);`,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        const pid = h.sandbox.pid!
        h.sandbox.terminate()
        expect(await waitGone(pid, 3000)).toBe(true)
        expect(h.exits).toEqual([])
    }, 30000)

    it('terminate 뒤에도 자식이 없어진다(타이머 없음)', async () => {
        const h = start(`await risuai.report(1);`, (m, s) => {
            if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
        })
        await h.until(() => reports(h).length === 1)
        const pid = h.sandbox.pid!
        h.sandbox.terminate()
        expect(await waitGone(pid, 3000)).toBe(true)
    }, 30000)
})
