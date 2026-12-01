// 서버를 실제로 띄우고(127.0.0.1) 진짜 jsdom 브라우저를 붙여 끝까지 확인한다.
// 차례: 처음 실행(설정 화면, 비밀번호 정하기) → 로그인 → 첫 문서를 jsdom 에 올리고 client JS 실행 → 이벤트 줄 연결(full) → 알림 → 알림 영역 주석 사이 → OK 단추
//   → 입력창(초점·입력값 유지) → 어긋난 단추 → 파일 끌어다 놓기(.risum, 카드 JSON) → 에셋 주소(바이트, Range, 로그인 없이 401) → 플러그인 → 끝내기(저장, 자식 프로세스) → 다시 띄우기.
// 임시 저장 폴더는 node_modules/.tmp/UA4/main/ 안에만 만들고 끝나면 지운다. 바깥 인터넷에는 요청하지 않는다(127.0.0.1 만 부른다).
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createFileBlobStore } from './adapters/storage/fileBlobStore'
import { MOBILE_BODY, MOBILE_BODY_ACTION } from './app/actions/Mobile/MobileBodyActions'
import { MOBILE_FOOTER } from './app/actions/Mobile/MobileFooterActions'
import { MOBILE_HEADER } from './app/actions/Mobile/MobileHeaderActions'
import { SETTINGS, SETTINGS_ACTION } from './app/actions/Setting/SettingsActions'
import { SIDEBAR, SIDEBAR_ACTION } from './app/actions/SideBars/SidebarActions'
import { CHAT_SCREEN } from './app/actions/ChatScreens/ChatScreenActions'
import { CHAT_ACTION } from './app/actions/ChatScreens/ChatActions'
import { ALERT_ACTION } from './app/session/alertCompActions'
import { DEFAULT_CHAT_ACTION } from './app/actions/ChatScreens/DefaultChatScreenActions'
import { WELCOME_RISU, WELCOME_RISU_ACTION } from './app/actions/Others/WelcomeRisuActions'
import { CHAR_CONFIG } from './app/actions/SideBars/CharConfig/charConfigState'
import { snapshotDatabase, withActionDatabaseCheck } from './app/session/actions'
import { encodeRisum } from './formats/module/moduleFile'
import { languageFor } from './shared/lang'
import type { Logger } from './ports/logger'
import { desktopClient } from './app/session/session.testkit'
import { readServerOptions, startServer } from './main'
import type { RunningServer } from './main'
import { CookieJar, openRealBrowser } from './web/realBrowser.testkit'
import type { RealBrowser } from './web/realBrowser.testkit'

// 저장 시점을 올린 횟수(저장기의 changes.markRoot 호출)를 센다. 원래 함수를 그대로 부르면서 세기만 한다.
const spy = vi.hoisted(() => ({ rootMarks: 0 }))
vi.mock('./app/persistence/dbSaver', async (importOriginal) => {
    const mod = await importOriginal<typeof import('./app/persistence/dbSaver')>()
    return {
        ...mod,
        createDbSaver: (deps: never) => {
            const saver = mod.createDbSaver(deps)
            return { ...saver, changes: { ...saver.changes, markRoot: () => { spy.rootMarks++; return saver.changes.markRoot() } } }
        },
    }
})

const root = path.resolve('.')
const tmpRoot = path.resolve('node_modules/.tmp/UA4/main')
const saveDir = path.join(tmpRoot, 'save')
// 화면을 이어 붙인 것(K3)을 확인하는 시험의 저장 폴더
const tmpK3 = path.resolve('node_modules/.tmp/K3/main')
const saveDirK3 = path.join(tmpK3, 'save')
const saveDirSide = path.join(tmpK3, 'side')
const cssFile = path.join(root, 'dist', 'client', 'styles.css')

const PASSWORD = 'ua4-test-password'
const SHOW_ALERT = 'src/main.test.ts#showAlert'
const SHOW_ALERT_SECOND = 'src/main.test.ts#showAlertSecond'
const SHOW_INPUT = 'src/main.test.ts#showInput'
const RESET_ALERT = 'src/main.test.ts#resetAlert'
const CLEAR_ALERT_AND_NOTIFY = 'src/main.test.ts#clearAlertAndNotify'
const SET_NAME = 'src/main.test.ts#setUserName'
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const NAME = 'ua4-saved-name'
// 알림 겹침 창의 영역(그 안에 AlertComp 의 영역이 들어간다). 알림이 없으면 주석 사이가 비어 있다.
const ALERT_REGION = 'App.svelte/alert'

const quiet: Logger = { debug() {}, info() {}, warn() {}, error() {} }

describe('readServerOptions', () => {
    const read = (env: Record<string, string | undefined>, argv: string[] = []) => readServerOptions(env as NodeJS.ProcessEnv, argv, quiet)

    // 원본: reference/server/node/server.cjs:5-7 (app.set('trust proxy', Number(v) || v))
    it('TRUST_PROXY: 숫자는 숫자로, 0 과 글은 글 그대로, 없으면 없음', () => {
        expect(read({ TRUST_PROXY: '2' }).trustProxy).toBe(2)
        expect(read({ TRUST_PROXY: '0' }).trustProxy).toBe('0')
        expect(read({ TRUST_PROXY: 'loopback' }).trustProxy).toBe('loopback')
        expect(read({ TRUST_PROXY: 'true' }).trustProxy).toBe('true')
        expect(read({ TRUST_PROXY: '10.0.0.0/8,127.0.0.1' }).trustProxy).toBe('10.0.0.0/8,127.0.0.1')
        expect(read({}).trustProxy).toBeUndefined()
        expect(read({ TRUST_PROXY: '' }).trustProxy).toBeUndefined()
    })

    it('실행 인자가 환경 변수보다 먼저이다', () => {
        expect(read({ TRUST_PROXY: '2' }, ['--trust-proxy', 'loopback']).trustProxy).toBe('loopback')
        expect(read({ PORT: '7000' }, ['--port=7100']).port).toBe(7100)
    })
})

function post(base: string, route: string, jar: CookieJar, body: string, contentType: string): Promise<Response> {
    return fetch(base + route, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': contentType, cookie: jar.header(), origin: base },
        body,
    }).then((res) => {
        jar.collect(res)
        return res
    })
}

// 이 프로세스의 자식 프로세스 번호들
function childPids(): number[] {
    if (process.platform === 'win32') {
        // 목록을 만드느라 띄운 wmic 자신도 이 프로세스의 자식이라 이름으로 뺀다
        const out = execFileSync('wmic', ['process', 'where', `ParentProcessId=${process.pid}`, 'get', 'Name,ProcessId', '/format:list'], { encoding: 'utf8' })
        return out.split(/\r?\n\s*\r?\n/).flatMap((block) => {
            const name = /Name=(.*)/.exec(block)?.[1]?.trim().toLowerCase()
            const pid = /ProcessId=(\d+)/.exec(block)?.[1]
            return pid !== undefined && name !== 'wmic.exe' ? [Number(pid)] : []
        })
    }
    const result = spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' })
    return result.stdout.split('\n').filter(Boolean).map(Number)
}

function isAlive(pid: number): boolean {
    try {
        process.kill(pid, 0)
        return true
    } catch {
        return false
    }
}

// 영역 표시 주석 쌍(<!--r:id--> … <!--/r:id-->) 사이의 노드들. 영역이 없으면 null.
function regionNodes(doc: Document, id: string): Node[] | null {
    const walker = doc.createTreeWalker(doc.getElementById('app')!, 128)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if ((node as Comment).data !== `r:${id}`) continue
        const found: Node[] = []
        for (let next = node.nextSibling; next; next = next.nextSibling) {
            if (next.nodeType === 8 && (next as Comment).data === `/r:${id}`) return found
            found.push(next)
        }
        return null
    }
    return null
}

function regionText(doc: Document, id: string): string {
    return (regionNodes(doc, id) ?? []).map((n) => n.textContent ?? '').join('')
}

function regionIsEmpty(doc: Document, id: string): boolean {
    const nodes = regionNodes(doc, id)
    return nodes !== null && nodes.every((n) => n.nodeType !== 1 && (n.textContent ?? '').trim() === '')
}

function clickButton(browser: RealBrowser, label: string): void {
    const button = Array.from(browser.doc.querySelectorAll('button')).find((b) => (b.textContent ?? '').trim() === label)
    if (!button) {
        throw new Error(`단추가 없다: ${label}`)
    }
    button.dispatchEvent(new browser.win.MouseEvent('click', { bubbles: true }))
}

function dropFile(browser: RealBrowser, name: string, bytes: Uint8Array): void {
    const event = new browser.win.Event('drop', { bubbles: true, cancelable: true })
    const file = new browser.win.File([bytes], name)
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [file] } })
    browser.doc.querySelector('main')!.dispatchEvent(event)
}

// 화면의 단추를 data-act 로 찾아 클릭 이벤트로 누른다. match 를 주면 단추의 data-args 를 풀어 맞는 것만 고른다.
function findAct(doc: Document, name: string, match?: (args: any) => boolean): HTMLElement | undefined {
    const found = Array.from(doc.querySelectorAll(`[data-act="${name}"]`)) as HTMLElement[]
    return found.find((el) => {
        if (!match) {
            return true
        }
        const raw = el.getAttribute('data-args')
        return match(raw ? JSON.parse(raw) : null)
    })
}

function clickAct(b: RealBrowser, name: string, match?: (args: any) => boolean): void {
    const el = findAct(b.doc, name, match)
    if (!el) {
        throw new Error(`단추가 없다: ${name}`)
    }
    el.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
}

async function clickWhenReady(b: RealBrowser, name: string, match?: (args: any) => boolean): Promise<void> {
    await b.waitFor(`단추가 나타남: ${name}`, () => findAct(b.doc, name, match) !== undefined)
    clickAct(b, name, match)
}

// 입력칸에 글을 넣고 입력 이벤트를 보낸다(화면의 입력 동작이 받는다)
async function typeInto(b: RealBrowser, selector: string, value: string): Promise<void> {
    await b.waitFor(`입력칸: ${selector}`, () => b.doc.querySelector(selector) !== null)
    const el = b.doc.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement
    el.value = value
    el.dispatchEvent(new b.win.Event('input', { bubbles: true }))
}

// 화면에 보이는 글(입력칸의 글은 뺀다)
function visibleText(doc: Document): string {
    const clone = doc.body.cloneNode(true) as HTMLElement
    clone.querySelectorAll('textarea, input, script, style').forEach((el) => el.remove())
    return clone.textContent ?? ''
}

// 이벤트 줄의 영역 갱신이 멈출 때까지 기다린다
async function settleRegions(b: RealBrowser): Promise<void> {
    let last = -1
    for (let i = 0; i < 40; i++) {
        const count = b.events.filter((e) => e.type === 'regions').length
        if (count === last) {
            return
        }
        last = count
        await sleep(150)
    }
}

// touchesDatabase: false 로 등록한 동작이 DB 를 고쳤을 때 그 동작 이름이 들어온다. 각 시험이 끝날 때 비어 있어야 한다.
const violations: string[] = []

async function startOnTemp(dir: string = saveDir, logger: Logger = quiet, legalConfigured = false): Promise<RunningServer> {
    const running = await startServer({ port: 0, host: '127.0.0.1', saveDir: dir, legalConfigured, logger, handleSignals: false })
    // 진짜 서버의 동작 등록부에 동작의 DB 깃발 확인을 덧씌운다. src/web/server.ts 는 요청마다 deps.actions.start 를 찾아 부르고,
    // deps.actions 는 main.ts 가 넘긴 app.actions 객체 그대로이므로 그 객체의 start 를 바꾸면 모든 요청이 이것을 지난다.
    const inner = { ...running.app.actions }
    running.app.actions.start = withActionDatabaseCheck(inner, {
        snapshot: () => snapshotDatabase(running.app.getDatabase()),
        onViolation: (name) => { violations.push(name) },
    }, quiet).start
    return running
}

describe('서버 띄우기', () => {
    let running: RunningServer | null = null
    let browser: RealBrowser | null = null

    beforeAll(async () => {
        await rm(tmpRoot, { recursive: true, force: true })
        await rm(tmpK3, { recursive: true, force: true })
        await mkdir(tmpRoot, { recursive: true })
        await mkdir(tmpK3, { recursive: true })
        // CSS 를 먼저 빌드한다(npm run build:css 와 같은 명령). 프로젝트 안의 dist/ 에만 쓴다.
        const tmp = path.join(root, 'node_modules', '.tmp')
        const build = spawnSync(process.execPath, [
            path.join(root, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'),
            '-i', 'client/styles.css', '-o', 'dist/client/styles.css', '--minify',
        ], { cwd: root, env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp }, encoding: 'utf8' })
        expect(build.status, build.stderr).toBe(0)
    }, 120_000)

    afterEach(() => {
        expect(violations).toEqual([])
    })

    afterAll(async () => {
        browser?.close()
        await running?.close().catch(() => undefined)
        await rm(tmpRoot, { recursive: true, force: true })
        await rm(tmpK3, { recursive: true, force: true })
    })

    it('처음 실행 → 로그인 → 브라우저 → 알림·입력창 → 파일 끌어다 놓기 → 에셋 → 플러그인 → 끝내기 → 다시 띄우기', async () => {
        expect(existsSync(cssFile)).toBe(true)
        const baselineChildren = new Set(childPids())
        running = await startOnTemp()
        const server = running
        const base = `http://127.0.0.1:${server.port}`

        // 시험용 동작
        let pendingInput: Promise<string> | null = null
        server.app.actions.register({
            name: SHOW_ALERT,
            run({ session }) {
                session.dialog.alertNormal('UA4 알림 내용')
            },
        })
        server.app.actions.register({
            name: SHOW_ALERT_SECOND,
            run({ session }) {
                session.dialog.alertNormal('UA4 두 번째 알림')
            },
        })
        server.app.actions.register({
            name: SHOW_INPUT,
            run({ session }) {
                // 답을 기다리는 Promise 는 잡아 둔다(동작은 기다리지 않고 끝낸다)
                pendingInput = session.dialog.alertInput('UA4 입력 안내')
            },
        })
        server.app.actions.register({
            name: RESET_ALERT,
            run({ session }) {
                // 알림 영역을 다시 그리게 한다: 같은 종류(input)로 다시 set 하되 글만 바꾼다
                session.stores.alertStore.set({ ...session.stores.alertStore.get(), msg: 'UA4 입력 안내(다시 그림)' })
            },
        })
        server.app.actions.register({
            name: CLEAR_ALERT_AND_NOTIFY,
            run({ session }) {
                // 한 번의 처리 안에서 알림(안쪽 영역)을 없애고 DB 바뀜(바깥 영역이 다시 그려진다)을 알린다
                session.stores.alertStore.set({ type: 'none', msg: '' })
                session.notifyDatabaseChanged()
            },
        })
        server.app.actions.register({
            name: SET_NAME,
            run() {
                server.app.getDatabase()!.username = NAME
            },
        })

        // 처음 실행: 비밀번호가 없으면 설정 화면
        const jar = new CookieJar()
        const first = await fetch(`${base}/`)
        expect(first.status).toBe(200)
        expect(await first.text()).toContain('setupToken')
        const token = server.setupToken()
        expect(token).not.toBe('')

        // 비밀번호 정하기 → 303. 로그인 정보는 원본과 같은 이름 그대로 저장 폴더에 놓인다.
        const setup = await post(base, '/_/setup', jar, new URLSearchParams({ setupToken: token, password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(setup.status).toBe(303)
        expect(server.setupToken()).toBe('')
        expect(existsSync(path.join(saveDir, '__password'))).toBe(true)

        // 로그인 전에는 앱 화면이 아니다
        const beforeLogin = await fetch(`${base}/`)
        expect(await beforeLogin.text()).not.toContain('class="flex bg-bg')

        // 로그인 → 쿠키
        const login = await post(base, '/_/login', jar, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(login.status).toBe(303)
        expect(jar.cookies.has('risu-auth')).toBe(true)
        expect(existsSync(path.join(saveDir, '__known_public_key_hashes.json'))).toBe(true)

        // 첫 문서를 jsdom 에 올리고 client JS 를 실행한다
        const b = await openRealBrowser({ base, jar })
        browser = b
        expect(b.doc.querySelector('main.flex.bg-bg')).not.toBeNull()
        const appElement = b.doc.getElementById('app')

        // 이벤트 줄 연결: 전체(full) 메시지가 온다
        await b.waitFor('이벤트 줄의 full 메시지', () => b.events.some((e) => e.type === 'regions' && (e.data as { full?: boolean }).full === true))
        expect(b.doc.getElementById('preloading')).toBeNull()
        expect(regionNodes(b.doc, ALERT_REGION)).not.toBeNull()
        expect(regionIsEmpty(b.doc, ALERT_REGION)).toBe(true)

        // 알림: 알림 영역 주석 사이에 글이 들어온다
        const act = (name: string) => b.fetch('/_/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, args: null, input: null }) })
        expect((await act(SHOW_ALERT)).status).toBe(200)
        await b.waitFor('알림 글', () => regionText(b.doc, ALERT_REGION).includes('UA4 알림 내용'))
        // OK 단추를 누르면 주석 사이가 비워진다. #app 요소는 그대로이다(통째로 바뀌지 않는다).
        clickButton(b, 'OK')
        await b.waitFor('알림이 비워짐', () => regionIsEmpty(b.doc, ALERT_REGION))
        expect(b.doc.getElementById('app')).toBe(appElement)

        // 어긋난 단추: 첫 알림의 OK 단추가 싣고 있던 번호로 보낸 요청이 두 번째 알림(같은 종류)이 뜬 뒤에 도착해도 두 번째 알림은 닫히지 않는다.
        expect((await act(SHOW_ALERT)).status).toBe(200)
        await b.waitFor('첫 알림 글', () => regionText(b.doc, ALERT_REGION).includes('UA4 알림 내용'))
        const firstOk = Array.from(b.doc.querySelectorAll('button')).find((el) => (el.textContent ?? '').trim() === 'OK')!
        const staleName = firstOk.getAttribute('data-act')!
        const staleArgs = JSON.parse(firstOk.getAttribute('data-args')!) as { for: string, n: number }
        expect(typeof staleArgs.n).toBe('number')
        expect((await act(SHOW_ALERT_SECOND)).status).toBe(200)
        await b.waitFor('두 번째 알림 글', () => regionText(b.doc, ALERT_REGION).includes('UA4 두 번째 알림'))
        const secondOk = Array.from(b.doc.querySelectorAll('button')).find((el) => (el.textContent ?? '').trim() === 'OK')!
        expect((JSON.parse(secondOk.getAttribute('data-args')!) as { n: number }).n).not.toBe(staleArgs.n)
        const stale = await b.fetch('/_/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: staleName, args: staleArgs, input: null }) })
        expect(stale.status).toBe(200)
        await sleep(300)
        expect(server.app.sessions.list()[0].stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'UA4 두 번째 알림' })
        expect(regionText(b.doc, ALERT_REGION)).toContain('UA4 두 번째 알림')
        clickButton(b, 'OK')
        await b.waitFor('알림이 비워짐(어긋난 단추 뒤)', () => regionIsEmpty(b.doc, ALERT_REGION))

        // 안쪽 영역(알림)이 바뀌어 보내진 뒤, 같은 처리에서 알림을 되돌리고 DB 바뀜을 알리면(바깥 영역이 다시 그려진다) 브라우저의 알림도 사라진다.
        expect((await act(SHOW_ALERT)).status).toBe(200)
        await b.waitFor('알림 글(다시)', () => regionText(b.doc, ALERT_REGION).includes('UA4 알림 내용'))
        expect((await act(CLEAR_ALERT_AND_NOTIFY)).status).toBe(200)
        expect(server.app.sessions.list()[0].stores.alertStore.get().type).toBe('none')
        await b.waitFor('알림 글이 사라짐', () => !regionText(b.doc, ALERT_REGION).includes('UA4 알림 내용'))
        expect(regionIsEmpty(b.doc, ALERT_REGION)).toBe(true)

        // 바뀐 것이 없을 때 DB 바뀜을 알려도 브라우저에 새 영역 메시지가 가지 않는다.
        await sleep(300)
        const messagesBefore = b.events.filter((e) => e.type === 'regions').length
        const seqBefore = Math.max(...b.events.filter((e) => e.type === 'regions').map((e) => (e.data as { seq: number }).seq))
        server.app.sessions.notifyDatabaseChanged()
        server.app.sessions.notifyDatabaseChanged()
        await sleep(500)
        expect(b.events.filter((e) => e.type === 'regions').length).toBe(messagesBefore)
        expect(Math.max(...b.events.filter((e) => e.type === 'regions').map((e) => (e.data as { seq: number }).seq))).toBe(seqBefore)

        // 입력창: 초점을 주고 값을 넣은 뒤 서버가 알림 영역을 다시 그려도 값과 초점이 남는다
        expect((await act(SHOW_INPUT)).status).toBe(200)
        await b.waitFor('입력창', () => b.doc.getElementById('alert-input') !== null)
        const inputBefore = b.doc.getElementById('alert-input') as HTMLInputElement
        inputBefore.focus()
        inputBefore.value = 'abc'
        inputBefore.dispatchEvent(new b.win.Event('input', { bubbles: true }))
        const regionEventsBefore = b.events.filter((e) => e.type === 'regions').length
        expect((await act(RESET_ALERT)).status).toBe(200)
        await b.waitFor('알림 영역을 다시 그린 글', () => regionText(b.doc, ALERT_REGION).includes('(다시 그림)'))
        expect(b.events.filter((e) => e.type === 'regions').length).toBeGreaterThan(regionEventsBefore)
        const inputAfter = b.doc.getElementById('alert-input') as HTMLInputElement
        expect(inputAfter.value).toBe('abc')
        expect(b.doc.activeElement).toBe(inputAfter)
        // OK → 기다리던 alertInput 이 'abc' 로 끝난다
        clickButton(b, 'OK')
        expect(await pendingInput!).toBe('abc')
        await b.waitFor('입력창이 비워짐', () => regionIsEmpty(b.doc, ALERT_REGION))

        // 파일 끌어다 놓기: .risum 은 모듈이 하나 늘고 성공 알림이 그려진다
        const modulesBefore = server.app.getDatabase()!.modules.length
        const risum = await encodeRisum({ name: 'UA4 Module', description: 'd', id: 'ua4-old-id', assets: [] } as never, { readImage: async () => null, compressImage: async (d) => d })
        dropFile(b, 'x.risum', risum)
        await b.waitFor('모듈이 하나 늘어남', () => server.app.getDatabase()!.modules.length === modulesBefore + 1)
        expect(server.app.getDatabase()!.modules[modulesBefore]).toMatchObject({ name: 'UA4 Module' })
        expect(server.app.getDatabase()!.modules[modulesBefore].id).not.toBe('ua4-old-id')
        await b.waitFor('모듈 가져오기 성공 알림', () => regionText(b.doc, ALERT_REGION).includes(server.app.getLanguage().successImport))
        clickButton(b, 'OK')
        await b.waitFor('알림이 비워짐', () => regionIsEmpty(b.doc, ALERT_REGION))
        // 최소 카드 JSON 은 캐릭터가 하나 늘고 성공 알림이 그려진다
        const db = () => server.app.getDatabase()!
        const before = db().characters.length
        const card = JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'UA4 Neo', description: 'd', first_mes: 'hi', extensions: {} } })
        dropFile(b, 'neo.json', new TextEncoder().encode(card))
        await b.waitFor('캐릭터가 하나 늘어남', () => db().characters.length === before + 1)
        expect(db().characters[before]).toMatchObject({ name: 'UA4 Neo' })
        await b.waitFor('가져오기 성공 알림', () => regionText(b.doc, ALERT_REGION).includes(server.app.getLanguage().importedCharacter))
        clickButton(b, 'OK')

        // 에셋: 저장 폴더의 assets/ 파일을 캐릭터 이미지로 두고 getFileSrc 주소로 받는다
        const assetBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3, 4, 5, 6, 7])
        await createFileBlobStore(saveDir).set('assets/ua4-test.png', assetBytes)
        db().characters[before].image = 'assets/ua4-test.png'
        const session = server.app.sessions.list()[0]
        const address = await server.app.services(session).getCharImage('assets/ua4-test.png', 'plain')
        expect(address).not.toBeNull()
        expect(address).not.toContain('data:')
        const whole = await b.fetch(address!)
        expect(whole.status).toBe(200)
        expect(new Uint8Array(await whole.arrayBuffer())).toEqual(assetBytes)
        const part = await b.fetch(address!, { headers: { range: 'bytes=2-5' } })
        expect(part.status).toBe(206)
        expect(new Uint8Array(await part.arrayBuffer())).toEqual(assetBytes.slice(2, 6))
        // 로그인 쿠키 없이는 401
        expect((await fetch(`${base}${address}`)).status).toBe(401)

        // 플러그인: API v3 최소 플러그인을 DB 에 넣고 다시 싣는다
        expect(server.app.pluginProcessCount()).toBe(0)
        db().plugins.push({
            name: 'ua4plugin', script: '//@name ua4plugin\n//@api 3.0\nRisuai.log("ua4 plugin")\n', arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true,
        })
        await server.app.reloadPlugins()
        await b.waitFor('플러그인 프로세스 1개', () => server.app.pluginProcessCount() === 1, 15_000)
        const pluginPids = childPids().filter((pid) => !baselineChildren.has(pid))
        expect(pluginPids.length).toBeGreaterThan(0)

        // DB 를 바꾸는 동작 → 저장되는지는 끝낸 뒤 다시 띄워 확인한다
        expect((await act(SET_NAME)).status).toBe(200)

        // 끝내기: 저장 파일이 생기고 플러그인 프로세스가 남지 않는다(운영체제 기준으로도)
        b.close()
        browser = null
        await server.close()
        running = null
        expect((await readdir(saveDir)).length).toBeGreaterThan(0)
        expect(server.app.pluginProcessCount()).toBe(0)
        await b.waitFor('플러그인 자식 프로세스가 끝남', () => pluginPids.every((pid) => !isAlive(pid)), 10_000)

        // 같은 저장 폴더로 다시 띄우면 바꾼 값이 읽힌다
        const again = await startOnTemp()
        running = again
        expect(again.app.getDatabase()!.username).toBe(NAME)
        expect(again.app.getDatabase()!.characters.some((c) => c.name === 'UA4 Neo')).toBe(true)
        expect(again.app.getDatabase()!.plugins.map((p) => p.name)).toContain('ua4plugin')
        await again.close()
        running = null
        expect(again.app.pluginProcessCount()).toBe(0)
        await b.waitFor('다시 띄운 뒤의 자식 프로세스가 끝남', () => childPids().every((pid) => baselineChildren.has(pid)), 10_000)
    }, 180_000)

    // ---- 화면을 이어 붙인 것(K3): 로그인 → 설정 창 → 메뉴를 하나씩 → 값 바꾸기 → 저장 시점 → 닫기, 모바일 뼈대 ----
    it('설정 창: 열기 → 메뉴를 하나씩 눌러 쪽이 그려짐 → 값 바꾸기(체크 칸, 고르기, 글 칸) → 저장 시점이 오름 → 닫기, 그리고 모바일 뼈대', async () => {
        const warns: string[] = []
        const errors: string[] = []
        const logger: Logger = {
            debug() {},
            info() {},
            warn: (...args) => { warns.push(args.map(String).join(' ')) },
            error: (...args) => { errors.push(args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')) },
        }
        running = await startOnTemp(saveDirK3, logger, true)
        const server = running
        const base = `http://127.0.0.1:${server.port}`
        const OPEN_SETTINGS = 'src/main.test.ts#openSettings'
        server.app.actions.register({ name: OPEN_SETTINGS, touchesDatabase: false, run({ session }) { session.stores.settingsOpen.set(true) } })

        const jar = new CookieJar()
        const setup = await post(base, '/_/setup', jar, new URLSearchParams({ setupToken: server.setupToken(), password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(setup.status).toBe(303)
        const login = await post(base, '/_/login', jar, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(login.status).toBe(303)
        const b = await openRealBrowser({ base, jar })
        browser = b
        await b.waitFor('이벤트 줄의 full 메시지', () => b.events.some((e) => e.type === 'regions' && (e.data as { full?: boolean }).full === true))
        const act = (name: string, args: unknown = null) => b.fetch('/_/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, args, input: null }) })
        const db = () => server.app.getDatabase()!
        const session = server.app.sessions.list()[0]

        // 화면이 조용해질 때까지 기다린다(영역 메시지가 한동안 더 오지 않는다)
        const settle = async (target: RealBrowser = b) => {
            let last = -1
            for (let i = 0; i < 40; i++) {
                const count = target.events.filter((e) => e.type === 'regions').length
                if (count === last) {
                    return
                }
                last = count
                await sleep(150)
            }
        }

        // 첫 설정이 끝난 DB 로 만든다(WelcomeRisu 는 아직 옮겨지지 않았다)
        db().didFirstSetup = true
        server.app.sessions.notifyDatabaseChanged()
        await settle()

        // 설정 창 열기
        expect((await act(OPEN_SETTINGS)).status).toBe(200)
        await b.waitFor('설정 창', () => regionNodes(b.doc, SETTINGS) !== null)
        await settle()
        const menuButtons = () => Array.from(b.doc.querySelectorAll(`button[data-act="${SETTINGS_ACTION.selectMenu}"]`)) as HTMLButtonElement[]
        const indexOf = (el: Element) => (JSON.parse(el.getAttribute('data-args')!) as { index: number }).index
        const indexes = menuButtons().map(indexOf)
        expect(indexes.length).toBeGreaterThan(5)

        // 메뉴를 하나씩 누른다. 쪽을 그리다 아직 옮겨지지 않은 컴포넌트를 만나면 그 영역이 안내 글로 바뀌고 기록(warn)에 남는다. 그 밖의 오류는 기록(error)에 남는다.
        const table: { menu: number, notMoved: string[] }[] = []
        const notMovedNames = (from: number) => warns.slice(from).map((w) => /아직 옮겨지지 않은 컴포넌트: (\S+)/.exec(w)?.[1] ?? w)
        const checkPane = async (index: number, warnMark: number, errorMark: number) => {
            await b.waitFor(`메뉴 ${index}`, () => session.stores.SettingsMenuIndex.get() === index)
            await settle()
            const pane = b.doc.querySelector('.rs-setting-cont-4')
            expect(pane, `메뉴 ${index} 의 쪽`).not.toBeNull()
            expect((pane!.textContent ?? '').trim().length, `메뉴 ${index} 의 쪽 글`).toBeGreaterThan(0)
            expect(errors.slice(errorMark), `메뉴 ${index} 를 그리는 중 오류`).toEqual([])
            table.push({ menu: index, notMoved: notMovedNames(warnMark) })
        }
        for (const index of indexes) {
            const warnMark = warns.length
            const errorMark = errors.length
            menuButtons().find((el) => indexOf(el) === index)!.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
            await checkPane(index, warnMark, errorMark)
        }
        // 메뉴 단추가 받지 않는 번호(5, 7, 8 전역 로어북, 9 전역 정규식)의 쪽은 다른 경로(창 안의 단추, 전역 설정)로 열린다.
        // 시험은 세션의 메뉴 번호를 직접 바꿔 그 쪽을 그리게 한다. 16 은 쪽이 아니라 쉬운 패널을 여는 단추이고, 77 은 후원자 목록(제외하는 기능)이라 쪽이 없다.
        for (const index of [5, 7, 8, 9]) {
            const warnMark = warns.length
            const errorMark = errors.length
            session.stores.SettingsMenuIndex.set(index)
            server.app.sessions.notifyDatabaseChanged()
            await checkPane(index, warnMark, errorMark)
        }
        // 13(프롬프트 쪽)은 메뉴 단추가 없고 봇 설정의 단추가 보낸다. 원본은 프롬프트 틀이 있을 때만 이 쪽으로 간다.
        db().promptTemplate = []
        {
            const warnMark = warns.length
            const errorMark = errors.length
            expect((await act(SETTINGS_ACTION.goPromptTemplate)).status).toBe(200)
            await checkPane(13, warnMark, errorMark)
        }
        console.log('[K3] 설정 쪽을 그리다 아직 옮겨지지 않은 컴포넌트를 만난 자리(메뉴 번호, 이름)\n' + table.map((r) => `${r.menu}\t${r.notMoved.length === 0 ? '-' : [...new Set(r.notMoved)].join(', ')}`).join('\n'))

        // 값 바꾸기: 표시 쪽(3)의 체크 칸, 고르기, 글 칸. 브라우저가 보낸 값이 서버 DB 에 들어가고 저장 시점이 오른다.
        menuButtons().find((el) => indexOf(el) === 3)!.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await b.waitFor('표시 쪽', () => session.stores.SettingsMenuIndex.get() === 3)
        await settle()
        // 이벤트마다 속성 이름이 다르다(data-args-change, data-args-input). 같은 id 의 칸을 찾는다.
        const control = (id: string, selector: string) => b.doc.querySelector(`${selector}[data-args-change*='"id":"${id}"'], ${selector}[data-args-input*='"id":"${id}"']`) as HTMLInputElement | HTMLSelectElement | null

        // 표시 쪽의 작은 메뉴(Theme, Size and Speed, Others)
        const openSubmenu = async (index: number) => {
            const el = b.doc.querySelector(`[data-act="lib/Setting/Pages/DisplaySettings.svelte#setSubmenu"][data-args='{"index":${index}}']`)
            expect(el, `표시 쪽의 작은 메뉴 ${index}`).not.toBeNull()
            el!.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
            await settle()
        }
        await openSubmenu(2)
        const marksBeforeCheck = spy.rootMarks
        const check = control('display.hideRealm', 'input[type="checkbox"]') as HTMLInputElement
        expect(check, '체크 칸').not.toBeNull()
        const hidden = Boolean(db().hideRealm)
        check.checked = !hidden
        check.dispatchEvent(new b.win.Event('change', { bubbles: true }))
        await b.waitFor('체크 칸 값이 DB 에 들어감', () => Boolean(db().hideRealm) === !hidden)
        await b.waitFor('체크 칸 뒤 저장 시점', () => spy.rootMarks > marksBeforeCheck)
        await settle()

        await openSubmenu(0)
        const marksBeforeSelect = spy.rootMarks
        const select = control('display.font', 'select') as HTMLSelectElement
        expect(select, '고르기').not.toBeNull()
        select.value = 'custom'
        select.dispatchEvent(new b.win.Event('change', { bubbles: true }))
        await b.waitFor('고르기 값이 DB 에 들어감', () => db().font === 'custom')
        await b.waitFor('고르기 뒤 저장 시점', () => spy.rootMarks > marksBeforeSelect)
        // 글꼴을 직접 고르면 글 칸이 나타난다(원본 SettingText 의 condition)
        await b.waitFor('글 칸', () => control('display.customFont', 'input[type="text"]') !== null)

        const marksBeforeText = spy.rootMarks
        const text = control('display.customFont', 'input[type="text"]') as HTMLInputElement
        text.value = 'K3 Font'
        text.dispatchEvent(new b.win.Event('input', { bubbles: true }))
        await b.waitFor('글 칸 값이 DB 에 들어감', () => db().customFont === 'K3 Font')
        await b.waitFor('글 칸 뒤 저장 시점', () => spy.rootMarks > marksBeforeText)
        expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '값을 바꾸는 중 그리기 오류').toEqual([])

        // 닫기
        expect((await act(SETTINGS_ACTION.closePane)).status).toBe(200)
        await b.waitFor('설정 창이 닫힘', () => !session.stores.settingsOpen.get())
        await settle()
        expect(regionNodes(b.doc, SETTINGS)).toBeNull()

        // 모바일 분기(화면 너비 800 이하 + betaMobileGUI): 뼈대(머리글, 본문, 바닥글)가 그려진다.
        // MobileGUI 는 원본처럼 한 번만 정한다: 크기만 바꿔서는 그대로이고, 브라우저가 다시 연결할 때(session.decideMobileGui) 지금 설정과 크기로 정한다.
        b.close()
        browser = null
        db().betaMobileGUI = true
        const jar2 = new CookieJar()
        await post(base, '/_/login', jar2, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        const phone = await openRealBrowser({ base, jar: jar2 })
        browser = phone
        await phone.waitFor('이벤트 줄의 full 메시지(모바일)', () => phone.events.some((e) => e.type === 'regions' && (e.data as { full?: boolean }).full === true))
        const phoneSession = server.app.sessions.list().find((s) => s.id !== session.id)!
        phone.win.innerWidth = 375
        phone.win.dispatchEvent(new phone.win.Event('resize'))
        await phone.waitFor('좁은 화면 크기가 서버에 알려짐', () => phoneSession.clientInfo().screenWidth === 375)
        await settle(phone)
        expect(phoneSession.stores.MobileGUI.get()).toBe(false)
        expect(regionNodes(phone.doc, MOBILE_HEADER)).toBeNull()
        phoneSession.decideMobileGui()
        expect(phoneSession.stores.MobileGUI.get()).toBe(true)
        await phone.waitFor('모바일 머리글', () => regionNodes(phone.doc, MOBILE_HEADER) !== null)
        await phone.waitFor('모바일 본문', () => regionNodes(phone.doc, MOBILE_BODY) !== null)
        await phone.waitFor('모바일 바닥글', () => regionNodes(phone.doc, MOBILE_FOOTER) !== null)
        console.log('[K3] 모바일 본문이 부른 아직 옮겨지지 않은 컴포넌트: ' + [...new Set(warns.map((w) => /아직 옮겨지지 않은 컴포넌트: (\S+) \(영역 (\S+)\)/.exec(w)).filter((m) => m && m[2].startsWith('lib/Mobile')).map((m) => m![1]))].join(', '))

        phone.close()
        browser = null
        await server.close()
        running = null
    }, 180_000)
    it('사이드바 동작과 캐릭터 설정: 실제 서버에서 캐릭터 고르기·캐릭터 탭이 동작하고, 캐릭터 설정의 이름 칸이 DB 에 반영된다', async () => {
        // 첫 화면의 채팅 화면(ChatScreen)은 아직 옮겨지지 않아, 캐릭터를 고른 뒤 본문 대신 그 안내 글이 나온다. 그 경고는 시험에서 허용한다.
        const errors: string[] = []
        const logger: Logger = {
            debug() {},
            info() {},
            warn() {},
            error: (...args) => { errors.push(args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')) },
        }
        running = await startOnTemp(saveDirSide, logger, true)
        const server = running
        const base = `http://127.0.0.1:${server.port}`
        const jar = new CookieJar()
        const setup = await post(base, '/_/setup', jar, new URLSearchParams({ setupToken: server.setupToken(), password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(setup.status).toBe(303)
        const login = await post(base, '/_/login', jar, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(login.status).toBe(303)
        const b = await openRealBrowser({ base, jar })
        browser = b
        await b.waitFor('이벤트 줄의 full 메시지', () => b.events.some((e) => e.type === 'regions' && (e.data as { full?: boolean }).full === true))
        const act = (name: string, args: unknown = null) => b.fetch('/_/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, args, input: null }) })
        const db = () => server.app.getDatabase()!
        const session = server.app.sessions.list()[0]
        const settle = async () => {
            let last = -1
            for (let i = 0; i < 40; i++) {
                const count = b.events.filter((e) => e.type === 'regions').length
                if (count === last) {
                    return
                }
                last = count
                await sleep(150)
            }
        }

        // 첫 설정이 끝난 DB 에 캐릭터 하나를 넣는다.
        db().didFirstSetup = true
        db().characters.push({
            type: 'character', name: 'Alice', firstMessage: 'Hello', desc: '', personality: '', scenario: '',
            chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1' }], chatFolders: [], chatPage: 0,
            chaId: 'side-char-1', image: '', emotionImages: [], bias: [], alternateGreetings: [], customscript: [], triggerscript: [],
            globalLore: [], additionalData: { creator: '', character_version: '' }, depth_prompt: { depth: 0, prompt: '' },
            exampleMessage: '', creatorNotes: '', systemPrompt: '', replaceGlobalNote: '', additionalText: '', defaultVariables: '',
            translatorNote: '', customModuleToggle: '', nickname: '', supaMemory: false,
        } as never)
        session.stores.MobileGUI.set(true)
        server.app.sessions.notifyDatabaseChanged()
        await settle()
        await b.waitFor('모바일 본문', () => regionNodes(b.doc, MOBILE_BODY) !== null)

        // 사이드바의 캐릭터 고르기(changeChar), 캐릭터 탭(showCharacter), 사이드바 열기(open) 동작이 등록돼 실제로 실행된다
        expect((await act(SIDEBAR_ACTION.open)).status).toBe(200)
        expect((await act(SIDEBAR_ACTION.changeChar, { index: 0 })).status).toBe(200)
        await b.waitFor('캐릭터를 고름', () => session.stores.selectedCharID.get() === 0)
        expect((await act(SIDEBAR_ACTION.showCharacter)).status).toBe(200)
        expect((await act(MOBILE_BODY_ACTION.setSideBar, { value: 2 })).status).toBe(200)
        await b.waitFor('캐릭터 설정이 열림', () => regionNodes(b.doc, CHAR_CONFIG) !== null)
        await settle()
        expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '캐릭터 설정을 그리는 중 오류').toEqual([])

        // 이름 칸을 고치면 DB 에 반영된다
        const nameInput = Array.from(b.doc.querySelectorAll('input')).find((i) => (i as HTMLInputElement).value === 'Alice') as HTMLInputElement | undefined
        expect(nameInput, '이름 칸').toBeDefined()
        nameInput!.value = 'Alice K3'
        nameInput!.dispatchEvent(new b.win.Event('input', { bubbles: true }))
        await b.waitFor('이름이 DB 에 들어감', () => db().characters[0].name === 'Alice K3')
        expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '이름을 바꾸는 중 오류').toEqual([])

        b.close()
        browser = null
        await server.close()
        running = null
    }, 180_000)
})

// 첫 화면 흐름(실제 서버): 약관 → 처음 설정 → 첫 화면(사이드바, 채팅 화면) → 캐릭터를 고르고 채팅 화면이 그려진다. 오류 없이 그려져야 한다.
// 옮겨지지 않은 자리는 안내 글로 바뀌어 기록(warn)에 남는다. 그 이름만 허용한다.
describe('첫 화면 흐름(실제 서버)', () => {
    const firstRoot = path.resolve('node_modules/.tmp/L1/main')
    const dirLegal = path.join(firstRoot, 'legal')
    const dirFirst = path.join(firstRoot, 'first')

    afterAll(async () => {
        await rm(firstRoot, { recursive: true, force: true })
    })

    async function openFresh(dir: string, legal: boolean) {
        await rm(dir, { recursive: true, force: true })
        await mkdir(dir, { recursive: true })
        const errors: string[] = []
        const warns: string[] = []
        const logger: Logger = {
            debug() {},
            info() {},
            warn: (...args) => { warns.push(args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ')) },
            error: (...args) => { errors.push(args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')) },
        }
        const server = await startOnTemp(dir, logger, legal)
        const base = `http://127.0.0.1:${server.port}`
        const jar = new CookieJar()
        const setup = await post(base, '/_/setup', jar, new URLSearchParams({ setupToken: server.setupToken(), password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(setup.status).toBe(303)
        const login = await post(base, '/_/login', jar, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(login.status).toBe(303)
        const b = await openRealBrowser({ base, jar })
        return { server, b, errors, warns, base, jar }
    }

    it('약관 설정이 없으면 약관 화면이 그려진다', async () => {
        const { server, b, errors } = await openFresh(dirLegal, false)
        try {
            await b.waitFor('약관 화면', () => b.doc.body.textContent?.includes('Legal documents not configured') === true)
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '약관 화면 오류').toEqual([])
        } finally {
            b.close()
            await server.close()
        }
    }, 120_000)

    it('새 서버: 처음 설정을 끝까지 누르면 첫 화면(사이드바, 채팅 화면)이 오류 없이 그려지고, 캐릭터를 고르면 채팅 화면이 DOM 에 나온다', async () => {
        const { server, b, errors, warns, base, jar } = await openFresh(dirFirst, true)
        // 빈 저장 파일을 처음 읽을 때 나는 'Error processing block preset' 기록은 서버를 띄울 때 나고(빈 DB 의 preset 블록), 화면과 무관하다. 그 뒤부터 본다.
        const startupErrors = errors.length
        let current = b
        try {
            // 처음 설정 화면이 그려진다
            await current.waitFor('처음 설정 화면', () => regionNodes(current.doc, 'lib/Others/WelcomeRisu.svelte') !== null)
            // 단계를 끝까지 누른다. 단추와 입력칸은 화면에서 찾아 클릭·입력 이벤트로 다룬다:
            // 언어(한국어) → 이름 → 안내(두 번째 선택 1) → 제공자(horde: 10 단계로 간다) → 설정 적용(1초 뒤)
            // 처음 단계는 브라우저 언어로 정해진다(쓸 수 있는 언어면 이름 단계부터). 언어 고르기 단계(0)는 이 시험의 브라우저 언어로는 나오지 않으므로,
            // 세션의 화면 상태 step 을 0 으로 두어 언어 고르기 화면을 연다(화면은 그 상태를 다시 그린다).
            server.app.sessions.list()[0].local.store<number>(WELCOME_RISU, 'step', () => 0).set(0)
            await clickWhenReady(current, WELCOME_RISU_ACTION.selectLanguage, (a) => a?.code === 'ko')
            // 언어를 고른 뒤 다음 단계의 글이 그 언어로 바뀐다(언어 표는 DB 의 language 로 읽는다)
            await current.waitFor('다음 단계 글이 한국어', () => visibleText(current.doc).includes(languageFor('ko').setup.welcomeContinue))
            await typeInto(current, `[data-act-input="${WELCOME_RISU_ACTION.setInput}"]`, 'Tester')
            await settleRegions(current)
            await clickWhenReady(current, WELCOME_RISU_ACTION.send)
            await clickWhenReady(current, WELCOME_RISU_ACTION.chooseSetupMessage, (a) => a?.option === 1)
            await clickWhenReady(current, WELCOME_RISU_ACTION.chooseProvider, (a) => a?.provider === 'horde')
            await current.waitFor('처음 설정이 끝남', () => server.app.getDatabase()?.didFirstSetup === true, 10_000)
            // 첫 화면: 가져온 캐릭터 목록(MainMenu)이 오류와 notMoved 없이 그려진다
            await current.waitFor('첫 화면(MainMenu)', () => regionNodes(current.doc, 'lib/UI/MainMenu.svelte') !== null)
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '첫 화면을 그리는 중 오류').toEqual([])
            const notMoved = warns.filter((w) => w.startsWith('[화면] 아직 옮겨지지 않은 컴포넌트'))
            expect(notMoved).toEqual([])

            // 캐릭터 하나를 넣고 첫 화면의 캐릭터 링크(/chat/first-char-1)를 클릭해 채팅으로 들어간다
            const session = server.app.sessions.list()[0]
            const db = server.app.getDatabase()!
            db.characters.push({
                type: 'character', name: 'Alice', firstMessage: 'Hello', desc: '', personality: '', scenario: '',
                chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1' }], chatFolders: [], chatPage: 0,
                chaId: 'first-char-1', image: '', emotionImages: [], bias: [], alternateGreetings: [], customscript: [], triggerscript: [],
                globalLore: [], additionalData: { creator: '', character_version: '' }, depth_prompt: { depth: 0, prompt: '' },
                exampleMessage: '', creatorNotes: '', systemPrompt: '', replaceGlobalNote: '', additionalText: '', defaultVariables: '',
                translatorNote: '', customModuleToggle: '', nickname: '', supaMemory: false,
            } as never)
            db.characterOrder.push('first-char-1')
            server.app.sessions.notifyDatabaseChanged()
            await current.waitFor('첫 화면에 캐릭터 링크', () => current.doc.querySelector('a[data-nav][href="/chat/first-char-1"]') !== null)
            const charLink = current.doc.querySelector('a[data-nav][href="/chat/first-char-1"]') as HTMLElement
            charLink.dispatchEvent(new current.win.MouseEvent('click', { bubbles: true, cancelable: true }))
            await current.waitFor('캐릭터가 골라짐', () => session.stores.selectedCharID.get() === 0)
            // 채팅 화면과 좌측 사이드바가 그려진다: 입력칸과 보내기 단추가 DOM 에 있다
            await current.waitFor('사이드바 영역', () => regionNodes(current.doc, SIDEBAR) !== null)
            await current.waitFor('채팅 입력칸', () => current.doc.querySelector('.default-chat-screen textarea') !== null)
            await current.waitFor('보내기 단추', () => current.doc.querySelector(`[data-act="${DEFAULT_CHAT_ACTION.send}"]`) !== null)
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '채팅 화면을 그리는 중 오류').toEqual([])
            expect(errors.slice(startupErrors).filter((e) => e.includes('Error processing block preset')), '채팅 화면을 그리는 동안의 저장 파일 읽기 오류').toEqual([])
        } finally {
            current.close()
            await server.close()
        }
    }, 180_000)
})

// 가짜 AI 서버(OpenAI 호환 채팅 응답). 요청이 올 때 fake.next 의 응답을 보낸다.
// hold 가 참이면 첫 조각만 보내고 releaseHeld() 를 부를 때까지 붙잡는다(화면에 중간 글이 나오는지 보려고).
interface FakeAiReply { chunks: string[], stream: boolean, hold: boolean }
interface FakeAi {
    port: number
    requests: Array<{ body: any, authorization: string | undefined }>
    next: FakeAiReply
    releaseHeld(): void
    isHolding(): boolean
    close(): Promise<void>
}

function readAllText(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
        const parts: Buffer[] = []
        req.on('data', (chunk: Buffer) => parts.push(chunk))
        req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
        req.on('error', reject)
    })
}

async function startFakeAi(): Promise<FakeAi> {
    const requests: FakeAi['requests'] = []
    let held: (() => void) | null = null
    const httpServer = createServer(async (req, res) => {
        const body = JSON.parse(await readAllText(req))
        const plan = fake.next
        requests.push({ body, authorization: req.headers.authorization })
        if (!plan.stream) {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ id: 'fake-1', object: 'chat.completion', created: 1, model: 'fake-model', choices: [{ index: 0, message: { role: 'assistant', content: plan.chunks.join('') }, finish_reason: 'stop' }] }))
            return
        }
        const frame = (content: string | null, finish: string | null) => `data: ${JSON.stringify({ id: 'fake-1', object: 'chat.completion.chunk', created: 1, model: 'fake-model', choices: [{ index: 0, delta: content === null ? {} : { content }, finish_reason: finish }] })}\n\n`
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        const [first, ...rest] = plan.chunks
        res.write(frame(first, null))
        if (plan.hold) {
            await new Promise<void>((resolve) => { held = resolve })
        }
        for (const chunk of rest) {
            res.write(frame(chunk, null))
        }
        res.write(frame(null, 'stop'))
        res.write('data: [DONE]\n\n')
        res.end()
    })
    const fake: FakeAi = {
        port: 0,
        requests,
        next: { chunks: ['fake reply'], stream: true, hold: false },
        releaseHeld() {
            const release = held
            held = null
            release?.()
        },
        isHolding: () => held !== null,
        close: () => new Promise<void>((resolve) => {
            fake.releaseHeld()
            httpServer.closeAllConnections()
            httpServer.close(() => resolve())
        }),
    }
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()))
    fake.port = (httpServer.address() as { port: number }).port
    return fake
}

async function waitUntil(what: string, condition: () => boolean, timeoutMs = 10_000): Promise<void> {
    const started = Date.now()
    while (!condition()) {
        if (Date.now() - started > timeoutMs) {
            throw new Error(`기다리던 것이 오지 않았다: ${what}`)
        }
        await sleep(20)
    }
}

const FAKE_KEY = 'fake-test-key'
const CHAR_DESC = 'Alice is a fixture character MARKER-7731.'

function fixtureChar(chaId: string, extra: Record<string, unknown> = {}) {
    return {
        type: 'character', name: 'Alice', firstMessage: 'Greeting', desc: CHAR_DESC, personality: '', scenario: '',
        chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1' }], chatFolders: [], chatPage: 0,
        chaId, image: '', emotionImages: [], bias: [], alternateGreetings: [], customscript: [], triggerscript: [],
        globalLore: [], additionalData: { creator: '', character_version: '' }, depth_prompt: { depth: 0, prompt: '' },
        exampleMessage: '', creatorNotes: '', systemPrompt: '', replaceGlobalNote: '', additionalText: '', defaultVariables: '',
        translatorNote: '', customModuleToggle: '', nickname: '', supaMemory: false,
        ...extra,
    }
}

describe('채팅 한 번을 실제 서버에서 끝까지(가짜 AI 서버)', () => {
    const chatRoot = path.resolve('node_modules/.tmp/M2/chat')
    const USER_TEXT = 'hello fake ai'

    afterAll(async () => {
        await rm(chatRoot, { recursive: true, force: true })
    })

    // 저장 폴더를 새로 만들고 로그인한 서버를 띄운다. 가짜 AI 서버의 주소와 모델 설정을 DB 에 넣고, 캐릭터 하나를 넣는다.
    // 설정 값은 화면 설정에서 넣을 수 있는 것과 같다: 모델 'reverse_proxy'(사용자 지정 API), 요청 주소, 키, 요청 모델 이름, 스트리밍 칸.
    async function startChatServer(name: string, errors: string[], fake: FakeAi, useStreaming: boolean) {
        const dir = path.join(chatRoot, name)
        await rm(dir, { recursive: true, force: true })
        await mkdir(dir, { recursive: true })
        const logger: Logger = {
            debug() {},
            info() {},
            warn() {},
            error: (...args) => { errors.push(args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')) },
        }
        const server = await startOnTemp(dir, logger, true)
        const base = `http://127.0.0.1:${server.port}`
        const jar = new CookieJar()
        const setup = await post(base, '/_/setup', jar, new URLSearchParams({ setupToken: server.setupToken(), password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(setup.status).toBe(303)
        const login = await post(base, '/_/login', jar, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(login.status).toBe(303)
        const db = server.app.getDatabase()!
        db.didFirstSetup = true
        db.aiModel = 'reverse_proxy'
        db.forceReplaceUrl = `http://127.0.0.1:${fake.port}/v1/chat/completions`
        db.proxyKey = FAKE_KEY
        db.customProxyRequestModel = 'fake-model'
        db.useStreaming = useStreaming
        db.characters.push(fixtureChar('chat-char-1') as never)
        db.characterOrder.push('chat-char-1')
        return { server, base, jar }
    }

    // 첫 화면의 캐릭터 카드 링크(/chat/...)를 클릭해 고르고, 채팅 입력칸이 나타날 때까지 기다린다
    async function pickCharacter(b: RealBrowser, session: { stores: { selectedCharID: { get(): number } } }) {
        await b.waitFor('첫 화면 캐릭터 링크', () => b.doc.querySelector('a[data-nav][href^="/chat/"]') !== null)
        const link = b.doc.querySelector('a[data-nav][href^="/chat/"]') as HTMLElement
        link.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true, cancelable: true }))
        await b.waitFor('캐릭터가 골라짐', () => session.stores.selectedCharID.get() === 0)
        await b.waitFor('채팅 입력칸', () => b.doc.querySelector('.default-chat-screen textarea') !== null)
    }

    it('보내기: 클릭으로 캐릭터를 고르고 글을 보내면 사용자 글과 스트리밍 도중의 글이 보이고, 끝난 뒤 AI 메시지가 화면과 DB 에 있다. 요청 본문에는 글과 캐릭터 설명이 든다. 다시 만들기와 지우기도 DB 를 바꾼다', async () => {
        const errors: string[] = []
        const fake = await startFakeAi()
        const { server, base, jar } = await startChatServer('flow', errors, fake, true)
        const b = await openRealBrowser({ base, jar })
        try {
            const session = server.app.sessions.list()[0]
            const chat = () => server.app.getDatabase()!.characters[0].chats[0].message
            await pickCharacter(b, session)
            await typeInto(b, '.default-chat-screen textarea', USER_TEXT)
            await settleRegions(b)
            fake.next = { chunks: ['Partial re', 'ply ALPHA ', 'BRAVO.'], stream: true, hold: true }
            clickAct(b, DEFAULT_CHAT_ACTION.send)
            await b.waitFor('사용자 글이 화면에 나온다', () => visibleText(b.doc).includes(USER_TEXT))
            await b.waitFor('스트리밍 도중의 글이 화면에 나온다', () => visibleText(b.doc).includes('Partial re'))
            expect(visibleText(b.doc), '끝나기 전에 끝 조각이 나오면 안 된다').not.toContain('BRAVO.')
            await b.waitFor('요청이 서버에서 붙잡혀 있다', () => fake.isHolding())
            fake.releaseHeld()
            await b.waitFor('끝난 AI 메시지가 화면에 나온다', () => visibleText(b.doc).includes('Partial reply ALPHA BRAVO.'))
            await waitUntil('끝난 AI 메시지가 DB 에 있다', () => chat().length === 2)
            expect(chat().map((m) => [m.role, m.data])).toEqual([['user', USER_TEXT], ['char', 'Partial reply ALPHA BRAVO.']])
            // 요청 본문: 사용자 글과 캐릭터 설명이 들어 있고, 키는 설정의 키다
            expect(fake.requests.length).toBe(1)
            const sent = JSON.stringify(fake.requests[0].body)
            expect(sent, '요청 본문의 사용자 글').toContain(USER_TEXT)
            expect(sent, '요청 본문의 캐릭터 설명').toContain('MARKER-7731')
            expect(fake.requests[0].authorization).toBe(`Bearer ${FAKE_KEY}`)
            // 다시 만들기: 마지막 AI 메시지가 새 응답으로 바뀌고, 메시지 수는 그대로다
            fake.next = { chunks: ['Second ', 'reply CHARLIE.'], stream: true, hold: false }
            clickAct(b, DEFAULT_CHAT_ACTION.reroll)
            await waitUntil('다시 만든 AI 메시지가 DB 에 있다', () => chat().at(-1)?.data === 'Second reply CHARLIE.')
            expect(fake.requests.length).toBe(2)
            expect(chat().length).toBe(2)
            await b.waitFor('다시 만든 글이 화면에 나온다', () => visibleText(b.doc).includes('Second reply CHARLIE.'))
            // 지우기: 첫 메시지(사용자 글)를 지우면 DB 에서 하나 줄고, 남은 것은 AI 메시지다
            clickAct(b, CHAT_ACTION.removeMessage, (a) => a?.idx === 0 && a?.rec === false)
            // 지우기 전에 묻는다(원본 askRemoval): 알림창의 YES 를 누른다
            await clickWhenReady(b, ALERT_ACTION.answer, (a) => a?.msg === 'yes')
            await waitUntil('메시지가 하나 지워졌다', () => chat().length === 1)
            expect(chat()[0].role).toBe('char')
            await b.waitFor('지운 글이 화면에서 사라졌다', () => !visibleText(b.doc).includes(USER_TEXT))
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '채팅 중 화면 오류').toEqual([])
        } finally {
            b.close()
            await server.close()
            await fake.close()
        }
    }, 180_000)

    it('브라우저가 죽어도 끝까지: 보내기 직후 연결을 끊어도 서버가 AI 메시지를 DB 에 쓰고, 다시 연결하면 화면에 나온다', async () => {
        const errors: string[] = []
        const fake = await startFakeAi()
        const { server, base, jar } = await startChatServer('disconnect', errors, fake, true)
        let b = await openRealBrowser({ base, jar })
        let again: RealBrowser | null = null
        try {
            const session = server.app.sessions.list()[0]
            await pickCharacter(b, session)
            await typeInto(b, '.default-chat-screen textarea', 'disconnect request ZULU')
            await settleRegions(b)
            fake.next = { chunks: ['Held ', 'reply ECHO.'], stream: true, hold: true }
            clickAct(b, DEFAULT_CHAT_ACTION.send)
            await b.waitFor('요청이 서버에서 붙잡혀 있다', () => fake.isHolding())
            // 보내기 직후 브라우저를 끊는다(이벤트 줄과 화면이 끊긴다). 서버의 요청은 그대로 돈다.
            const chatPath = b.win.location.pathname
            expect(chatPath).toMatch(/^\/chat\//)
            b.close()
            fake.releaseHeld()
            const chat = () => server.app.getDatabase()!.characters[0].chats[0].message
            await waitUntil('끊긴 뒤에도 AI 메시지가 DB 에 쓰였다', () => chat().length === 2 && chat()[1].data === 'Held reply ECHO.')
            again = await openRealBrowser({ base, jar, path: chatPath })
            const reopened = again
            await reopened.waitFor('다시 연결한 채팅 입력칸', () => reopened.doc.querySelector('.default-chat-screen textarea') !== null)
            await reopened.waitFor('다시 연결하면 AI 메시지가 화면에 나온다', () => visibleText(reopened.doc).includes('Held reply ECHO.'))
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '다시 연결한 화면 오류').toEqual([])
        } finally {
            b.close()
            again?.close()
            await server.close()
            await fake.close()
        }
    }, 180_000)

    it('복사 단추: 클릭하면 메시지 글이 브라우저의 클립보드 쓰기로 가고, 끝나면 복사됨 알림이 뜬다', async () => {
        const errors: string[] = []
        const fake = await startFakeAi()
        const { server, base, jar } = await startChatServer('copy', errors, fake, false)
        const COPY_TEXT = 'copy target COPPER'
        const db = server.app.getDatabase()!
        db.useChatCopy = true
        db.characters[0].chats[0].message.push({ role: 'char', data: COPY_TEXT } as never)
        const b = await openRealBrowser({ base, jar })
        try {
            // jsdom 에는 클립보드가 없으니 브라우저의 navigator.clipboard 를 기록하는 것으로 바꾼다(원본 navigator.clipboard.writeText 자리)
            const written: string[] = []
            Object.defineProperty(b.win.navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { written.push(text) } } })
            const session = server.app.sessions.list()[0]
            await pickCharacter(b, session)
            await b.waitFor('복사 단추가 나온다', () => findAct(b.doc, CHAT_ACTION.copyMessage, (a) => a?.idx === 0) !== undefined)
            clickAct(b, CHAT_ACTION.copyMessage, (a) => a?.idx === 0)
            await waitUntil('클립보드 쓰기 명령이 브라우저로 갔다', () => written.length === 1)
            expect(written[0], '클립보드에 쓴 글에 메시지 글이 든다').toContain(COPY_TEXT)
            // 알림 글은 DB 의 언어 표를 따른다(원본 getLanguage 와 같다)
            await b.waitFor('복사됨 알림이 뜬다', () => visibleText(b.doc).includes(languageFor(db.language).copied))
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '복사 중 화면 오류').toEqual([])
        } finally {
            b.close()
            await server.close()
            await fake.close()
        }
    }, 120_000)

    it('스트리밍이 꺼진 설정: 응답을 한꺼번에 받아 AI 메시지가 화면과 DB 에 있다', async () => {
        const errors: string[] = []
        const fake = await startFakeAi()
        const { server, base, jar } = await startChatServer('nonstream', errors, fake, false)
        const b = await openRealBrowser({ base, jar })
        try {
            const session = server.app.sessions.list()[0]
            await pickCharacter(b, session)
            await typeInto(b, '.default-chat-screen textarea', 'plain request FOXTROT')
            await settleRegions(b)
            fake.next = { chunks: ['Plain ', 'reply FOXTROT.'], stream: false, hold: false }
            clickAct(b, DEFAULT_CHAT_ACTION.send)
            await b.waitFor('AI 메시지가 화면에 나온다', () => visibleText(b.doc).includes('Plain reply FOXTROT.'))
            const chat = () => server.app.getDatabase()!.characters[0].chats[0].message
            await waitUntil('AI 메시지가 DB 에 있다', () => chat().length === 2)
            expect(chat()[1].data).toBe('Plain reply FOXTROT.')
            expect(fake.requests[0].body.stream ?? false).toBe(false)
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '화면 오류').toEqual([])
        } finally {
            b.close()
            await server.close()
            await fake.close()
        }
    }, 120_000)

    it('화면을 열 때 캐릭터 설정 open 이 DB 를 고치면(TTS 기본값) 저장 시점이 오르고 알려진다. 고치지 않으면 다시 열어도 저장이 돌지 않는다', async () => {
        const errors: string[] = []
        const dir = path.join(chatRoot, 'pageload')
        await rm(dir, { recursive: true, force: true })
        await mkdir(dir, { recursive: true })
        const logger: Logger = { debug() {}, info() {}, warn() {}, error: (...args) => { errors.push(args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')) } }
        const server = await startOnTemp(dir, logger, true)
        const base = `http://127.0.0.1:${server.port}`
        const jar = new CookieJar()
        const setup = await post(base, '/_/setup', jar, new URLSearchParams({ setupToken: server.setupToken(), password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(setup.status).toBe(303)
        const login = await post(base, '/_/login', jar, new URLSearchParams({ password: PASSWORD }).toString(), 'application/x-www-form-urlencoded')
        expect(login.status).toBe(303)
        const db = server.app.getDatabase()!
        db.didFirstSetup = true
        // TTS 기본값이 없는 캐릭터(openai 음성을 골랐지만 설정 값이 아직 없다)
        db.characters.push(fixtureChar('tts-char-1', { ttsMode: 'openai' }) as never)
        db.characterOrder.push('tts-char-1')
        let b = await openRealBrowser({ base, jar })
        try {
            const session = server.app.sessions.list()[0]
            // 캐릭터를 고르고 캐릭터 탭(botMakerMode)을 켜 두면 캐릭터 설정이 그려지는 상태다
            session.stores.selectedCharID.set(0)
            session.stores.botMakerMode.set(true)
            b.close()
            // 캐릭터 채팅 주소(/chat/tts-char-1)로 다시 열면 페이지를 불러오면서 사이드바와 캐릭터 설정의 open 이 돈다
            const notify = vi.spyOn(server.app.sessions, 'notifyDatabaseChanged')
            const before = spy.rootMarks
            b = await openRealBrowser({ base, jar, path: '/chat/tts-char-1' })
            const ttsConfigOf = () => (server.app.getDatabase()!.characters[0] as { oaiTTSConfig?: unknown }).oaiTTSConfig
            await waitUntil('TTS 기본값이 DB 에 생겼다', () => ttsConfigOf() !== undefined)
            await waitUntil('저장 시점이 올랐다', () => spy.rootMarks > before)
            expect(notify.mock.calls.length, '다른 세션에 알렸다').toBeGreaterThan(0)
            const after = spy.rootMarks
            const notifiedBefore = notify.mock.calls.length
            b.close()
            // 이미 기본값이 있으므로 다시 열어도 DB 는 바뀌지 않는다
            b = await openRealBrowser({ base, jar, path: '/chat/tts-char-1' })
            await sleep(400)
            expect(spy.rootMarks, '고치지 않았는데 저장이 돌았다').toBe(after)
            expect(notify.mock.calls.length, '고치지 않았는데 알렸다').toBe(notifiedBefore)
            expect(errors.filter((e) => e.startsWith('화면을 그리다 오류')), '화면 오류').toEqual([])
        } finally {
            b.close()
            await server.close()
        }
    }, 120_000)
})

// 사용자 글 정화가 실제 조립(startServer → createApp → 세션 렌더러)에서 화면 규약 속성을 지우는지 본다.
// data-act·data-portal 이 남지 않아야 사용자 글이 서버 동작이나 옮겨 그리기를 흉내 낼 수 없다.
describe('사용자 글 정화(실제 조립 경로)', () => {
    const dir = path.resolve('node_modules/.tmp/H1/main')

    it('본문 렌더와 같은 렌더러가 data-act·data-portal 을 지운다', async () => {
        await rm(dir, { recursive: true, force: true })
        const running = await startServer({ port: 0, saveDir: path.join(dir, 'save'), legalConfigured: true, logger: quiet, handleSignals: false })
        try {
            const session = running.app.sessions.create(desktopClient)
            const services = running.app.services(session)
            const html = await services.parseMarkdown('<div data-act="x" data-portal="y" class="keep">안녕</div>')
            expect(html).toContain('안녕')
            expect(html).not.toContain('data-act')
            expect(html).not.toContain('data-portal')
            // 화면 규약이 아닌 속성은 그대로 둔다(class 는 원본 규칙대로 x-risu- 를 붙인다: reference/src/ts/parser/parser.svelte.ts:94-97)
            expect(html).toContain('class="x-risu-keep"')
        } finally {
            await running.close()
            await rm(dir, { recursive: true, force: true })
        }
    }, 120_000)

    it('채팅 화면 서비스가 연결돼 있고, parseHtmlBody 는 원본 DOMParser 의 body 와 같은 요소 구조를 낸다', async () => {
        await rm(dir, { recursive: true, force: true })
        const running = await startServer({ port: 0, saveDir: path.join(dir, 'save'), legalConfigured: true, logger: quiet, handleSignals: false })
        try {
            const session = running.app.sessions.create(desktopClient)
            const services = running.app.services(session)
            expect(typeof services.risuChatParser).toBe('function')
            expect(typeof services.getInlayAsset).toBe('function')
            expect(await services.getInlayAsset('no-such-inlay')).toBeNull()
            // 원본: new DOMParser().parseFromString('<p>a</p><img src="x">', 'text/html').body
            const body = services.parseHtmlBody('<p>a</p><img src="x">')
            expect(body.nodeName).toBe('BODY')
            expect(body.childNodes.length).toBe(2)
            expect(body.innerHTML).toBe('<p>a</p><img src="x">')
            expect(body.querySelector('img')?.getAttribute('src')).toBe('x')
        } finally {
            await running.close()
            await rm(dir, { recursive: true, force: true })
        }
    }, 120_000)
})

describe('정적 파일: 그림 없는 캐릭터의 기본 그림', () => {
    const staticRoot = path.resolve('node_modules/.tmp/N1/static')

    afterAll(async () => {
        await rm(staticRoot, { recursive: true, force: true })
    })

    it('로그인 없이도 /none.webp 가 200, image/webp 로 내려가고 바이트가 resources/none.webp 와 같다', async () => {
        await rm(staticRoot, { recursive: true, force: true })
        const running = await startServer({ port: 0, host: '127.0.0.1', saveDir: path.join(staticRoot, 'save'), legalConfigured: true, logger: quiet, handleSignals: false })
        try {
            const res = await fetch(`http://127.0.0.1:${running.port}/none.webp`)
            expect(res.status).toBe(200)
            expect(res.headers.get('content-type')).toBe('image/webp')
            const bytes = new Uint8Array(await res.arrayBuffer())
            expect(bytes).toEqual(new Uint8Array(await readFile(path.resolve('resources', 'none.webp'))))
        } finally {
            await running.close()
            await rm(staticRoot, { recursive: true, force: true })
        }
    }, 120_000)
})
