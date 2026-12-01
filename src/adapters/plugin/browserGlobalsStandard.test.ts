import { afterEach, describe, expect, it } from 'vitest'
import { closeAll, runPlugin } from './nodePluginSandbox.testkit'

// browserGlobals.test.ts 는 같은 글을 Node 24 의 같은 이름 전역에서 돌린 값과 견준다. 여기에는 Node 와 Chromium 이 다르다고 알려진 자리가 있다.
// 그 자리는 웹 표준(WebIDL, HTML, File API, Compression Streams)을 따르고 기대값을 표준에서 구한다(Node 의 값은 표준과 다르거나 확인할 수 없다).
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절

afterEach(() => {
    closeAll()
})

describe('browserGlobalsStandard: Node 와 달라서 표준을 따르는 자리', () => {
    it('Blob endings native: 낱개 CR 도 줄바꿈이다(Node 는 CR 을 바꾸지 않는다). ClientInfo 가 없으면 서버 플랫폼의 줄바꿈이다', async () => {
        const { args } = await runPlugin(`
            const text = ['a', 10, 'b', 13, 10, 'c', 13, 'd'].map((x) => (typeof x === 'number' ? String.fromCharCode(x) : x)).join('');
            const b = new Blob([text, new Uint8Array([13])], { endings: 'native' });
            await risuai.report(Array.from(new Uint8Array(await b.arrayBuffer())));
        `)
        const eol = process.platform === 'win32' ? [13, 10] : [10]
        // 글자 부분은 줄바꿈 셋(LF, CRLF, CR)이 모두 eol 이 되고, 바이트 부분(CR)은 그대로다
        const expected = [97, ...eol, 98, ...eol, 99, ...eol, 100, 13]
        expect(args[0]).toEqual(expected)
    }, 30000)

    it('Blob endings native: ClientInfo 의 User-Agent 가 Windows 면 CRLF, 아니면 LF 다', async () => {
        const { createNodePluginSandboxLauncher } = await import('./nodePluginSandbox')
        const { start, reports } = await import('./nodePluginSandbox.testkit')
        const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
        const code = `const b = new Blob(['a' + String.fromCharCode(10) + 'b'], { endings: 'native' }); await risuai.report(Array.from(new Uint8Array(await b.arrayBuffer())));`
        const run = async (userAgent: string): Promise<number[]> => {
            const h = start(code, (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            }, { launch: (o) => launcher.launch({ ...o, clientInfo: { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'UTC', userAgent } }) })
            await h.until(() => reports(h).length >= 1, 20000)
            return reports(h)[0].args![0] as number[]
        }
        expect(await run('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0')).toEqual([97, 13, 10, 98])
        expect(await run('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0')).toEqual([97, 10, 98])
    }, 60000)

    it('File: webkitRelativePath 는 빈 글자이고 lastModified 는 정수(long long)로 잘린다', async () => {
        const { args } = await runPlugin(`
            const f = new File([], 'a');
            await risuai.report([f.webkitRelativePath, new File([], 'a', { lastModified: 1.9 }).lastModified, new File([], 'a', { lastModified: -5.5 }).lastModified,
                new File([], 'a', { lastModified: 2 ** 53 + 2 }).lastModified === 2 ** 53 + 2]);
        `)
        expect(args[0]).toEqual(['', 1, -5, true])
    }, 30000)

    it('Request: init 의 body 가 null 이면 입력 Request 의 본문이 없어진다', async () => {
        const { args } = await runPlugin(`
            const base = new Request('https://a.example/base', { method: 'POST', body: 'payload' });
            const dropped = new Request(base, { body: null });
            await risuai.report([dropped.body, dropped.bodyUsed, base.bodyUsed]);
        `)
        expect(args[0]).toEqual([null, false, false])
    }, 30000)

    it('Response.blob() 의 유형은 MIME 형식으로 다시 쓴 것이다(소문자, 매개변수는 공백 없이 잇는다, 토큰이 아닌 값은 따옴표)', async () => {
        const { args } = await runPlugin(`
            const types = [];
            for (const ct of ['Text/Special; Charset=X', 'text/plain', 'text/plain ; a=1 ; B="x y"', 'text/', 'nonsense', 'A/B;c=\\"q\\\\\\"uote\\"']) {
                types.push((await new Response('x', { headers: { 'content-type': ct } }).blob()).type);
            }
            await risuai.report(types);
        `)
        expect(args[0]).toEqual(['text/special;charset=x', 'text/plain', 'text/plain;a=1;b="x y"', '', '', 'a/b;c="q\\"uote"'])
    }, 30000)

    it('MessagePort: addEventListener 만으로는 시작하지 않고 start() 나 onmessage 지정으로 시작한다(HTML 표준)', async () => {
        const { args } = await runPlugin(`
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            const a = new MessageChannel();
            const gotListener = [];
            a.port1.addEventListener('message', (e) => gotListener.push(e.data));
            a.port2.postMessage('queued');
            await sleep(40);
            const beforeStart = gotListener.slice();
            a.port1.start();
            await sleep(40);
            const b = new MessageChannel();
            const gotHandler = [];
            b.port2.postMessage('early');
            await sleep(20);
            const beforeHandler = gotHandler.slice();
            b.port1.onmessage = (e) => gotHandler.push(e.data);
            await sleep(40);
            await risuai.report([beforeStart, gotListener, beforeHandler, gotHandler]);
        `)
        expect(args[0]).toEqual([[], ['queued'], [], ['early']])
    }, 30000)

    it('웹 IDL 표지: MessageChannel, MessagePort, BroadcastChannel, URLPattern, Navigator, Blob 등의 Symbol.toStringTag 가 이름이다', async () => {
        const { args } = await runPlugin(`
            const mc = new MessageChannel();
            const bc = new BroadcastChannel('t');
            const names = [mc, mc.port1, bc, new URLPattern({}), navigator, new Blob([]), new File([], 'f'), new FormData(), new Request('https://a.example'), new Response(''), new Headers(),
                new TextEncoderStream(), new TextDecoderStream(), new CompressionStream('gzip'), new DecompressionStream('gzip'), new MessageEvent('m')].map((v) => Object.prototype.toString.call(v));
            bc.close(); mc.port1.close(); mc.port2.close();
            await risuai.report(names);
        `)
        expect(args[0]).toEqual([
            '[object MessageChannel]', '[object MessagePort]', '[object BroadcastChannel]', '[object URLPattern]', '[object Navigator]', '[object Blob]', '[object File]', '[object FormData]',
            '[object Request]', '[object Response]', '[object Headers]', '[object TextEncoderStream]', '[object TextDecoderStream]', '[object CompressionStream]', '[object DecompressionStream]', '[object MessageEvent]',
        ])
    }, 30000)

    it('인터페이스의 속성과 메서드는 열거되고 심볼 속성은 열거되지 않는다(WebIDL)', async () => {
        const { args } = await runPlugin(`
            const keys = (C) => Object.keys(C.prototype).sort();
            const iter = Object.getOwnPropertyDescriptor(FormData.prototype, Symbol.iterator);
            await risuai.report([keys(Blob), keys(FormData), keys(Navigator), keys(MessageChannel), Object.keys(Response).sort(), iter.enumerable, Object.keys(URL).sort()]);
        `)
        expect(args[0]).toEqual([
            ['arrayBuffer', 'bytes', 'size', 'slice', 'stream', 'text', 'type'],
            ['append', 'delete', 'entries', 'forEach', 'get', 'getAll', 'has', 'keys', 'set', 'values'],
            ['appCodeName', 'appName', 'appVersion', 'language', 'languages', 'product', 'productSub', 'userAgent'],
            ['port1', 'port2'],
            ['error', 'json', 'redirect'],
            false,
            ['canParse', 'parse'],
        ])
    }, 30000)

    it('CompressionStream: 문자열 조각은 TypeError 로 끝난다(표준). Node 는 이 경우 끝나지 않는다', async () => {
        const { args } = await runPlugin(`
            const collect = async (stream) => { const r = stream.getReader(); const out = []; for (;;) { const x = await r.read(); if (x.done) break; out.push(x.value); } return out; };
            const cs = new CompressionStream('gzip'); const w = cs.writable.getWriter();
            const wr = w.write('a string').then(() => 'ok', (e) => e.name);
            const rd = collect(cs.readable).then(() => 'read-ok', (e) => e.name);
            await risuai.report([await wr, await rd]);
        `)
        expect(args[0]).toEqual(['TypeError', 'TypeError'])
    }, 30000)

    it('URLPattern: 글자가 아닌 입력은 글자로 바꿔 쓴다(WebIDL 의 유니온 변환)', async () => {
        const { args } = await runPlugin(`
            const p = new URLPattern({ pathname: '/x' });
            await risuai.report([p.test(5), p.test('https://a.example/x'), p.exec('https://a.example/x').pathname.input]);
        `)
        expect(args[0]).toEqual([false, true, '/x'])
    }, 30000)
})
