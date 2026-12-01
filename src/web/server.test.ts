import http from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { languageFor } from '../shared/lang'
import { createEventReader, createClient, formBody, loggedInClient, sha256Hex, startHarness } from './web.testkit'
import type { Client, Harness } from './web.testkit'
import type { ActResponse, RegionMessage } from './protocol'
import { TEST_ROOT_ID } from './web.testkit'

const harnesses: Harness[] = []

async function start(options: Parameters<typeof startHarness>[0] = {}): Promise<Harness> {
    const h = await startHarness(options)
    harnesses.push(h)
    return h
}

afterEach(async () => {
    for (const h of harnesses.splice(0)) {
        await h.close()
    }
})

const en = languageFor('en')

async function page(client: Client): Promise<string> {
    const res = await client.request('/')
    expect(res.status).toBe(200)
    return res.text()
}

async function sessionOf(h: Harness): Promise<ReturnType<Harness['sessions']['list']>[number]> {
    const list = h.sessions.list()
    expect(list.length).toBeGreaterThan(0)
    return list[list.length - 1]
}

async function connectEvents(client: Client) {
    const res = await client.request('/_/events')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    return createEventReader(res)
}

describe('로그인 전', () => {
    it('비밀번호가 없으면 설정 안내 창을 그리고, 로그인 전에는 로그인 화면의 정적 파일만 준다', async () => {
        const h = await start()
        const client = createClient(h)
        const res = await client.request('/')
        expect(res.status).toBe(200)
        const html = await res.text()
        expect(html).toContain('data-setup-required')
        expect(html).toContain(en.nodeSetupLinkRequired)
        expect(html).toContain(en.setNodePassword)
        // 로그인 화면이 쓰는 정적 파일
        expect((await client.request('/_/styles.css')).status).toBe(200)
        expect((await client.request('/_/client/login.js')).status).toBe(200)
        expect((await client.request('/logo_16.png')).status).toBe(200)
        // 그 밖의 정적 파일, 앱 JS, 동작·이벤트는 받지 않는다
        expect((await client.request('/secret.txt')).status).toBe(401)
        expect((await client.request('/_/client/main.js')).status).toBe(401)
        expect((await client.request('/_/events')).status).toBe(401)
        expect((await client.json('/_/act', { name: 'test#inc' })).status).toBe(401)
        expect((await client.json('/_/client-info', {})).status).toBe(401)
        expect((await client.request('/_/dl/abc')).status).toBe(401)
    })

    it('설정 주소의 토큰이 서버 기록에 남고, 틀린 토큰은 거절하고, 맞는 토큰으로 정한 비밀번호는 SHA-256 으로 저장된다', async () => {
        const h = await start()
        const token = h.server.setupToken()
        expect(token).toMatch(/^[0-9a-f]{64}$/)
        expect(h.logs.some((line) => line.includes(`/#setup=${token}`))).toBe(true)
        expect(h.logs.some((line) => line.includes('No password is set'))).toBe(true)

        const client = createClient(h)
        const bad = await client.request('/_/setup', { method: 'POST', ...formBody({ password: 'pw1', setupToken: 'nope' }) })
        expect(bad.status).toBe(403)
        expect(await bad.text()).toContain('Invalid setup link. Open the setup link printed in the server log.')
        expect(await h.authStore.get('__password')).toBeNull()

        const missing = await client.request('/_/setup', { method: 'POST', ...formBody({ password: 'pw1' }) })
        expect(missing.status).toBe(403)

        const noPassword = await client.request('/_/setup', { method: 'POST', ...formBody({ setupToken: token }) })
        expect(noPassword.status).toBe(400)
        expect(await noPassword.text()).toContain('Invalid password')

        const ok = await client.request('/_/setup', { method: 'POST', ...formBody({ password: 'pw1', setupToken: token }) })
        expect(ok.status).toBe(303)
        expect(ok.headers.get('location')).toBe('/')
        const stored = await h.authStore.get('__password')
        expect(new TextDecoder().decode(stored!)).toBe(sha256Hex('pw1'))
        expect(h.server.setupToken()).toBe('')

        const again = await client.request('/_/setup', { method: 'POST', ...formBody({ password: 'pw2', setupToken: token }) })
        expect(again.status).toBe(400)
        expect(await again.text()).toContain('already set')

        // 설정을 끝낸 뒤 로그인하지 않은 브라우저는 비밀번호를 묻는 창을 본다
        const html = await page(createClient(h))
        expect(html).toContain(en.inputNodePassword.replaceAll("'", '&#39;'))
        expect(html).not.toContain('data-setup-required')
    })

    it('비밀번호 비교는 양쪽을 trim 해서 한다(원본과 같다)', async () => {
        const authStore = (await import('../app/session/session.testkit')).createMemoryBlobStore()
        await authStore.set('__password', new TextEncoder().encode(`${sha256Hex('pw')}\n`))
        const h = await start({ authStore })
        expect(h.server.setupToken()).toBe('')
        const client = createClient(h)
        const res = await client.request('/_/login', { method: 'POST', ...formBody({ password: 'pw' }) })
        expect(res.status).toBe(303)
    })

    it('틀린 비밀번호는 400, 맞으면 HttpOnly·SameSite=Strict 쿠키와 함께 / 로 보낸다. 로그인한 브라우저의 해시가 파일에 남는다', async () => {
        const h = await start()
        await loggedInClient(h, 'pw1')
        const client = createClient(h)
        const wrong = await client.request('/_/login', { method: 'POST', ...formBody({ password: 'bad' }) })
        expect(wrong.status).toBe(400)
        expect(await wrong.text()).toContain('Password incorrect')
        expect(client.jar.get('risu-auth')).toBeUndefined()

        const ok = await client.request('/_/login', { method: 'POST', ...formBody({ password: 'pw1' }) })
        expect(ok.status).toBe(303)
        const cookie = ok.headers.getSetCookie().find((c) => c.startsWith('risu-auth='))!
        expect(cookie).toContain('HttpOnly')
        expect(cookie).toContain('SameSite=Strict')
        expect(cookie).toContain('Path=/')
        const token = client.jar.get('risu-auth')!
        const known = JSON.parse(new TextDecoder().decode((await h.authStore.get('__known_public_key_hashes.json'))!)) as string[]
        expect(known).toContain(sha256Hex(token))
        // 토큰 자체는 저장하지 않는다
        expect(JSON.stringify(known)).not.toContain(token)
    })

    it('비밀번호가 없는 서버에 로그인하면 400 Password not set', async () => {
        const h = await start()
        const res = await createClient(h).request('/_/login', { method: 'POST', ...formBody({ password: 'x' }) })
        expect(res.status).toBe(400)
        expect(await res.text()).toContain('Password not set')
    })

    it('로그인·설정은 30초에 10번까지만 받고(합쳐서 센다) 창이 지나면 다시 받는다', async () => {
        const h = await start()
        await loggedInClient(h, 'pw1') // 설정 1번 + 로그인 1번
        const client = createClient(h)
        for (let i = 0; i < 8; i++) {
            const res = await client.request('/_/login', { method: 'POST', ...formBody({ password: 'bad' }) })
            expect(res.status).toBe(400)
        }
        const blocked = await client.request('/_/login', { method: 'POST', ...formBody({ password: 'pw1' }) })
        expect(blocked.status).toBe(429)
        expect(await blocked.text()).toContain('Too many attempts. Please wait and try again later.')
        expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
        expect(client.jar.get('risu-auth')).toBeUndefined()
        h.clock.value += 29_999
        expect((await client.request('/_/login', { method: 'POST', ...formBody({ password: 'pw1' }) })).status).toBe(429)
        h.clock.value += 1
        const again = await client.request('/_/login', { method: 'POST', ...formBody({ password: 'pw1' }) })
        expect(again.status).toBe(303)
    })

    it('다른 출처에서 온 요청은 거절한다', async () => {
        const h = await start()
        const client = createClient(h)
        const cross = await client.request('/_/login', { method: 'POST', headers: { origin: 'http://evil.example', 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=x' })
        expect(cross.status).toBe(403)
        const nullOrigin = await client.request('/', { headers: { origin: 'null' } })
        expect(nullOrigin.status).toBe(403)
        const site = await client.request('/', { headers: { 'sec-fetch-site': 'cross-site' } })
        expect(site.status).toBe(403)
        const same = await client.request('/', { headers: { origin: h.url, 'sec-fetch-site': 'same-origin' } })
        expect(same.status).toBe(200)
        expect((await client.request('/', { headers: { 'sec-fetch-site': 'none' } })).status).toBe(200)
    })

    it('허용 목록에 있는 출처는 받는다', async () => {
        const h = await start({ deps: { allowedOrigins: ['https://front.example'] } })
        const res = await createClient(h).request('/', { headers: { origin: 'https://front.example' } })
        expect(res.status).toBe(200)
    })
})

describe('로그인 뒤의 화면', () => {
    it('GET / 은 head 와 영역을 그린 문서를 주고 세션 쿠키를 심는다. 다시 읽으면 같은 세션이다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        const res = await client.request('/', { headers: { 'accept-language': 'ko-KR,ko;q=0.9', 'user-agent': 'TestAgent/1.0' } })
        const html = await res.text()
        expect(html).toContain('<link rel="stylesheet" href="/_/styles.css" />')
        expect(html).toContain('<link rel="manifest" href="/manifest.json" crossorigin="use-credentials" />')
        expect(html).toContain('katex.min.css')
        expect(html).toContain('name="viewport"')
        expect(html).toContain('<title>Risuai</title>')
        expect(html).toContain(`<!--r:${TEST_ROOT_ID}-->`)
        expect(html).toContain('<!--r:head--><div class="head">head</div><!--/r:head-->')
        expect(html).toContain(`<!--/r:${TEST_ROOT_ID}-->`)
        expect(html).toContain('count 0')
        expect(html).toContain('src="/_/client/main.js"')
        const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('risu-session='))!
        expect(setCookie).toContain('HttpOnly')
        expect(setCookie).toContain('SameSite=Strict')
        const session = await sessionOf(h)
        expect(client.jar.get('risu-session')).toBe(session.id)
        expect(session.clientInfo().language).toBe('ko-KR')
        expect(session.clientInfo().userAgent).toBe('TestAgent/1.0')
        expect(['127.0.0.1', '::1', '::ffff:127.0.0.1']).toContain(session.clientAddress())
        expect(h.logs.some((line) => line.includes('Connection from: 127.0.0.1') || line.includes('Connection from: ::1') || line.includes('Connection from: ::ffff:127.0.0.1'))).toBe(true)

        const second = await client.request('/')
        expect(second.headers.getSetCookie().some((c) => c.startsWith('risu-session='))).toBe(false)
        expect(h.sessions.list().length).toBe(1)
    })

    it('다른 로그인의 세션 쿠키로는 그 세션을 쓸 수 없다', async () => {
        const h = await start()
        const a = await loggedInClient(h)
        await page(a)
        const b = await loggedInClient(h)
        b.jar.set('risu-session', a.jar.get('risu-session')!)
        const res = await b.json('/_/act', { name: 'test#inc' })
        expect(res.status).toBe(410)
        // B 가 / 를 읽으면 B 의 새 세션이 생긴다
        await page(b)
        expect(b.jar.get('risu-session')).not.toBe(a.jar.get('risu-session'))
        expect(h.sessions.list().length).toBe(2)
    })
})

describe('동작과 이벤트', () => {
    it('이벤트 연결은 뿌리 영역 전체를 보내고, 동작 응답과 이벤트는 같은 바뀐 영역만 담는다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const events = await connectEvents(client)
        const first = await events.next()
        expect(first?.event).toBe('regions')
        const full = first!.data as RegionMessage
        expect(full.full).toBe(true)
        expect(Object.keys(full.regions)).toEqual([TEST_ROOT_ID])
        expect(full.regions[TEST_ROOT_ID]).toContain('<!--r:main-->')

        const res = await client.json('/_/act', { name: 'test#inc' })
        expect(res.status).toBe(200)
        const body = (await res.json()) as ActResponse
        expect(body.status).toBe('done')
        expect(body.sync!.full).toBe(false)
        expect(Object.keys(body.sync!.regions)).toEqual(['main'])
        expect(body.sync!.regions.main).toContain('count 1')
        expect(body.sync!.seq).toBeGreaterThan(full.seq)

        const pushed = await events.next()
        expect(pushed?.event).toBe('regions')
        expect(pushed!.data).toEqual(body.sync)

        // 화면이 달라지지 않는 동작은 바뀐 영역이 없다
        const echo = (await (await client.json('/_/act', { name: 'test#echo', args: { a: 1 }, input: { value: 'x' } })).json()) as ActResponse
        expect(echo.status).toBe('done')
        expect(echo.sync).toBeNull()
        const session = await sessionOf(h)
        expect(JSON.parse(session.local.store<string>('test', 'echo', () => '').get())).toEqual({ args: { a: 1 }, input: { value: 'x' } })
        await events.cancel()
    })

    it('바깥 영역이 바뀌면 바깥 영역 하나만 보낸다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const events = await connectEvents(client)
        await events.next()
        const session = await sessionOf(h)
        const extra = session.local.store<boolean>('testExtra', 'extra', () => false)
        extra.set(true)
        const added = (await events.next())!.data as RegionMessage
        expect(Object.keys(added.regions)).toEqual([TEST_ROOT_ID])
        expect(added.regions[TEST_ROOT_ID]).toContain('<p>extra</p>')
        extra.set(false)
        const removed = (await events.next())!.data as RegionMessage
        expect(Object.keys(removed.regions)).toEqual([TEST_ROOT_ID])
        expect(removed.regions[TEST_ROOT_ID]).not.toContain('<p>extra</p>')
        await events.cancel()
    })

    it('다시 연결하면 전체를 다시 보낸다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const one = await connectEvents(client)
        await one.next()
        await client.json('/_/act', { name: 'test#inc' })
        await one.cancel()
        const two = await connectEvents(client)
        const again = (await two.next())!.data as RegionMessage
        expect(again.full).toBe(true)
        expect(Object.keys(again.regions)).toEqual([TEST_ROOT_ID])
        expect(again.regions[TEST_ROOT_ID]).toContain('count 1')
        await two.cancel()
    })

    it('탭이 둘이면 둘 다 바뀐 영역을 받고, 새 탭에는 전체가 간다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const a = await connectEvents(client)
        await a.next()
        const b = await connectEvents(client)
        const bFull = (await b.next())!.data as RegionMessage
        expect(bFull.full).toBe(true)
        // 같은 전체가 먼저 연결한 탭에도 간다
        expect(((await a.next())!.data as RegionMessage).seq).toBe(bFull.seq)
        await client.json('/_/act', { name: 'test#inc' })
        const aMsg = (await a.next())!.data as RegionMessage
        const bMsg = (await b.next())!.data as RegionMessage
        expect(aMsg).toEqual(bMsg)
        expect(aMsg.regions.main).toContain('count 1')
        await a.cancel()
        await b.cancel()
    })

    it('오래 걸리는 동작은 응답을 붙잡지 않고(pending), 끝난 결과는 이벤트로 온다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const events = await connectEvents(client)
        await events.next()
        const pendingResponse = client.json('/_/act', { name: 'test#slow' })
        // 동작은 첫 await 까지 돌아 count 가 1 이 되었고, 마감 시간이 지나면 지금까지 바뀐 것으로 답한다.
        for (let i = 0; i < 50 && h.scheduler.afterCount() === 0; i++) {
            await new Promise((resolve) => setTimeout(resolve, 10))
        }
        expect(h.scheduler.fireAfter()).toBe(1)
        const body = (await (await pendingResponse).json()) as ActResponse
        expect(body.status).toBe('pending')
        expect(body.sync!.regions.main).toContain('count 1')
        await events.next() // 같은 메시지가 이벤트로도 온다
        h.gate.open()
        const done = (await events.next())!.data as RegionMessage
        expect(done.regions.main).toContain('count 11')
        await events.cancel()
    })

    it('data-act-detach 처럼 detach 로 보내면 받았다고만 답한다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const res = (await (await client.json('/_/act', { name: 'test#inc', detach: true })).json()) as ActResponse
        expect(res).toEqual({ status: 'pending', sync: null })
    })

    it('브라우저가 없어도 동작은 끝까지 돈다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        const res = (await (await client.json('/_/act', { name: 'test#slow', detach: true })).json()) as ActResponse
        expect(res.status).toBe('pending')
        expect(h.server.browser(session.id).isConnected()).toBe(false)
        expect(session.isBusy()).toBe(true)
        h.gate.open()
        for (let i = 0; i < 100 && session.isBusy(); i++) {
            await new Promise((resolve) => setTimeout(resolve, 10))
        }
        expect(session.isBusy()).toBe(false)
        expect(session.local.store<number>('test', 'count', () => 0).get()).toBe(11)
    })

    it('거절하는 동작: 모르는 이름, 잘못된 모양, JSON 이 아닌 본문', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const unknown = await client.json('/_/act', { name: 'nope#nope' })
        expect(unknown.status).toBe(400)
        expect(await unknown.json()).toEqual({ error: 'unknown_action' })
        expect((await client.json('/_/act', { name: 5 })).status).toBe(400)
        expect((await client.json('/_/act', [1])).status).toBe(400)
        expect((await client.json('/_/act', { name: 'test#inc', input: { files: [5] } })).status).toBe(400)
        expect((await client.json('/_/act', { name: 'test#inc', input: { files: [{ uploadId: 5 }] } })).status).toBe(400)
        expect((await client.json('/_/act', { name: 'test#inc', input: { files: Array.from({ length: 65 }, () => ({ uploadId: 'x' })) } })).status).toBe(400)
        const notJson = await client.request('/_/act', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"name":"test#inc"}' })
        expect(notJson.status).toBe(400)
        const broken = await client.request('/_/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })
        expect(broken.status).toBe(400)
    })

    it('본문이 한도를 넘으면 413', async () => {
        const h = await start({ deps: { maxBodyBytes: 100 } })
        const client = await loggedInClient(h)
        await page(client)
        const res = await client.json('/_/act', { name: 'test#echo', input: 'x'.repeat(500) })
        expect(res.status).toBe(413)
    })

    it('연결이 있는 세션은 심장 박동으로 쓰이는 것으로 적히고, 박동은 빈 줄로 간다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const events = await connectEvents(client)
        await events.next()
        const session = await sessionOf(h)
        const before = session.lastUsed()
        h.clock.value += 30_000
        h.scheduler.tick(15000)
        expect(session.lastUsed()).toBe(before + 30_000)
        // 박동 뒤에 오는 다음 이벤트를 읽으면서 주석이 먼저 왔는지 본다
        await client.json('/_/act', { name: 'test#inc' })
        await events.next()
        expect(events.comments.some((c) => c === ': hb')).toBe(true)
        await events.cancel()
    })

    it('오래 쓰이지 않은 세션은 정리하고, 이벤트 연결에 closed 를 보내고, 이후 요청은 410', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const events = await connectEvents(client)
        await events.next()
        h.clock.value += 120_000
        h.scheduler.tick(60000)
        const closed = await events.next()
        expect(closed?.event).toBe('closed')
        expect(await events.next()).toBeNull()
        expect(h.sessions.list().length).toBe(0)
        expect((await client.json('/_/act', { name: 'test#inc' })).status).toBe(410)
        expect((await client.request('/_/events')).status).toBe(410)
        // 다시 읽으면 새 세션이 생긴다
        await page(client)
        expect(h.sessions.list().length).toBe(1)
    })
})

describe('브라우저 값', () => {
    it('언어, 시간대, 화면 크기를 세션의 ClientInfo 로 옮기고, 올바르지 않은 항목은 이전 값을 지킨다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        // 첫 요청의 User-Agent 는 요청 머리에서 온다(fetch 의 기본 값)
        expect(typeof session.clientInfo().userAgent).toBe('string')
        const ok = await client.json('/_/client-info', { language: 'ko-KR', timeZone: 'Asia/Seoul', screenWidth: 800, screenHeight: 600, userAgent: 'Browser/9 (test)' })
        expect(ok.status).toBe(200)
        expect(session.clientInfo()).toEqual({ language: 'ko-KR', timeZone: 'Asia/Seoul', screenWidth: 800, screenHeight: 600, userAgent: 'Browser/9 (test)' })
        expect(session.stores.SizeStore.get()).toEqual({ w: 800, h: 600 })
        expect(session.stores.DynamicGUI.get()).toBe(true)

        await client.json('/_/client-info', { language: 'x'.repeat(100), timeZone: 'Mars/Phobos', screenWidth: -5, screenHeight: 'a', userAgent: 'x'.repeat(600) })
        expect(session.clientInfo()).toEqual({ language: 'ko-KR', timeZone: 'Asia/Seoul', screenWidth: 800, screenHeight: 600, userAgent: 'Browser/9 (test)' })

        await client.json('/_/client-info', { timeZone: 'UTC+9', screenWidth: 1500 })
        expect(session.clientInfo().timeZone).toBe('Asia/Seoul')
        expect(session.clientInfo().screenWidth).toBe(1500)
        expect(session.stores.DynamicGUI.get()).toBe(false)
    })
})

describe('올리기와 내려받기', () => {
    it('올린 파일은 동작의 input 에 이름·형식·바이트로 들어가고, 한 번만 쓸 수 있다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const up = await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'text/plain', 'x-file-name': encodeURIComponent('한글 파일.txt') }, body: '안녕 hello' })
        expect(up.status).toBe(200)
        const ref = (await up.json()) as { uploadId: string, name: string, type: string, size: number }
        expect(ref.name).toBe('한글 파일.txt')
        expect(ref.type).toBe('text/plain')
        expect(ref.size).toBe(new TextEncoder().encode('안녕 hello').byteLength)

        const res = await client.json('/_/act', { name: 'test#upload', input: { value: 'v', files: [{ uploadId: ref.uploadId, name: 'x', type: 'y', size: 1 }] } })
        expect(res.status).toBe(200)
        const session = await sessionOf(h)
        expect(JSON.parse(session.local.store<string>('test', 'echo', () => '').get())).toEqual({
            value: 'v',
            files: [{ name: '한글 파일.txt', type: 'text/plain', size: ref.size, text: '안녕 hello' }],
        })
        const reuse = await client.json('/_/act', { name: 'test#upload', input: { value: null, files: [{ uploadId: ref.uploadId }] } })
        expect(reuse.status).toBe(400)
        expect(await reuse.json()).toEqual({ error: 'invalid_upload' })
    })

    it('다른 세션이 올린 파일, 같은 id 를 두 번 적은 요청, 만료된 파일은 받지 않는다', async () => {
        const h = await start()
        const a = await loggedInClient(h)
        await page(a)
        const b = await loggedInClient(h)
        await page(b)
        const upload = async (client: Client) => ((await (await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: 'x' })).json()) as { uploadId: string }).uploadId
        const idA = await upload(a)
        expect((await b.json('/_/act', { name: 'test#upload', input: { files: [{ uploadId: idA }] } })).status).toBe(400)
        expect((await a.json('/_/act', { name: 'test#upload', input: { files: [{ uploadId: idA }, { uploadId: idA }] } })).status).toBe(400)
        // 거절된 요청은 파일을 지우지 않는다
        expect((await a.json('/_/act', { name: 'test#upload', input: { files: [{ uploadId: idA }] } })).status).toBe(200)
        const idOld = await upload(a)
        h.clock.value += 10 * 60 * 1000 + 1
        expect((await a.json('/_/act', { name: 'test#upload', input: { files: [{ uploadId: idOld }] } })).status).toBe(400)
    })

    it('올리기 본문이 한도를 넘으면 413', async () => {
        const h = await start({ deps: { maxBodyBytes: 10 } })
        const client = await loggedInClient(h)
        await page(client)
        const res = await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: 'x'.repeat(100) })
        expect(res.status).toBe(413)
    })

    it('내려받기 주소는 맞는 세션이 한 번만 쓸 수 있고, 시간이 지나면 만료된다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = (await sessionOf(h))
        const events = await connectEvents(client)
        await events.next()
        const bridge = h.server.browser(session.id)
        bridge.startDownload({ name: '카드 "1".json', mimeType: 'application/json', bytes: new TextEncoder().encode('{"a":1}') })
        const cmd = (await events.next())!.data as { url: string }
        const res = await client.request(cmd.url)
        expect(res.status).toBe(200)
        expect(res.headers.get('content-type')).toBe('application/json')
        const disposition = res.headers.get('content-disposition')!
        expect(disposition).toContain('attachment; filename="__ _1_.json";')
        expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent('카드 "1".json')}`)
        expect(await res.text()).toBe('{"a":1}')
        expect((await client.request(cmd.url)).status).toBe(404)

        bridge.startDownload({ name: 'b.bin', mimeType: 'application/octet-stream', bytes: new Uint8Array([1, 2]) })
        const second = (await events.next())!.data as { url: string }
        h.clock.value += 5 * 60 * 1000 + 1
        expect((await client.request(second.url)).status).toBe(404)
        await events.cancel()
    })

    it('같은 로그인의 다른 세션 쿠키로는 내려받지 못한다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        const events = await connectEvents(client)
        await events.next()
        h.server.browser(session.id).startDownload({ name: 'a.txt', mimeType: 'text/plain', bytes: new Uint8Array([65]) })
        const cmd = (await events.next())!.data as { url: string }
        // 같은 로그인으로 새 세션을 만든다
        const sibling = createClientWithSameLogin(h, client)
        await sibling.request('/')
        expect((await sibling.request(cmd.url)).status).toBe(404)
        expect((await client.request(cmd.url)).status).toBe(200)
        await events.cancel()
    })
})

function createClientWithSameLogin(h: Harness, from: Client): Client {
    const copy = createClient(h)
    copy.jar.set('risu-auth', from.jar.get('risu-auth')!)
    return copy
}

describe('올린 파일 한도', () => {
    it('세션마다 64 개를 넘으면 413 Payload too large 로 끝낸다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        for (let i = 0; i < 64; i++) {
            const ok = await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: 'x' })
            expect(ok.status).toBe(200)
            await ok.arrayBuffer()
        }
        const over = await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: 'x' })
        expect(over.status).toBe(413)
        expect(await over.json()).toEqual({ error: 'Payload too large' })
    })

    it('합계 크기가 256 MiB 를 넘으면 413', async () => {
        const h = await start({ deps: { maxBodyBytes: 200 * 1024 * 1024 } })
        const client = await loggedInClient(h)
        await page(client)
        const big = new Uint8Array(100 * 1024 * 1024)
        for (let i = 0; i < 2; i++) {
            const ok = await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: big })
            expect(ok.status).toBe(200)
            await ok.arrayBuffer()
        }
        const over = await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array(57 * 1024 * 1024) })
        expect(over.status).toBe(413)
    })
})

describe('에셋·인레이 주소', () => {
    const hex = (text: string) => Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('')
    const bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

    it('로그인하지 않으면 401, 다른 로그인의 세션 쿠키면 410', async () => {
        const h = await start()
        h.assets.set('assets/a.png', bytes)
        const anonymous = createClient(h)
        expect((await anonymous.request('/_/file/' + hex('assets/a.png'))).status).toBe(401)
        expect((await anonymous.request('/_/inlay/x')).status).toBe(401)
        const a = await loggedInClient(h)
        await page(a)
        const b = await loggedInClient(h)
        b.jar.set('risu-session', a.jar.get('risu-session')!)
        expect((await b.request('/_/file/' + hex('assets/a.png'))).status).toBe(410)
        expect((await b.request('/_/inlay/x')).status).toBe(410)
        // 로그인만 하고 세션이 없는 쿠키도 410
        const c = await loggedInClient(h)
        expect((await c.request('/_/file/' + hex('assets/a.png'))).status).toBe(410)
    })

    it('에셋: assets/ 로 시작하는 키만 받고, 홀수 길이·16진수가 아닌 글·없는 키는 404', async () => {
        const h = await start()
        h.assets.set('assets/a.png', bytes)
        h.assets.set('other/b.png', bytes)
        h.assets.set('assets/한글.bin', bytes)
        const client = await loggedInClient(h)
        await page(client)
        const ok = await client.request('/_/file/' + hex('assets/a.png'))
        expect(ok.status).toBe(200)
        expect(ok.headers.get('content-type')).toBe('image/png')
        expect(ok.headers.get('accept-ranges')).toBe('bytes')
        expect(ok.headers.get('cache-control')).toBe('private, no-cache')
        expect(ok.headers.get('x-content-type-options')).toBe('nosniff')
        expect(ok.headers.get('content-length')).toBe('10')
        expect(new Uint8Array(await ok.arrayBuffer())).toEqual(bytes)
        // 대문자 16진수, 모르는 확장자
        const unknown = await client.request('/_/file/' + hex('assets/한글.bin').toUpperCase())
        expect(unknown.status).toBe(200)
        expect(unknown.headers.get('content-type')).toBe('application/octet-stream')
        expect(unknown.headers.get('x-content-type-options')).toBeNull()
        await unknown.arrayBuffer()
        expect((await client.request('/_/file/' + hex('other/b.png'))).status).toBe(404)
        expect((await client.request('/_/file/' + hex('assets/missing.png'))).status).toBe(404)
        expect((await client.request('/_/file/' + hex('assets/a.png').slice(1))).status).toBe(404)
        expect((await client.request('/_/file/zz')).status).toBe(404)
        expect((await client.request('/_/file/')).status).toBe(404)
        // 올바르지 않은 UTF-8
        expect((await client.request('/_/file/ff61737365')).status).toBe(404)
    })

    it('인레이: 주소 인코딩을 풀어 읽고 돌려받은 type 을 쓴다', async () => {
        const h = await start()
        h.inlays.set('a b/ü', { bytes, type: 'audio/ogg' })
        const client = await loggedInClient(h)
        await page(client)
        const ok = await client.request('/_/inlay/' + encodeURIComponent('a b/ü'))
        expect(ok.status).toBe(200)
        expect(ok.headers.get('content-type')).toBe('audio/ogg')
        expect(new Uint8Array(await ok.arrayBuffer())).toEqual(bytes)
        expect((await client.request('/_/inlay/nothing')).status).toBe(404)
        expect((await client.request('/_/inlay/%E0%A4%A')).status).toBe(404)
        expect((await client.request('/_/inlay/')).status).toBe(404)
    })

    it('Range: 한 구간은 206, 맞출 수 없으면 416, 여러 구간이나 틀린 모양은 무시하고 200', async () => {
        const h = await start()
        h.assets.set('assets/a.mp3', bytes)
        const client = await loggedInClient(h)
        await page(client)
        const url = '/_/file/' + hex('assets/a.mp3')
        const ranged = async (range: string) => client.request(url, { headers: { range } })
        const part = await ranged('bytes=2-4')
        expect(part.status).toBe(206)
        expect(part.headers.get('content-range')).toBe('bytes 2-4/10')
        expect(part.headers.get('content-length')).toBe('3')
        expect(new Uint8Array(await part.arrayBuffer())).toEqual(bytes.subarray(2, 5))
        const open = await ranged('bytes=7-')
        expect(open.status).toBe(206)
        expect(open.headers.get('content-range')).toBe('bytes 7-9/10')
        await open.arrayBuffer()
        const suffix = await ranged('bytes=-2')
        expect(suffix.status).toBe(206)
        expect(suffix.headers.get('content-range')).toBe('bytes 8-9/10')
        await suffix.arrayBuffer()
        const bad = await ranged('bytes=10-')
        expect(bad.status).toBe(416)
        expect(bad.headers.get('content-range')).toBe('bytes */10')
        await bad.arrayBuffer()
        for (const ignored of ['bytes=0-1,4-5', 'bytes=x-y', 'lines=0-1']) {
            const res = await ranged(ignored)
            expect(res.status, ignored).toBe(200)
            expect((await res.arrayBuffer()).byteLength).toBe(10)
        }
    })

    it('HEAD 는 머리만 주고 본문이 없다', async () => {
        const h = await start()
        h.assets.set('assets/a.png', bytes)
        const client = await loggedInClient(h)
        await page(client)
        const res = await client.request('/_/file/' + hex('assets/a.png'), { method: 'HEAD' })
        expect(res.status).toBe(200)
        expect(res.headers.get('content-length')).toBe('10')
        expect(res.headers.get('content-type')).toBe('image/png')
        expect((await res.arrayBuffer()).byteLength).toBe(0)
    })
})

describe('브라우저 명령', () => {
    it('연결된 브라우저가 없으면 오류로 끝난다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        const bridge = h.server.browser(session.id)
        expect(bridge.isConnected()).toBe(false)
        await expect(bridge.getVoiceNames()).rejects.toThrow('연결된 브라우저가 없다')
        await expect(bridge.playAudio(new Uint8Array([1]), 'audio/wav')).rejects.toThrow('연결된 브라우저가 없다')
        expect(() => bridge.openUrl('https://example.com')).toThrow('연결된 브라우저가 없다')
        expect(() => bridge.stopAudio()).not.toThrow()
    })

    it('명령을 보내고 브라우저의 답으로 끝낸다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        const events = await connectEvents(client)
        await events.next()
        const bridge = h.server.browser(session.id)

        const voices = bridge.getVoiceNames()
        const cmd = (await events.next())!.data as { id: string, type: string }
        expect(cmd.type).toBe('getVoices')
        expect((await client.json('/_/reply', { id: cmd.id, ok: true, result: ['a', 'b'] })).status).toBe(200)
        expect(await voices).toEqual(['a', 'b'])
        // 같은 답을 또 보내면 모르는 명령
        expect((await client.json('/_/reply', { id: cmd.id, ok: true, result: [] })).status).toBe(404)

        const spoken = bridge.speak('hi', 'v')
        const speak = (await events.next())!.data as { id: string, type: string, text: string, voiceName: string }
        expect(speak).toMatchObject({ type: 'speak', text: 'hi', voiceName: 'v' })
        const failure = expect(spoken).rejects.toThrow('지원하지 않는다')
        await client.json('/_/reply', { id: speak.id, ok: false, error: '지원하지 않는다' })
        await failure

        const played = bridge.playAudio(new Uint8Array([1, 2, 3]), 'audio/wav', { volume: 0.5 })
        const play = (await events.next())!.data as { id: string, type: string, url: string, volume: number, mimeType: string }
        expect(play).toMatchObject({ type: 'playAudio', volume: 0.5, mimeType: 'audio/wav' })
        const audio = await client.request(play.url)
        expect(new Uint8Array(await audio.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
        await client.json('/_/reply', { id: play.id, ok: true })
        await played

        bridge.openUrl('https://example.com/x')
        expect((await events.next())!.data).toEqual({ type: 'openUrl', url: 'https://example.com/x' })
        bridge.stopAudio()
        expect((await events.next())!.data).toEqual({ type: 'stopAudio' })

        const notified = bridge.notify('Risuai', { body: 'done' })
        const notify = (await events.next())!.data as { id: string, type: string, title: string, body: string }
        expect(notify).toMatchObject({ type: 'notify', title: 'Risuai', body: 'done' })
        await client.json('/_/reply', { id: notify.id, ok: true, result: true })
        expect(await notified).toBe(true)
        await events.cancel()
    })

    it('파일 고르기: 브라우저가 올린 파일을 돌려준다. 취소하면 빈 배열', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        const events = await connectEvents(client)
        await events.next()
        const bridge = h.server.browser(session.id)

        const picking = bridge.pickFiles({ accept: '.png', multiple: true })
        const cmd = (await events.next())!.data as { id: string, type: string, accept: string, multiple: boolean }
        expect(cmd).toMatchObject({ type: 'pickFile', accept: '.png', multiple: true })
        const up = (await (await client.request('/_/upload', { method: 'POST', headers: { 'content-type': 'image/png', 'x-file-name': 'a.png' }, body: 'PNGDATA' })).json()) as { uploadId: string }
        await client.json('/_/reply', { id: cmd.id, ok: true, result: { uploads: [{ uploadId: up.uploadId, name: 'a.png', type: 'image/png', size: 7 }] } })
        const files = await picking
        expect(files.length).toBe(1)
        expect(files[0].name).toBe('a.png')
        expect(new TextDecoder().decode(files[0].bytes)).toBe('PNGDATA')

        const cancelled = bridge.pickFiles()
        const cmd2 = (await events.next())!.data as { id: string }
        await client.json('/_/reply', { id: cmd2.id, ok: true, result: { uploads: [] } })
        expect(await cancelled).toEqual([])
        await events.cancel()
    })

    it('답을 기다리는 중에 연결이 모두 끊기면 오류로 끝난다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const session = await sessionOf(h)
        const events = await connectEvents(client)
        await events.next()
        const waiting = h.server.browser(session.id).getVoiceNames()
        await events.next()
        await events.cancel()
        await expect(waiting).rejects.toThrow('브라우저 연결이 끊겼다')
    })
})

describe('정적 파일', () => {
    it('빌드한 CSS, client JS, public 의 파일을 준다(로그인 뒤)', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        const css = await client.request('/_/styles.css')
        expect(css.headers.get('content-type')).toContain('text/css')
        expect(await css.text()).toBe('body{color:red}')
        const js = await client.request('/_/client/main.js')
        expect(js.headers.get('content-type')).toContain('text/javascript')
        expect(await js.text()).toContain('RisuClient')
        const sub = await client.request('/sub/a.txt')
        expect(await sub.text()).toBe('sub-a')
        expect((await client.request('/nothing.txt')).status).toBe(404)
        // 조건부 요청
        const etag = css.headers.get('etag')!
        expect((await client.request('/_/styles.css', { headers: { 'if-none-match': etag } })).status).toBe(304)
        expect((await client.request('/_/client/')).status).toBe(404)
        expect((await client.request('/_/other')).status).toBe(404)
    })

    function rawGet(h: Harness, rawPath: string, cookie: string): Promise<{ status: number, body: string }> {
        return new Promise((resolve, reject) => {
            const req = http.request({ host: '127.0.0.1', port: h.port, path: rawPath, method: 'GET', headers: { cookie } }, (res) => {
                const decoder = new TextDecoder()
                let body = ''
                res.on('data', (c: Uint8Array) => { body += decoder.decode(c, { stream: true }) })
                res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
            })
            req.on('error', reject)
            req.end()
        })
    }

    it('폴더 밖을 가리키는 경로는 모두 거절한다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        const cookie = client.jar.header()
        const attempts = [
            '/../outside.txt',
            '/sub/../../outside.txt',
            '/%2e%2e/outside.txt',
            '/%2e%2e%2foutside.txt',
            '/..%2foutside.txt',
            '/sub/%2e%2e/%2e%2e/outside.txt',
            '/..%5coutside.txt',
            '/sub\\..\\..\\outside.txt',
            '/%00',
            '/secret.txt%00.png',
            '//outside.txt',
            '/C:/Windows/win.ini',
            '/_/client/../../outside.txt',
            '/_/client/%2e%2e/%2e%2e/outside.txt',
            '/_/client/..%2f..%2foutside.txt',
            '/_/client/..%5cpackage.json',
            '/%ZZ',
        ]
        for (const attempt of attempts) {
            const res = await rawGet(h, attempt, cookie)
            expect(res.body, attempt).not.toContain('outside-secret')
            expect([400, 404], attempt).toContain(res.status)
        }
        // 폴더 자체와 폴더 안의 폴더는 파일이 아니다
        expect((await rawGet(h, '/sub', cookie)).status).toBe(404)
        expect((await rawGet(h, '/sub/', cookie)).status).toBe(404)
    })
})

describe('브라우저 주소', () => {
    it('요청마다 세션에 적는다(trustProxy 가 켜져 있으면 X-Forwarded-For 의 주소)', async () => {
        const h = await start({ deps: { trustProxy: true } })
        const client = await loggedInClient(h)
        await client.request('/', { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } })
        const session = await sessionOf(h)
        expect(session.clientAddress()).toBe('203.0.113.7')
        await client.json('/_/act', { name: 'test#inc' }, { 'x-forwarded-for': '198.51.100.2' })
        expect(session.clientAddress()).toBe('198.51.100.2')
    })

    it('기록 줄은 원본처럼 x-forwarded-for 머리 글 그대로를 쓴다. 믿지 않는 설정이어도 머리가 있으면 그 글이다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await client.request('/', { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } })
        expect(h.logs.some((line) => line.endsWith('Connection from: 203.0.113.7, 10.0.0.1'))).toBe(true)
        const session = await sessionOf(h)
        // 판정한 주소는 소켓 주소이다
        expect(['127.0.0.1', '::1', '::ffff:127.0.0.1']).toContain(session.clientAddress())
    })

    // 원본: reference/server/node/server.cjs:635-639 는 GET / 마다 로그인 여부와 상관없이 맨 처음 기록 줄을 남긴다.
    it('로그인하지 않은 GET / 에도 기록 줄이 하나씩 남고, x-forwarded-for 머리는 그 글 그대로 찍힌다', async () => {
        const h = await start()
        const client = createClient(h)
        const lines = () => h.logs.filter((line) => line.includes('Connection from: '))
        expect((await client.request('/')).status).toBe(200)
        expect(lines()).toHaveLength(1)
        expect((await client.request('/', { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } })).status).toBe(200)
        expect(lines()).toHaveLength(2)
        expect(lines()[1].endsWith('Connection from: 203.0.113.7, 10.0.0.1')).toBe(true)
    })

    it('요청 한도(429)에 걸린 GET / 에도 기록 줄이 남는다', async () => {
        const h = await start()
        const client = createClient(h)
        // 한도는 같은 주소에서 1분에 2000번이다(src/web/server.ts 의 PAGE_LIMIT). 시계가 멈춰 있어 창이 지나지 않는다.
        for (let done = 0; done < 2000; done += 100) {
            const batch = await Promise.all(Array.from({ length: 100 }, () => client.request('/')))
            for (const res of batch) expect(res.status).toBe(200)
        }
        expect(h.logs.filter((line) => line.includes('Connection from: ')).length).toBe(2000)
        // 2001번째부터 429. x-forwarded-for 를 믿지 않는 설정이라 판정 주소는 소켓 주소이고, 기록 줄은 머리 글 그대로다.
        const blocked = await client.request('/', { headers: { 'x-forwarded-for': '10.1.1.1' } })
        expect(blocked.status).toBe(429)
        const lines = h.logs.filter((line) => line.includes('Connection from: '))
        expect(lines).toHaveLength(2001)
        expect(lines[2000].endsWith('Connection from: 10.1.1.1')).toBe(true)
    })

    it('잘못된 trustProxy 값이면 서버를 만들 때 TypeError', async () => {
        await expect(startHarness({ deps: { trustProxy: 'true' } })).rejects.toThrow('invalid IP address: true')
    })

    it('loopback 으로 믿는 설정에서는 로컬 소켓의 머리를 믿는다', async () => {
        const h = await start({ deps: { trustProxy: 'loopback' } })
        const client = await loggedInClient(h)
        await client.request('/', { headers: { 'x-forwarded-for': '203.0.113.9' } })
        expect((await sessionOf(h)).clientAddress()).toBe('203.0.113.9')
    })
})

describe('그 밖', () => {
    it('받지 않는 메서드는 405, 모르는 POST 경로는 404', async () => {
        const h = await start()
        const client = createClient(h)
        const put = await client.request('/', { method: 'PUT', body: 'x' })
        expect(put.status).toBe(405)
        expect((await client.json('/_/nothing', {})).status).toBe(404)
    })

    it('닫으면 연결을 모두 끝낸다', async () => {
        const h = await start()
        const client = await loggedInClient(h)
        await page(client)
        const events = await connectEvents(client)
        await events.next()
        expect(h.scheduler.everyCount()).toBe(2)
        await h.server.close()
        expect(h.scheduler.everyCount()).toBe(0)
        expect(await events.next()).toBeNull()
    })

    it('X-Forwarded-For 는 trustProxy 가 켜져 있을 때만 믿는다(횟수 제한의 주소)', async () => {
        const h = await start({ deps: { trustProxy: true } })
        await loggedInClient(h, 'pw1')
        const client = createClient(h)
        for (let i = 0; i < 8; i++) {
            await client.request('/_/login', { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1', 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=bad' })
        }
        // 설정 + 로그인(127.0.0.1) 으로 2번, 10.0.0.1 로 8번: 주소가 달라서 10.0.0.1 은 아직 한도 안
        const res = await client.request('/_/login', { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1', 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=bad' })
        expect(res.status).toBe(400)
        await client.request('/_/login', { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1', 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=bad' })
        const blocked = await client.request('/_/login', { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1', 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=bad' })
        expect(blocked.status).toBe(429)
        const other = await client.request('/_/login', { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.2', 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=bad' })
        expect(other.status).toBe(400)
    })

    it('disableAuth 가 켜지면 비밀번호 설정·로그인 없이 바로 앱 화면과 동작에 진입한다', async () => {
        const h = await start({ deps: { disableAuth: true } })
        expect(h.server.setupToken()).toBe('')
        expect(h.logs.some((line) => line.includes('No password is set'))).toBe(false)
        const client = createClient(h)
        const html = await page(client)
        expect(html).not.toContain('data-setup-required')
        expect(html).toContain('count 0')
        const actRes = await client.json('/_/act', { name: 'test#inc' })
        expect(actRes.status).toBe(200)
        expect(await page(client)).toContain('count 1')
    })
})
