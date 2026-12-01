import { afterEach, describe, expect, it } from 'vitest'
import { closeAll, runPlugin } from './nodePluginSandbox.testkit'

// 원본 iframe 에는 있고 지난 작업에서 없던 전역(Blob, File, FormData, Request, Response.blob·formData, TextEncoderStream, TextDecoderStream, CompressionStream, DecompressionStream,
// MessageChannel, MessagePort, MessageEvent, BroadcastChannel, URLPattern, navigator)을 진짜 자식 프로세스에서 확인한다.
// 기대값은 같은 글을 이 시험 프로세스(Node 24 의 같은 이름 전역. 웹 표준 구현)에서 돌린 값이다. 값이 같아야 하는 줄은 JSON 으로 견주고, 오류는 이름만 견준다.
// Node 와 Chromium 이 다르다고 알려진 자리는 표준을 따르고, 해당 줄에 주석으로 적었다.
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절

afterEach(() => {
    closeAll()
})

const HELPERS = `
    const errName = async (f) => { try { await f(); return 'no-error'; } catch (e) { return (e && e.name) || String(e); } };
    const collect = async (stream) => { const r = stream.getReader(); const out = []; for (;;) { const x = await r.read(); if (x.done) break; out.push(x.value); } return out; };
    const concat = (list) => { let n = 0; for (const u of list) n += u.length; const out = new Uint8Array(n); let o = 0; for (const u of list) { out.set(u, o); o += u.length; } return out; };
    const arr = (u) => Array.from(u);
    const b64 = (u) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
    const enc = (s) => new TextEncoder().encode(s);
    const dec = (u) => new TextDecoder().decode(u);
    const describeEntry = async (v) => (typeof v === 'string' ? ['str', v] : [Object.prototype.toString.call(v), v.name, v.size, v.type, await v.text()]);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // 한 줄이 끝나지 않으면 그 줄만 CaseTimeout 으로 끝낸다(어느 줄이 멈췄는지 알 수 있게)
    const withTimeout = (p) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('case timeout'), { name: 'CaseTimeout' })), 8000); })]).finally(() => clearTimeout(t)); };
    // multipart 본문의 boundary 가 달라도 견줄 수 있게 바꾼다
    const unboundary = (text, type) => { const m = /boundary=(\\S+)/.exec(type); return m ? text.split(m[1]).join('BOUNDARY') : text; };
`

function program(cases: Record<string, string>, tail: string): string {
    const body = Object.entries(cases)
        .map(([label, src]) => `try { out[${JSON.stringify(label)}] = await withTimeout((async () => {\n${src}\n})()); } catch (e) { out[${JSON.stringify(label)}] = 'THROWN ' + ((e && e.name) || e) + ' ' + ((e && e.message) || ''); }`)
        .join('\n')
    return `${HELPERS}\nconst out = {};\n${body}\n${tail}`
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => () => Promise<unknown>

// 같은 글을 격리와 이 시험 프로세스에서 돌려 견준다. 오류의 글(THROWN 이름 글)은 이름까지만 견준다(글은 Node 와 Chrome 이 다르다).
// 어긋난 줄을 한꺼번에 보이려고 줄마다 견주지 않고 모아서 견준다.
async function compareCases(cases: Record<string, string>, ms = 60000): Promise<void> {
    const { args } = await runPlugin(program(cases, 'await risuai.report(out);'), ms)
    const expected = JSON.parse(JSON.stringify(await new AsyncFunction(program(cases, 'return out;'))())) as Record<string, unknown>
    // 본체로 오는 값은 구조 복제라 undefined 가 남는다. 견주기 전에 둘 다 JSON 모양으로 맞춘다.
    const actual = JSON.parse(JSON.stringify(args[0])) as Record<string, unknown>
    expect(Object.keys(actual)).toEqual(Object.keys(expected))
    const nameOnly = (v: unknown): unknown => (typeof v === 'string' && v.startsWith('THROWN ') ? v.split(' ').slice(0, 2).join(' ') : v)
    const diffs: { label: string; got: unknown; want: unknown }[] = []
    for (const label of Object.keys(expected)) {
        const got = nameOnly(actual[label]), want = nameOnly(expected[label])
        if (JSON.stringify(got) !== JSON.stringify(want)) diffs.push({ label, got, want })
    }
    expect(diffs).toEqual([])
}

describe('browserGlobals: Blob, File', () => {
    it('Blob: 만들기, 유형, 읽기, slice, 줄바꿈, 스트림, 오류', async () => {
        await compareCases({
            parts: `
                const b = new Blob(['a', 'é', new Uint8Array([1, 2]), new Uint16Array([0x4142]).buffer, new Blob(['x']), 5, null, {}, [1, 2], new DataView(new ArrayBuffer(2))], { type: 'Text/HTML' });
                return [b.size, b.type, await b.text(), arr(new Uint8Array(await b.arrayBuffer())), Object.prototype.toString.call(b), b instanceof Blob, arr(await b.bytes())];`,
            partsSharedBuffer: `
                const buf = new ArrayBuffer(8); const view = new Uint8Array(buf, 2, 3); view.set([7, 8, 9]);
                const b = new Blob([view]);
                view[0] = 0;
                return [b.size, arr(await b.bytes())];`,
            types: `
                return ['', 'A/B', 'é', 'a\\u0001', 'TEXT/PLAIN;CHARSET=UTF-8', 'x'.repeat(5), 'a\\u007f'].map((t) => new Blob([], { type: t }).type);`,
            noArgs: `const b = new Blob(); return [b.size, b.type, await b.text()];`,
            slice: `
                const b = new Blob(['0123456789']);
                const t = async (...a) => { const s = b.slice(...a); return [s.size, await s.text(), s.type, s instanceof Blob]; };
                return [await t(), await t(2), await t(-3), await t(2, 5), await t(5, 2), await t(0, 100), await t(-100, 3), await t(2, -2), await t(2, 5, 'A/B'), await t(1e20), await t(NaN, 4), await t('3', '6'), await t(undefined, undefined, 'x/y'), await t(2, 5, 'é')];`,
            sliceOfSlice: `const s = new Blob(['abcdef']).slice(1, 5).slice(1, 3); return [await s.text()];`,
            emptyAndUnicode: `
                const b = new Blob(['😀', '\\ud800', 'z']);
                const e = new Blob([]);
                return [b.size, arr(await b.bytes()), e.size, await e.text(), (await e.arrayBuffer()).byteLength];`,
            endingsTransparent: `return [await new Blob(['a\\nb\\r\\nc\\rd'], { endings: 'transparent' }).text(), await new Blob(['a\\nb'], {}).text()];`,
            // Node 의 'native' 는 서버의 줄바꿈(os.EOL)으로 바꾼다. 격리는 플랫폼의 줄바꿈(client.info 의 eol)을 쓴다. ClientInfo 가 없으면 서버의 것이라 같다.
            endingsNative: `return [JSON.stringify(await new Blob(['a\\nb\\r\\nc', new Uint8Array([10])], { endings: 'native' }).text())];`,
            stream: `
                const b = new Blob(['x'.repeat(200000), 'y']);
                const chunks = await collect(b.stream());
                const s = concat(chunks);
                return [s.length, arr(s.subarray(199998)), chunks.length > 0, chunks.every((c) => c instanceof Uint8Array)];`,
            emptyStream: `return [(await collect(new Blob([]).stream())).length];`,
            errors: `
                return [
                    await errName(() => new Blob('abc')), await errName(() => new Blob(5)), await errName(() => new Blob([], { endings: 'x' })), await errName(() => new Blob([], 5)),
                    await errName(() => new Blob([Symbol('s')])), await errName(() => Blob.prototype.text.call({})), await errName(() => new Blob(undefined, undefined)),
                    await errName(() => new Blob(new Set(['a']))), await errName(() => new Blob(null)),
                ];`,
            tags: `
                const b = new Blob([]);
                return [Object.prototype.toString.call(b), String(Blob.prototype[Symbol.toStringTag]), typeof Blob.prototype.stream, Object.getOwnPropertyNames(Blob.prototype).filter((n) => n !== 'textStream').sort()];`,
        })
    }, 90000)

    it('File: 이름, lastModified, 유형, 상속, 오류', async () => {
        await compareCases({
            basic: `
                const f = new File(['hello', new Blob(['!'])], 'a.txt', { type: 'Text/Plain', lastModified: 123456 });
                return [f.name, f.lastModified, f.type, f.size, await f.text(), f instanceof Blob, f instanceof File, Object.prototype.toString.call(f)];`,
            defaults: `
                const f = new File([], 'e');
                const now = Date.now();
                return [f.name, f.type, f.size, typeof f.lastModified, Math.abs(f.lastModified - now) < 5000];`,
            lastModified: `return [new File([], 'a', { lastModified: 1 }).lastModified, new File([], 'a', { lastModified: -5 }).lastModified, new File([], 'a', { lastModified: '77' }).lastModified, new File([], 'a', { lastModified: NaN }).lastModified, new File([], 'a', { lastModified: undefined }).lastModified > 1e12];`,
            names: `return [new File([], 'a/b').name, new File([], 5).name, new File([], 'é😀').name, new File([], '').name, new File([], undefined).name];`,
            slice: `const f = new File(['abcdef'], 'a.txt', { type: 'x/y' }); const s = f.slice(1, 3, 'z/z'); return [s instanceof File, s instanceof Blob, s.type, await s.text(), s.name];`,
            errors: `
                return [await errName(() => new File([])), await errName(() => new File()), await errName(() => new File('abc', 'n')), await errName(() => new File([], 'n', { endings: 'x' })),
                    await errName(() => File.prototype.text.call({})), await errName(() => Object.getOwnPropertyDescriptor(File.prototype, 'name').get.call({}))];`,
            endings: `return [JSON.stringify(await new File(['a\\nb'], 'n', { endings: 'native' }).text())];`,
        })
    }, 90000)
})

describe('browserGlobals: FormData', () => {
    it('append, set, get, getAll, has, delete, 반복, Blob 은 File 이 된다, 오류', async () => {
        await compareCases({
            basic: `
                const fd = new FormData();
                fd.append('a', '1'); fd.append('b', 2); fd.append('a', '3'); fd.append('c', null); fd.append('d', undefined); fd.append('e', { toString() { return 'obj'; } });
                const before = [fd.get('a'), fd.getAll('a'), fd.has('a'), fd.has('zz'), fd.get('zz'), fd.getAll('zz'), fd.get('b'), fd.get('c'), fd.get('d'), fd.get('e')];
                fd.set('a', 'S'); fd.set('new', 'N');
                const afterSet = [...fd].map((e) => e.join('='));
                fd.delete('b'); fd.delete('nothing');
                return [before, afterSet, [...fd.keys()], [...fd.values()], [...fd.entries()].length, fd[Symbol.iterator] === fd.entries, Object.prototype.toString.call(fd)];`,
            blobs: `
                const fd = new FormData();
                const blob = new Blob(['bb'], { type: 'x/y' });
                const file = new File(['ff'], 'f.txt', { type: 'text/plain', lastModified: 9 });
                fd.append('blob', blob); fd.append('blobNamed', blob, 'named.bin'); fd.append('file', file); fd.append('fileRenamed', file, 'ren.txt'); fd.set('setBlob', blob, 'sb.bin');
                const out = {};
                for (const [k, v] of fd) out[k] = await describeEntry(v);
                out.same = fd.get('file') === file;
                out.lastModified = [fd.get('file').lastModified, fd.get('fileRenamed').lastModified];
                return out;`,
            forEach: `
                const fd = new FormData(); fd.append('a', '1'); fd.append('b', '2');
                const seen = []; const self = {};
                fd.forEach(function (v, k, f) { seen.push([k, v, f === fd, this === self]); }, self);
                return [seen, await errName(() => fd.forEach())];`,
            order: `
                const fd = new FormData(); fd.append('x', '1'); fd.append('y', '2'); fd.append('x', '3'); fd.set('x', '9'); fd.append('z', '4'); fd.set('y', '8');
                return [...fd].map((e) => e.join('='));`,
            errors: `
                const fd = new FormData();
                return [await errName(() => fd.append('a')), await errName(() => fd.append()), await errName(() => fd.append('a', 'b', 'c')), await errName(() => fd.get()), await errName(() => fd.has()),
                    await errName(() => fd.delete()), await errName(() => fd.set('a')), await errName(() => new FormData({})), await errName(() => new FormData(1)), await errName(() => FormData.prototype.get.call({}, 'a')),
                    await errName(() => fd.getAll())];`,
        })
    }, 90000)
})

describe('browserGlobals: Request, Response 본문', () => {
    it('Request: 만들기, 기본값, 정규화, 본문 읽기, clone, 오류', async () => {
        await compareCases({
            defaults: `
                const r = new Request('https://a.example/p?q=1#h');
                return [r.method, r.url, r.mode, r.credentials, r.cache, r.redirect, r.referrer, r.referrerPolicy, r.integrity, r.keepalive, r.destination, r.duplex, r.bodyUsed, r.body, r.signal.aborted, r.headers instanceof Headers, Object.prototype.toString.call(r)];`,
            urls: `return ['HTTPS://A.Example:443/a b?x=1 2#frag', 'http://[::1]:8080', 'https://a.example', 'https://a.example/%7e', 'https://é.example/ü', 'data:text/plain,hi', 'file:///a/b', 'blob:https://a.example/id'].map((u) => new Request(u).url);`,
            methods: `return ['get', 'post', 'Put', 'delete', 'HEAD', 'options', 'patch', 'PATCH', 'custom-X', 'Foo'].map((m) => new Request('https://a.example', { method: m }).method);`,
            init: `
                const r = new Request('https://a.example/x', { method: 'POST', headers: { 'X-A': '1', 'content-type': 'text/x' }, body: 'hello', mode: 'same-origin', credentials: 'include', cache: 'no-store', redirect: 'manual', referrer: '', referrerPolicy: 'origin', integrity: 'sha256-x', keepalive: true });
                return [r.method, [...r.headers], r.mode, r.credentials, r.cache, r.redirect, r.referrer, r.referrerPolicy, r.integrity, r.keepalive, await r.text(), r.bodyUsed];`,
            referrer: `return ['about:client', 'https://ref.example/a', ''].map((x) => new Request('https://a.example', { referrer: x }).referrer);`,
            bodies: `
                const mk = (body) => new Request('https://a.example', { method: 'POST', body });
                const info = async (r) => [r.headers.get('content-type'), await r.text()];
                return [await info(mk('s')), await info(mk(new URLSearchParams({ a: '1 2', b: 'é' }))), await info(mk(new Blob(['bl'], { type: 'x/y' }))), await info(mk(new Blob(['bl']))), await info(mk(new Uint8Array([104, 105]))),
                    await info(mk(new Uint8Array([104, 105]).buffer)), await info(mk(5)), await info(mk({})), await info(mk([1, 2]))];`,
            formDataBody: `
                const fd = new FormData(); fd.append('a', 'x\\ny'); fd.append('f', new File(['file body'], 'f"n.txt', { type: 'text/plain' })); fd.append('b', new Blob(['bb'])); fd.append('n"a\\nme', 'v');
                const r = new Request('https://a.example', { method: 'POST', body: fd });
                const type = r.headers.get('content-type');
                const text = await r.text();
                return [type.startsWith('multipart/form-data; boundary='), unboundary(text, type)];`,
            readMethods: `
                const mk = () => new Request('https://a.example', { method: 'POST', body: '{"a":[1,2]}' });
                const r1 = mk(); const j = await r1.json();
                const r2 = mk(); const ab = await r2.arrayBuffer();
                const r3 = mk(); const by = await r3.bytes();
                const r4 = mk(); const bl = await r4.blob();
                return [j, ab.byteLength, arr(by), bl.size, bl.type, r1.bodyUsed, await errName(() => r1.text()), await errName(() => r1.json()), await errName(() => r2.arrayBuffer()), await errName(() => r3.blob())];`,
            blobTypeFromHeader: `
                const r = new Request('https://a.example', { method: 'POST', body: 'x', headers: { 'content-type': 'Text/Special; Charset=X' } });
                const b = await r.blob(); return [b.type, b.size];`,
            streamBody: `
                const stream = new ReadableStream({ start(c) { c.enqueue(enc('ab')); c.enqueue(enc('cd')); c.close(); } });
                const noDuplex = await errName(() => new Request('https://a.example', { method: 'POST', body: stream }));
                const stream2 = new ReadableStream({ start(c) { c.enqueue(enc('ab')); c.enqueue(enc('cd')); c.close(); } });
                const r = new Request('https://a.example', { method: 'POST', body: stream2, duplex: 'half' });
                return [noDuplex, r.body === stream2, await r.text()];`,
            clone: `
                const r = new Request('https://a.example/c', { method: 'POST', body: 'cloned', headers: { 'X-H': 'v' }, cache: 'reload' });
                const c = r.clone();
                const a = await r.text();
                const b = await c.text();
                return [a, b, c.method, c.url, [...c.headers], c.cache, c !== r, r.bodyUsed, c.bodyUsed, await errName(() => r.clone()), c.signal !== r.signal];`,
            fromRequest: `
                const base = new Request('https://a.example/base', { method: 'POST', body: 'payload', headers: { 'X-A': '1' }, mode: 'same-origin' });
                const copy = new Request(base);
                const over = new Request(base, { method: 'PUT', headers: { 'X-B': '2' } });
                const result = [copy.url, copy.method, [...copy.headers], copy.mode, base.bodyUsed, await copy.text(), over.method, [...over.headers]];
                const second = await errName(() => new Request(base));
                return [result, second];`,
            fromRequestGetBody: `
                const base = new Request('https://a.example/base', { method: 'POST', body: 'payload' });
                return [await errName(() => new Request(base, { method: 'GET' })), await errName(() => new Request(new Request('https://a.example/b'), { method: 'DELETE' }))];`,
            urlObject: `return [new Request(new URL('https://a.example/u?x=1')).url, new Request({ toString() { return 'https://a.example/o'; } }).url];`,
            signal: `
                const ac = new AbortController();
                const r = new Request('https://a.example', { signal: ac.signal });
                const before = r.signal.aborted;
                ac.abort('why');
                const aborted = new Request('https://a.example', { signal: ac.signal });
                const viaRequest = new Request(r);
                const nullSignal = new Request('https://a.example', { signal: null });
                return [before, r.signal.aborted, r.signal.reason, r.signal !== ac.signal, aborted.signal.aborted, aborted.signal.reason, viaRequest.signal.aborted, nullSignal.signal.aborted, await errName(() => new Request('https://a.example', { signal: {} }))];`,
            errors: `
                return [
                    await errName(() => new Request()), await errName(() => new Request('not a url')), await errName(() => new Request('/relative')), await errName(() => new Request('https://u:p@a.example/')),
                    await errName(() => new Request('https://a.example', { method: 'GET', body: 'x' })), await errName(() => new Request('https://a.example', { method: 'HEAD', body: 'x' })),
                    await errName(() => new Request('https://a.example', { method: 'CONNECT' })), await errName(() => new Request('https://a.example', { method: 'trace' })), await errName(() => new Request('https://a.example', { method: 'TRACK' })),
                    await errName(() => new Request('https://a.example', { method: 'bad method' })), await errName(() => new Request('https://a.example', { method: '' })),
                    await errName(() => new Request('https://a.example', { mode: 'navigate' })), await errName(() => new Request('https://a.example', { mode: 'bogus' })), await errName(() => new Request('https://a.example', { credentials: 'x' })),
                    await errName(() => new Request('https://a.example', { cache: 'x' })), await errName(() => new Request('https://a.example', { redirect: 'x' })), await errName(() => new Request('https://a.example', { referrerPolicy: 'x' })),
                    await errName(() => new Request('https://a.example', 5)), await errName(() => Request.prototype.text.call({})),
                ];`,
            // Chrome 과 Node 가 다른 자리가 아니라 표준대로 가는지 본다: 이미 읽은 본문의 Request 로 새 Request 를 만들면 TypeError
            usedBody: `
                const r = new Request('https://a.example', { method: 'POST', body: 'x' });
                await r.text();
                return [await errName(() => new Request(r)), await errName(() => r.clone()), await errName(() => r.text())];`,
        })
    }, 120000)

    it('Response: blob, formData, 새 본문 종류', async () => {
        await compareCases({
            blob: `
                const r = new Response('hello', { headers: { 'content-type': 'Text/X; A=B' } });
                const b = await r.blob(); return [b.size, b.type, await b.text(), r.bodyUsed, await errName(() => r.blob())];`,
            blobNoType: `const b = await new Response(new Uint8Array([1, 2, 3])).blob(); return [b.size, b.type];`,
            blobBody: `
                const r = new Response(new Blob(['bb'], { type: 'x/y' }));
                return [r.headers.get('content-type'), await r.text()];`,
            blobBodyNoType: `const r = new Response(new Blob(['bb'])); return [r.headers.get('content-type'), await r.text()];`,
            formDataBody: `
                const fd = new FormData(); fd.append('k', 'v'); fd.append('f', new File(['fb'], 'a.bin', { type: 'application/x-y' }));
                const r = new Response(fd);
                const type = r.headers.get('content-type');
                return [type.startsWith('multipart/form-data; boundary='), unboundary(await r.text(), type)];`,
            formDataRoundTrip: `
                const fd = new FormData();
                fd.append('text', 'line1\\r\\nline2'); fd.append('uni', 'é😀'); fd.append('empty', ''); fd.append('file', new File(['bin\\u0000ary'], 'x y.txt', { type: 'text/plain' })); fd.append('blob', new Blob(['zz']));
                fd.append('a', '1'); fd.append('a', '2'); fd.append('q"uote', 'v');
                const back = await new Response(fd).formData();
                const out = [];
                for (const [k, v] of back) out.push([k, await describeEntry(v)]);
                return out;`,
            urlencoded: `
                const r = new Response('a=1&b=%C3%A9&a=2&c=x+y&d', { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
                const fd = await r.formData();
                return [[...fd], await errName(() => r.formData())];`,
            urlSearchParamsBody: `
                const r = new Response(new URLSearchParams({ q: 'a b', z: '1' }));
                const fd = await r.clone().formData();
                return [r.headers.get('content-type'), [...fd], await r.text()];`,
            multipartManual: `
                const body = ['--XX', 'Content-Disposition: form-data; name="a"', '', 'v1', '--XX', 'Content-Disposition: form-data; name="f"; filename="n.txt"', 'Content-Type: text/plain', '', 'file body', '--XX--', ''].join('\\r\\n');
                const fd = await new Response(body, { headers: { 'content-type': 'multipart/form-data; boundary=XX' } }).formData();
                const out = [];
                for (const [k, v] of fd) out.push([k, await describeEntry(v)]);
                return out;`,
            formDataErrors: `
                return [await errName(() => new Response('x').formData()), await errName(() => new Response('x', { headers: { 'content-type': 'text/plain' } }).formData()),
                    await errName(() => new Response('x', { headers: { 'content-type': 'multipart/form-data' } }).formData()), await errName(() => new Response('not multipart', { headers: { 'content-type': 'multipart/form-data; boundary=Q' } }).formData()),
                    await errName(() => Response.prototype.formData.call({}))];`,
            readMethodsStillWork: `
                const a = await new Response('abc').text(); const b = await new Response('{"x":1}').json(); const c = (await new Response(new Uint8Array([1, 2])).arrayBuffer()).byteLength;
                return [a, b, c, arr(await new Response('hi').bytes())];`,
        })
    }, 120000)
})

describe('browserGlobals: 변환 스트림', () => {
    it('TextEncoderStream, TextDecoderStream', async () => {
        await compareCases({
            encode: `
                const t = new TextEncoderStream();
                const w = t.writable.getWriter();
                const done = (async () => { for (const p of ['héllo ', '😀', ' ', '\\ud83d', '\\ude00', 'a\\ud83d', 'b', '\\ud83d']) await w.write(p); await w.close(); })();
                const chunks = await collect(t.readable); await done;
                return [t.encoding, arr(concat(chunks)), chunks.every((c) => c instanceof Uint8Array)];`,
            encodeNonString: `
                const t = new TextEncoderStream(); const w = t.writable.getWriter();
                const done = (async () => { await w.write(5); await w.write({ toString() { return 'o'; } }); await w.write(undefined); await w.close(); })();
                return [arr(concat(await collect(t.readable))), await done];`,
            decode: `
                const t = new TextDecoderStream();
                const w = t.writable.getWriter();
                const bytes = enc('héllo 😀 끝');
                const done = (async () => { for (let i = 0; i < bytes.length; i += 3) await w.write(bytes.slice(i, i + 3)); await w.close(); })();
                const chunks = await collect(t.readable); await done;
                return [t.encoding, t.fatal, t.ignoreBOM, chunks.join(''), chunks.every((c) => typeof c === 'string')];`,
            decodeBom: `
                const run = async (opts, bytes) => { const t = new TextDecoderStream('utf-8', opts); const w = t.writable.getWriter(); const d = (async () => { await w.write(new Uint8Array(bytes)); await w.close(); })(); const s = (await collect(t.readable)).join(''); await d; return s.length + ':' + s.charCodeAt(0); };
                return [await run({}, [0xEF, 0xBB, 0xBF, 0x41]), await run({ ignoreBOM: true }, [0xEF, 0xBB, 0xBF, 0x41])];`,
            decodeLabels: `
                const out = [];
                for (const label of ['utf-8', 'UTF-8', 'utf8', 'utf-16le', 'latin1', 'euc-kr', 'shift_jis']) { const t = new TextDecoderStream(label); out.push(t.encoding); }
                return [out, await errName(() => new TextDecoderStream('no-such'))];`,
            decodeFatal: `
                const t = new TextDecoderStream('utf-8', { fatal: true });
                const w = t.writable.getWriter();
                const written = w.write(new Uint8Array([0xFF])).then(() => 'ok', (e) => e.name);
                const read = collect(t.readable).then(() => 'read-ok', (e) => e.name);
                return [t.fatal, await written, await read];`,
            decodeBadChunk: `
                const t = new TextDecoderStream(); const w = t.writable.getWriter();
                const wr = w.write('string').then(() => 'ok', (e) => e.name);
                const rd = collect(t.readable).then(() => 'read-ok', (e) => e.name);
                return [await wr, await rd];`,
            decodeTruncated: `
                const t = new TextDecoderStream(); const w = t.writable.getWriter();
                const d = (async () => { await w.write(new Uint8Array([0xF0, 0x9F])); await w.close(); })();
                const s = (await collect(t.readable)).join(''); await d;
                return [s.length, s.charCodeAt(0)];`,
            decodeBuffers: `
                const t = new TextDecoderStream(); const w = t.writable.getWriter();
                const d = (async () => { await w.write(enc('ab').buffer); await w.write(new DataView(enc('cd').buffer)); await w.write(new Uint16Array([0x6665])); await w.close(); })();
                const s = (await collect(t.readable)).join(''); await d; return s;`,
            pipeline: `
                const src = new ReadableStream({ start(c) { c.enqueue('aé'); c.enqueue('😀'); c.close(); } });
                const bytes = await new Response(src.pipeThrough(new TextEncoderStream())).arrayBuffer();
                const text = await new Response(new Blob([bytes]).stream().pipeThrough(new TextDecoderStream())).text();
                return [bytes.byteLength, text];`,
            tags: `return [Object.prototype.toString.call(new TextEncoderStream()), Object.prototype.toString.call(new TextDecoderStream()), typeof TextEncoderStream.prototype.readable === 'undefined', new TextEncoderStream().readable instanceof ReadableStream, new TextEncoderStream().writable instanceof WritableStream, await errName(() => TextEncoderStream.prototype.readable)];`,
        })
    }, 90000)

    it('CompressionStream, DecompressionStream: 압축한 바이트와 풀기와 오류', async () => {
        await compareCases({
            compress: `
                const text = 'The quick brown fox jumps over the lazy dog. '.repeat(2000) + '한글😀'.repeat(300);
                const input = enc(text);
                const out = {};
                for (const format of ['gzip', 'deflate', 'deflate-raw']) {
                    const cs = new CompressionStream(format);
                    const w = cs.writable.getWriter();
                    const done = (async () => { for (let i = 0; i < input.length; i += 7000) await w.write(input.subarray(i, i + 7000)); await w.close(); })();
                    const compressed = concat(await collect(cs.readable)); await done;
                    const ds = new DecompressionStream(format);
                    const dw = ds.writable.getWriter();
                    const ddone = (async () => { for (let i = 0; i < compressed.length; i += 100) await dw.write(compressed.subarray(i, i + 100)); await dw.close(); })();
                    const back = dec(concat(await collect(ds.readable))); await ddone;
                    out[format] = [compressed.length, b64(compressed), back === text];
                }
                return out;`,
            small: `
                const out = [];
                for (const format of ['gzip', 'deflate', 'deflate-raw']) {
                    const cs = new CompressionStream(format); const w = cs.writable.getWriter();
                    const d = (async () => { await w.write(enc('hi')); await w.close(); })();
                    out.push([format, b64(concat(await collect(cs.readable)))]); await d;
                }
                return out;`,
            empty: `
                const out = [];
                for (const format of ['gzip', 'deflate', 'deflate-raw']) {
                    const cs = new CompressionStream(format); const w = cs.writable.getWriter();
                    const d = (async () => { await w.close(); })();
                    const bytes = concat(await collect(cs.readable)); await d;
                    const ds = new DecompressionStream(format); const dw = ds.writable.getWriter();
                    const dd = (async () => { await dw.write(bytes); await dw.close(); })();
                    out.push([format, b64(bytes), (await collect(ds.readable)).length]); await dd;
                }
                return out;`,
            pipeThrough: `
                const gz = await new Response(new Blob(['abc'.repeat(1000)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
                const back = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
                return [gz.byteLength, back.length, back.slice(0, 6)];`,
            brotli: `
                const cs = new CompressionStream('brotli'); const w = cs.writable.getWriter();
                const d = (async () => { await w.write(enc('brotli text '.repeat(50))); await w.close(); })();
                const compressed = concat(await collect(cs.readable)); await d;
                const ds = new DecompressionStream('brotli'); const dw = ds.writable.getWriter();
                const dd = (async () => { await dw.write(compressed); await dw.close(); })();
                return [b64(compressed), dec(concat(await collect(ds.readable))).length]; `,
            badData: `
                const run = async (format, bytes) => { const ds = new DecompressionStream(format); const w = ds.writable.getWriter();
                    const wr = (async () => { try { await w.write(bytes); await w.close(); return 'ok'; } catch (e) { return 'write:' + e.name; } })();
                    const rd = collect(ds.readable).then(() => 'read-ok', (e) => 'read:' + e.name);
                    return [await wr, await rd]; };
                return [await run('gzip', enc('this is not gzip data')), await run('deflate', enc('this is not deflate data')), await run('gzip', new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3]))];`,
            truncated: `
                const full = concat(await collect(new Blob(['a'.repeat(5000)]).stream().pipeThrough(new CompressionStream('gzip'))));
                const ds = new DecompressionStream('gzip'); const w = ds.writable.getWriter();
                const wr = (async () => { try { await w.write(full.subarray(0, full.length - 8)); await w.close(); return 'ok'; } catch (e) { return 'write:' + e.name; } })();
                const rd = collect(ds.readable).then(() => 'read-ok', (e) => 'read:' + e.name);
                return [await wr, await rd];`,
            formats: `
                return [await errName(() => new CompressionStream('zip')), await errName(() => new CompressionStream()), await errName(() => new DecompressionStream('lz4')), await errName(() => new CompressionStream('')),
                    new CompressionStream('gzip').readable instanceof ReadableStream, new CompressionStream('gzip').writable instanceof WritableStream, Object.prototype.toString.call(new DecompressionStream('gzip')),
                    await errName(() => CompressionStream.prototype.readable)];`,
            chunkTypes: `
                const cs = new CompressionStream('deflate'); const w = cs.writable.getWriter();
                const d = (async () => { await w.write(enc('ab').buffer); await w.write(new DataView(enc('cd').buffer)); await w.write(new Uint16Array([0x6665])); await w.close(); })();
                const compressed = concat(await collect(cs.readable)); await d;
                const ds = new DecompressionStream('deflate'); const dw = ds.writable.getWriter();
                const dd = (async () => { await dw.write(compressed); await dw.close(); })();
                return dec(concat(await collect(ds.readable))); `,
        })
    }, 120000)
})

describe('browserGlobals: MessageChannel, MessagePort, MessageEvent, BroadcastChannel', () => {
    it('MessageChannel 과 MessagePort: 보내기, 시작, 복제, transfer, 닫기, 이벤트 모양, 오류', async () => {
        await compareCases({
            basic: `
                const { port1, port2 } = new MessageChannel();
                const got = [];
                port1.onmessage = (e) => got.push([e.data, e.origin, e.lastEventId, e.source, e.ports.length, e instanceof MessageEvent, e.type, e.target === port1, e.isTrusted, Object.prototype.toString.call(e)]);
                port2.postMessage({ a: [1, 'x', null], n: 1.5 }); port2.postMessage('second'); port2.postMessage(undefined); port2.postMessage(null);
                await sleep(50);
                port1.close(); port2.close();
                return got;`,
            order: `
                const { port1, port2 } = new MessageChannel();
                const got = [];
                port1.onmessage = (e) => got.push(e.data);
                for (let i = 0; i < 20; i++) port2.postMessage(i);
                await sleep(80);
                port1.close(); port2.close();
                return got;`,
            bothDirections: `
                const { port1, port2 } = new MessageChannel();
                const a = [], b = [];
                port1.onmessage = (e) => { a.push(e.data); port1.postMessage('echo:' + e.data); };
                port2.onmessage = (e) => b.push(e.data);
                port2.postMessage('x');
                await sleep(60);
                port1.close(); port2.close();
                return [a, b];`,
            notStartedWithListener: `
                const { port1, port2 } = new MessageChannel();
                const got = [];
                port1.addEventListener('message', (e) => got.push(e.data));
                port1.start();
                port2.postMessage('queued');
                await sleep(40);
                port1.close(); port2.close();
                return got;`,
            queuedUntilOnmessage: `
                const { port1, port2 } = new MessageChannel();
                port2.postMessage('early');
                await sleep(30);
                const got = [];
                port1.onmessage = (e) => got.push(e.data);
                await sleep(40);
                port1.close(); port2.close();
                return got;`,
            clone: `
                const { port1, port2 } = new MessageChannel();
                const sent = { map: new Map([[1, { a: 1 }]]), set: new Set([1, 2]), date: new Date(5), re: /x/gi, big: 12345678901234567890n, u8: new Uint8Array([1, 2, 3]), f64: new Float64Array([1.5]), err: new RangeError('r'), nested: { list: [[1], [2]] }, nan: NaN, neg0: -0 };
                sent.self = sent;
                let got;
                port1.onmessage = (e) => { got = e.data; };
                port2.postMessage(sent);
                await sleep(60);
                port1.close(); port2.close();
                return [got.map instanceof Map, [...got.map], [...got.set], got.date.getTime(), String(got.re), String(got.big), arr(got.u8), arr(got.f64), got.err.name, got.err.message, got.nested, Number.isNaN(got.nan), Object.is(got.neg0, -0), got.self === got, got !== sent];`,
            transferBuffer: `
                const { port1, port2 } = new MessageChannel();
                const buf = new ArrayBuffer(8); new Uint8Array(buf).set([1, 2, 3]);
                let got;
                port1.onmessage = (e) => { got = e.data; };
                port2.postMessage({ buf }, [buf]);
                const detached = [buf.byteLength, buf.detached];
                await sleep(60);
                port1.close(); port2.close();
                return [detached, got.buf.byteLength, arr(new Uint8Array(got.buf).subarray(0, 4))];`,
            transferOption: `
                const { port1, port2 } = new MessageChannel();
                const buf = new ArrayBuffer(4);
                let got;
                port1.onmessage = (e) => { got = e.data; };
                port2.postMessage(buf, { transfer: [buf] });
                await sleep(60);
                port1.close(); port2.close();
                return [buf.byteLength, got.byteLength];`,
            noTransferCopy: `
                const { port1, port2 } = new MessageChannel();
                const buf = new ArrayBuffer(4);
                let got;
                port1.onmessage = (e) => { got = e.data; };
                port2.postMessage(buf);
                await sleep(60);
                port1.close(); port2.close();
                return [buf.byteLength, got.byteLength, got !== buf];`,
            errors: `
                const { port1, port2 } = new MessageChannel();
                const r = [await errName(() => port1.postMessage()), await errName(() => port1.postMessage(() => 1)), await errName(() => port1.postMessage(Symbol('s'))), await errName(() => port1.postMessage('x', [port1])),
                    await errName(() => port1.postMessage('x', [{}])), await errName(() => port1.postMessage('x', 5)), await errName(() => new MessagePort()), await errName(() => MessagePort.prototype.postMessage.call({}, 1)),
                    await errName(() => { const b = new ArrayBuffer(1); port1.postMessage(b, [b, b]); })];
                port1.close(); port2.close();
                return r;`,
            closeStopsPosting: `
                const { port1, port2 } = new MessageChannel();
                const got = [];
                port1.onmessage = (e) => got.push(e.data);
                port2.postMessage('before');
                await sleep(40);
                port1.close();
                port2.postMessage('after');
                await sleep(40);
                port2.close();
                return got;`,
            handlers: `
                const { port1, port2 } = new MessageChannel();
                const first = [], second = [];
                port1.onmessage = (e) => first.push(e.data);
                port1.onmessage = (e) => second.push(e.data);
                const handlerType = typeof port1.onmessage;
                port2.postMessage('x');
                await sleep(40);
                port1.onmessage = null;
                const cleared = port1.onmessage;
                port1.close(); port2.close();
                return [first, second, handlerType, cleared];`,
            channelShape: `
                const mc = new MessageChannel();
                const r = [mc.port1 instanceof MessagePort, mc.port2 instanceof MessagePort, mc.port1 !== mc.port2, mc.port1 === mc.port1, mc.port1 instanceof EventTarget];
                mc.port1.close(); mc.port2.close();
                return r;`,
            messageEventInit: `
                const e = new MessageEvent('message', { data: { a: 1 }, origin: 'o', lastEventId: 'id', source: null, ports: [] });
                const d = new MessageEvent('x');
                return [e.data, e.origin, e.lastEventId, e.source, e.ports, Object.isFrozen(e.ports), e.type, e instanceof Event, d.data, d.origin, d.ports.length, await errName(() => new MessageEvent())];`,
            // Node 의 MessagePort 와 달리 이 격리의 포트는 transfer 로 보내도 보낸 쪽이 쓸 수 없게 되지 않는다(contextMessageScript.ts 머리의 '채우지 못한 것'). event.ports 로 받는 것만 견준다.
            transferPort: `
                const outer = new MessageChannel();
                const inner = new MessageChannel();
                let received;
                outer.port1.onmessage = (e) => { received = [e.ports.length, e.data]; };
                outer.port2.postMessage('with-port', [inner.port1]);
                await sleep(60);
                outer.port1.close(); outer.port2.close(); inner.port1.close(); inner.port2.close();
                return received;`,
        })
    }, 120000)

    it('BroadcastChannel: 같은 이름의 다른 채널로 간다, 닫기, 복제, 오류', async () => {
        await compareCases({
            basic: `
                const a = new BroadcastChannel('chan'), b = new BroadcastChannel('chan'), c = new BroadcastChannel('other');
                const gotA = [], gotB = [], gotC = [];
                a.onmessage = (e) => gotA.push(e.data); b.onmessage = (e) => gotB.push([e.data, e.origin === undefined, e.type, e instanceof MessageEvent, e.target === b]); c.onmessage = (e) => gotC.push(e.data);
                a.postMessage({ x: [1, 2] }); a.postMessage('two');
                await sleep(80);
                const r = [gotA, gotB.map((x) => [x[0], x[2], x[3], x[4]]), gotC, a.name, b.name];
                a.close(); b.close(); c.close();
                return r;`,
            listener: `
                const a = new BroadcastChannel('l'), b = new BroadcastChannel('l');
                const got = [];
                b.addEventListener('message', (e) => got.push(e.data));
                a.postMessage('hi');
                await sleep(60);
                a.close(); b.close();
                return got;`,
            noSelf: `
                const a = new BroadcastChannel('self'); const got = [];
                a.onmessage = (e) => got.push(e.data);
                a.postMessage('me');
                await sleep(50);
                a.close();
                return got;`,
            manyReceivers: `
                const sender = new BroadcastChannel('many');
                const receivers = [1, 2, 3].map((i) => { const c = new BroadcastChannel('many'); c.got = []; c.onmessage = (e) => c.got.push(e.data); return c; });
                sender.postMessage({ k: 1 });
                await sleep(80);
                const r = [receivers.map((c) => c.got.length), receivers[0].got[0] !== receivers[1].got[0]];
                for (const c of receivers) c.close();
                sender.close();
                return r;`,
            clone: `
                const a = new BroadcastChannel('cl'), b = new BroadcastChannel('cl'); let got;
                b.onmessage = (e) => { got = e.data; };
                a.postMessage({ m: new Map([[1, 2]]), d: new Date(7), u: new Uint8Array([4, 5]) });
                await sleep(60);
                const r = [[...got.m], got.d.getTime(), arr(got.u)];
                a.close(); b.close();
                return r;`,
            closed: `
                const a = new BroadcastChannel('cd'), b = new BroadcastChannel('cd'); const got = [];
                b.onmessage = (e) => got.push(e.data);
                b.close(); b.close();
                a.postMessage('after-close');
                await sleep(50);
                const err = await errName(() => b.postMessage('x'));
                a.close();
                return [got, err, await errName(() => a.postMessage('x'))];`,
            errors: `
                const a = new BroadcastChannel('e');
                const r = [await errName(() => new BroadcastChannel()), await errName(() => a.postMessage()), await errName(() => a.postMessage(() => 1)), await errName(() => a.postMessage(Symbol('s'))),
                    await errName(() => BroadcastChannel.prototype.postMessage.call({}, 1)), String(new BroadcastChannel(5).name), String(new BroadcastChannel(undefined).name), String(new BroadcastChannel(null).name)];
                a.close();
                return r;`,
            shape: `
                const a = new BroadcastChannel('s');
                const r = [a instanceof EventTarget, typeof a.onmessage, a.onmessage, typeof a.onmessageerror];
                a.close();
                return r;`,
        })
    }, 120000)
})

describe('browserGlobals: URLPattern', () => {
    it('만들기, 성분, test, exec, 오류가 Node 24 의 URLPattern 과 같다', async () => {
        await compareCases({
            components: `
                const p = new URLPattern('https://user:pw@example.com:8080/books/:id?q=:q#frag');
                return [p.protocol, p.username, p.password, p.hostname, p.port, p.pathname, p.search, p.hash, p.hasRegExpGroups];`,
            init: `
                const p = new URLPattern({ protocol: 'https', hostname: '*.example.com', pathname: '/a/:b(\\\\d+)' });
                return [p.protocol, p.hostname, p.pathname, p.port, p.hasRegExpGroups, p.test('https://x.example.com/a/12'), p.test('https://x.example.com/a/zz'), p.test({ protocol: 'https', hostname: 'y.example.com', pathname: '/a/5' })];`,
            baseUrl: `
                const p = new URLPattern('/books/:id', 'https://example.com');
                return [p.protocol, p.hostname, p.pathname, p.test('https://example.com/books/3'), p.test('/books/3', 'https://example.com'), p.test('/books/3', 'https://other.com'), p.exec('/books/9', 'https://example.com').pathname.groups];`,
            exec: `
                const p = new URLPattern({ pathname: '/:a/:b?/*' });
                return [p.exec('https://x.example/one/two/rest/of'), p.exec('https://x.example/one'), p.exec('https://x.example/'), p.exec({ pathname: '/q/w/e' }), p.exec('not a url')];`,
            execGroups: `
                const p = new URLPattern('https://:sub.example.com/:path*');
                const r = p.exec('https://www.example.com/a/b/c');
                return [r.hostname.groups, r.pathname.groups, r.inputs, r.protocol.input];`,
            options: `
                const p = new URLPattern('https://example.com/Books', { ignoreCase: true });
                const q = new URLPattern('https://example.com/Books');
                const r = new URLPattern({ pathname: '/Books' }, { ignoreCase: true });
                return [p.test('https://example.com/books'), q.test('https://example.com/books'), r.test({ pathname: '/BOOKS' })];`,
            defaults: `
                const p = new URLPattern();
                const q = new URLPattern({});
                return [p.pathname, p.hostname, p.protocol, p.hash, q.search, p.test('https://anything.example/x?y#z'), p.test({})];`,
            regexGroups: `
                const p = new URLPattern({ pathname: '/:id(\\\\d+)/(.*)' });
                const r = p.exec({ pathname: '/42/rest' });
                return [p.hasRegExpGroups, r.pathname.groups, new URLPattern('/a/:b', 'https://x.example').hasRegExpGroups];`,
            argShapes: `
                const p = new URLPattern({ pathname: '/x' });
                return [p.test(), p.test(undefined), p.test({}), p.test({ pathname: '/x' }), p.exec({ pathname: '/x', hostname: undefined, extra: 'ignored' }) !== null];`,
            errors: `
                return [await errName(() => new URLPattern('(((')), await errName(() => new URLPattern('/path')), await errName(() => new URLPattern({ pathname: '(' })), await errName(() => new URLPattern({ protocol: 'https' }, 'https://a.example')),
                    await errName(() => new URLPattern('https://example.com/:a', 'not a base')), await errName(() => URLPattern.prototype.test.call({}, '/')), await errName(() => new URLPattern('https://example.com/*', { ignoreCase: true }).exec('x', 'bad base'))];`,
            sameResultTwice: `
                const p = new URLPattern('https://example.com/:a');
                const a = p.exec('https://example.com/1'), b = p.exec('https://example.com/1');
                return [JSON.stringify(a) === JSON.stringify(b), a !== b];`,
            unicode: `
                const p = new URLPattern({ pathname: '/:name' });
                return [p.exec({ pathname: '/한글' }).pathname.groups, p.exec('https://example.com/%ED%95%9C').pathname.groups, new URLPattern('https://é.example/').hostname];`,
        })
    }, 90000)
})

describe('browserGlobals: navigator', () => {
    it('ClientInfo 가 없으면 이 시험 프로세스(서버)의 navigator 값이 그대로 보인다', async () => {
        await compareCases({
            values: `return [navigator.language, [...navigator.languages], navigator.userAgent, Object.isFrozen(navigator.languages), navigator.languages === navigator.languages, navigator instanceof Navigator];`,
            descriptor: `const d = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); return [typeof d.get, d.set, d.enumerable, d.configurable];`,
            proto: `
                const d = (n) => { const x = Object.getOwnPropertyDescriptor(Navigator.prototype, n); return x ? ['accessor', typeof x.get, x.set, x.enumerable, x.configurable] : null; };
                return [d('language'), d('languages'), d('userAgent'), await errName(() => new Navigator()), await errName(() => Object.getOwnPropertyDescriptor(Navigator.prototype, 'language').get.call({}))];`,
            readonly: `
                const before = navigator.language;
                try { navigator.language = 'xx'; } catch (_) {}
                try { globalThis.navigator = 1; } catch (_) {}
                return [navigator.language === before, typeof navigator];`,
        })
    }, 60000)
})
