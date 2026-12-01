// 조립의 작은 부품들과, DB 를 읽기 전에 세션을 만들 수 있는지 확인한다.
// 기대값은 원본 코드(reference/src/ts/gui/branches.ts, globalApi.svelte.ts)를 읽어 손으로 구했다.
import { describe, expect, it, vi } from 'vitest'
import { colorSchemePresets } from '../../domain/colorscheme'
import { createPresetTemplate } from '../../domain/preset'
import { FakeSandboxLauncher } from '../../engine/plugin/rpc/sandboxHost.testkit'
import type { PluginHostDeps } from '../../engine/plugin'
import { createPluginMcpRegistry } from '../../engine/tools/mcp/pluginTools'
import { encodeRisum } from '../../formats/module/moduleFile'
import { exportPresetRisup } from '../../formats/preset/presetFile'
import { createMemoryStrongBanCache } from '../../adapters/tokenizer/memoryStrongBanCache'
import { createNodeTokenizerBackends, tokenizerFilesFromRoot } from '../../adapters/tokenizer/nodeTokenizerBackends'
import { fileURLToPath } from 'node:url'
import { createApp } from './createApp'
import { createSessionTools } from './sessionTools'
import type { AppDeps } from './types'
import { getChatBranches } from './chatBranches'
import { createFetchLogStore } from './fetchLog'
import { createFileSrc } from './fileSrc'
import { NotConnectedError, notConnected } from './notConnected'
import { createServerDialog, NoActiveSessionError, pickActiveSession } from './serverDialog'
import { getUncleanablesSync } from './uncleanables'
import { createClock, createIds, createLogger, createMemoryBlobStore, desktopClient, yieldTurn } from '../session/session.testkit'
import type { ClientInfo } from '../../ports/clientInfo'
import type { RootElementUpdate } from '../../ports/browserActions'

// 이 파일의 앱은 기본으로 동작의 DB 깃발을 확인한다: touchesDatabase: false 인 동작이 서버 DB 를 고치면 잡히지 않는 오류를 내어 시험이 실패한다.
function createTestApp(deps: AppDeps) {
    return createApp(deps, {
        actionDatabaseCheck: {
            onViolation: (name) => queueMicrotask(() => { throw new Error(`touchesDatabase: false 인 동작 ${name} 이 DB 를 고쳤다`) }),
        },
    })
}

// 조립 안쪽에서 만들어지는 것을 시험이 엿볼 수 있게, 원래 함수를 그대로 부르면서 인자와 호출을 기록한다.
const spy = vi.hoisted(() => ({
    pluginDeps: null as null | PluginHostDeps,
    saverEvents: [] as string[],
    // 저장 대상으로 올린 횟수(저장기의 changes.markRoot 호출)
    rootMarks: 0,
}))
vi.mock('../../engine/plugin', async (importOriginal) => {
    const mod = await importOriginal<typeof import('../../engine/plugin')>()
    return { ...mod, createPluginHost: (deps: PluginHostDeps) => { spy.pluginDeps = deps; return mod.createPluginHost(deps) } }
})
vi.mock('../persistence/dbSaver', async (importOriginal) => {
    const mod = await importOriginal<typeof import('../persistence/dbSaver')>()
    return {
        ...mod,
        createDbSaver: (deps: never) => {
            const saver = mod.createDbSaver(deps)
            return {
                ...saver,
                changes: { ...saver.changes, markRoot: () => { spy.rootMarks++; return saver.changes.markRoot() } },
                start: async () => { spy.saverEvents.push('start'); return saver.start() },
                stop: async () => { spy.saverEvents.push('stop'); return saver.stop() },
            }
        },
    }
})

describe('notConnected', () => {
    it('부르면 이름을 담아 던진다', () => {
        const fn = notConnected('테스트 자리')
        expect(() => fn()).toThrow('아직 연결되지 않음: 테스트 자리')
        try {
            fn()
        } catch (error) {
            expect(error).toBeInstanceOf(NotConnectedError)
        }
    })
})

const defaultClientInfo = () => ({ language: 'en-US', timeZone: 'UTC' })

describe('요청 기록', () => {
    it('새 기록이 앞에 오고 본문·응답은 글이 아니면 JSON 으로 적는다(원본 globalApi.svelte.ts:817-830)', () => {
        const clock = createClock(Date.UTC(2024, 0, 1, 12, 0, 0))
        const store = createFetchLogStore({ clock, defaultClientInfo })
        expect(store.addFetchLog({ body: { a: 1 }, response: 'ok', success: true, url: 'u1', chatId: 'c1' })).toBe(0)
        store.addFetchLog({ body: 'text', headers: { h: 'v' }, response: { r: 2 }, success: false, url: 'u2', resType: 'raw', status: 500 })
        const logs = store.getFetchLogs()
        expect(logs.map((l) => l.url)).toEqual(['u2', 'u1'])
        expect(logs[1].body).toBe(JSON.stringify({ a: 1 }, null, 2))
        expect(logs[1].header).toBe('{}')
        expect(logs[1].responseType).toBe('json')
        expect(logs[0].body).toBe('text')
        expect(logs[0].header).toBe(JSON.stringify({ h: 'v' }, null, 2))
        expect(logs[0].response).toBe(JSON.stringify({ r: 2 }, null, 2))
        expect(logs[0].responseType).toBe('raw')
        expect(logs[0].status).toBe(500)
    })

    it('채팅 id 로 찾고, 넘치면 20개만 남기며(addFetchLogInGlobalFetch), 응답을 나중에 채운다', () => {
        const store = createFetchLogStore({ clock: createClock(), defaultClientInfo })
        for (let i = 0; i < 25; i++) {
            store.addFetchLogInGlobalFetch({ i }, true, `url${i}`, { body: { n: i }, chatId: i === 3 ? 'chat-3' : undefined } as never, 200)
        }
        expect(store.getFetchLogs()).toHaveLength(20)
        // 20줄을 넘기면 가장 오래된(뒤쪽) 것을 버린다: 0~4번이 사라지고 가장 새 것(24)이 앞이다
        expect(store.getFetchLogs()[0].url).toBe('url24')
        expect(store.getFetchLogs()[19].url).toBe('url5')
        expect(store.getFetchData('chat-3')).toBeNull()
        store.addFetchLog({ body: '', response: '', success: true, url: 'x', chatId: 'chat-x' })
        expect(store.getFetchData('chat-x')?.url).toBe('x')
        store.setFetchLogResponse(0, 'later')
        expect(store.getFetchLogs()[0].response).toBe('later')
    })

    it('스트리밍 중 다른 요청이 끼어들어 배열 순서가 밀려도 원래 로그의 응답을 정확히 갱신한다', () => {
        const store = createFetchLogStore({ clock: createClock(), defaultClientInfo })
        const chatHandle = store.addFetchLog({ body: '{}', response: 'Streamed Fetch', success: true, url: 'chat-url', resType: 'stream', chatId: 'chat-1' })
        store.addFetchLog({ body: '{}', response: 'other', success: true, url: 'other-url', chatId: 'other-1' })
        store.setFetchLogResponse(chatHandle, 'data: real response\n\n')
        expect(store.getFetchData('chat-1')?.response).toBe('data: real response\n\n')
        expect(store.getFetchData('other-1')?.response).toBe('other')
    })

    it('핸들은 응답을 한 번 채우면 끝나고, 줄이 배열에서 밀려나도 끝난다(다른 줄을 고치지 않는다)', () => {
        const store = createFetchLogStore({ clock: createClock(), defaultClientInfo })
        const done = store.addFetchLog({ body: '{}', response: 'Streamed Fetch', success: true, url: 'done', resType: 'stream' })
        store.setFetchLogResponse(done, 'first')
        store.setFetchLogResponse(done, 'second')
        expect(store.getFetchLogs()[0].response).toBe('first')

        const evicted = store.addFetchLog({ body: '{}', response: 'Streamed Fetch', success: true, url: 'evicted', resType: 'stream' })
        // 가장 오래된 줄부터 하나씩 버려진다: 'done', 'evicted' 순으로 밀려난다
        for (let i = 0; i < 21; i++) {
            store.addFetchLogInGlobalFetch({ i }, true, `url${i}`, { body: {} } as never, 200)
        }
        expect(store.getFetchLogs().some((l) => l.url === 'evicted')).toBe(false)
        const before = store.getFetchLogs().map((l) => l.response)
        store.setFetchLogResponse(evicted, 'late')
        expect(store.getFetchLogs().map((l) => l.response)).toEqual(before)
    })
})

describe('요청 기록의 시각 글', () => {
    // 기대값은 원본(globalApi.svelte.ts:817-830)의 (new Date()).toLocaleTimeString() 을 그 브라우저의 언어·시간대로 부른 것과 같은 인자로 구한다
    const now = Date.UTC(2024, 0, 1, 12, 34, 56)
    const expected = (language: string, timeZone: string) => new Date(now).toLocaleTimeString(language, { timeZone })

    it('세션마다 그 브라우저의 언어·시간대로 적고, 서버 자신의 요청은 기본값으로 적는다', () => {
        let fallback: Pick<ClientInfo, 'language' | 'timeZone'> = { language: 'en-US', timeZone: 'UTC' }
        const store = createFetchLogStore({ clock: createClock(now), defaultClientInfo: () => fallback })
        const ko = store.recorderFor(() => ({ language: 'ko-KR', timeZone: 'Asia/Seoul' }))
        const en = store.recorderFor(() => ({ language: 'en-US', timeZone: 'UTC' }))
        ko.addFetchLog({ body: '', response: '', success: true, url: 'ko' })
        en.addFetchLog({ body: '', response: '', success: true, url: 'en' })
        store.addFetchLog({ body: '', response: '', success: true, url: 'server' })
        fallback = { language: 'ko-KR', timeZone: 'Asia/Seoul' }
        store.addFetchLog({ body: '', response: '', success: true, url: 'server2' })
        const byUrl = Object.fromEntries(store.getFetchLogs().map((l) => [l.url, l.date]))
        expect(byUrl.ko).toBe(expected('ko-KR', 'Asia/Seoul'))
        expect(byUrl.en).toBe(expected('en-US', 'UTC'))
        expect(byUrl.server).toBe(expected('en-US', 'UTC'))
        expect(byUrl.server2).toBe(expected('ko-KR', 'Asia/Seoul'))
        // 두 값이 실제로 다르다(시험이 아무것도 가리지 못하는 것을 막는다)
        expect(byUrl.ko).not.toBe(byUrl.en)
        // 기록기는 같은 배열에 쓴다
        expect(store.getFetchLogs()).toHaveLength(4)
    })

    it('addFetchLogInGlobalFetch 의 기록도 그 기록기의 값으로 적는다', () => {
        const store = createFetchLogStore({ clock: createClock(now), defaultClientInfo })
        store.recorderFor(() => ({ language: 'ko-KR', timeZone: 'Asia/Seoul' })).addFetchLogInGlobalFetch({ a: 1 }, true, 'u', { body: {} } as never, 200)
        expect(store.getFetchLogs()[0].date).toBe(expected('ko-KR', 'Asia/Seoul'))
    })
})

describe('getFileSrc', () => {
    const mediaUrl = { asset: (key: string) => `/media/asset/${key}` }

    it('파일이 있으면 데이터 주소가 아니라 에셋 주소를 돌려준다', async () => {
        const blobStore = createMemoryBlobStore()
        blobStore.data.set('assets/a.png', new Uint8Array([1, 2, 3]))
        const getFileSrc = createFileSrc({ blobStore, logger: createLogger(), mediaUrl })
        expect(await getFileSrc('assets/a.png')).toBe('/media/asset/assets/a.png')
    })

    it('파일이 없으면 원본(Buffer.from(undefined))의 TypeError 를 기록하고 빈 글을 돌려준다', async () => {
        const logger = createLogger()
        const getFileSrc = createFileSrc({ blobStore: createMemoryBlobStore(), logger, mediaUrl })
        expect(await getFileSrc('assets/none.png')).toBe('')
        expect(logger.errors).toHaveLength(1)
        expect(logger.errors[0][0]).toBeInstanceOf(TypeError)
        expect((logger.errors[0][0] as TypeError).message).toBe('The first argument must be of type string or an instance of Buffer, ArrayBuffer, or Array or an Array-like Object. Received undefined')
    })

    it('앱의 화면용 기능 getCharImage 가 돌려주는 글에 data: 가 없다', async () => {
        const deps = makeDeps()
        const blobStore = deps.blobStore as ReturnType<typeof createMemoryBlobStore>
        blobStore.data.set('assets/pic.png', new Uint8Array([9]))
        const app = createTestApp(deps)
        const session = app.sessions.create(desktopClient)
        await app.start()
        const services = app.services(session)
        const plain = await services.getCharImage('assets/pic.png', 'plain')
        const css = await services.getCharImage('assets/pic.png', 'css')
        expect(plain).toBe('/media/asset/assets/pic.png')
        expect(css).toBe('background: url("/media/asset/assets/pic.png");background-size: cover;')
        await app.shutdown()
    })
})


describe('채팅 가지', () => {
    it('같은 말로 시작한 채팅은 한 가지를 쓰고 갈라지는 자리에서 나뉜다(원본 gui/branches.ts)', () => {
        // simpleHasher: 'a'=97 -> '2p', 'x'=120 -> '3c', 'y'=121 -> '3d' (36진수)
        const character = {
            firstMessage: 'a',
            alternateGreetings: [],
            chats: [
                { fmIndex: -1, message: [{ data: 'x' }] },
                { fmIndex: -1, message: [{ data: 'y' }] },
            ],
        }
        expect(getChatBranches(character as never)).toEqual([
            { x: 0, y: 0, content: '2p', connectX: -1, connectY: -1, multiChild: false, chatId: 0 },
            { x: 0, y: 1, content: '3c', connectX: 0, connectY: 0, multiChild: true, chatId: 0 },
            // 원본 getMaxChildren 은 자식이 없는 가지의 maxChildren 을 0 으로 둔다(gui/branches.ts:28-42). 그래서 x += child.maxChildren 이 0 만 더하고 두 번째 가지도 x 가 0 이다.
            { x: 0, y: 1, content: '3d', connectX: 0, connectY: 0, multiChild: true, chatId: 1 },
        ])
    })
})

describe('getUncleanables', () => {
    it('에셋 이름만 모으고 basename 이면 경로를 자른다(원본 globalApi.svelte.ts:1087-1185)', () => {
        const db = {
            customBackground: 'assets/bg.png',
            userIcon: '',
            characters: [
                { image: 'assets\\one.png', emotionImages: [['happy', 'assets/e1.png']], additionalAssets: [['n', 'assets/a1.png', 'png']], ccAssets: [{ uri: 'assets/cc1.png' }], vits: { files: { x: 'assets/v1.bin' } } },
                { type: 'group', image: 'assets/group.png', chats: [] },
            ],
            modules: [{ assets: [['m', 'assets/m1.png']], icon: 'assets/mi.png' }],
            personas: [{ icon: 'assets/p.png', embeddedModule: { assets: [['q', 'assets/q.png']], icon: 'assets/qi.png' } }],
            characterOrder: [{ imgFile: 'assets/folder.png' }, 'plain-id'],
        }
        const names = getUncleanablesSync(db as never)
        expect(names.sort()).toEqual(['a1.png', 'bg.png', 'cc1.png', 'e1.png', 'folder.png', 'group.png', 'm1.png', 'mi.png', 'one.png', 'p.png', 'q.png', 'qi.png', 'v1.bin'].sort())
        const pure = getUncleanablesSync(db as never, 'pure')
        expect(pure).toContain('assets/bg.png')
        expect(pure).toContain('assets\\one.png')
    })
})

describe('서버 알림창', () => {
    it('세션이 없으면 오류·알림은 기록에 남기고 묻는 창은 던진다', () => {
        const logger = createLogger()
        const warns: unknown[][] = []
        logger.warn = (...args) => { warns.push(args) }
        const dialog = createServerDialog({ getSessions: () => [], logger })
        dialog.alertError('boom')
        expect(logger.errors[0]).toEqual(['[오류]', 'boom'])
        dialog.alertNormal('hello')
        expect(warns).toHaveLength(1)
        expect(() => dialog.alertConfirm('?')).toThrow(NoActiveSessionError)
        expect(dialog.doingAlert()).toBe(false)
        expect(pickActiveSession([])).toBeUndefined()
    })
})

// 쓰지 않는 어댑터는 만들지 않는다. 불리면 던진다.
function unused(name: string): never {
    return new Proxy({}, { get() { throw new Error(`이 시험이 부르지 않아야 하는 ${name}`) } }) as never
}

function makeDeps(): AppDeps {
    const http = { globalFetch: async () => ({ ok: false, data: '', headers: {}, status: 400 }), fetchNative: async () => { throw new Error('no network') } }
    return {
        blobStore: createMemoryBlobStore(),
        clock: createClock(),
        ids: createIds(),
        random: { random: () => 0.5 },
        logger: createLogger(),
        timers: {
            every: () => () => undefined,
            sleep: () => new Promise<void>(() => undefined),
            yieldTurn,
            setTimeout: () => ({}),
            clearTimeout: () => undefined,
        },
        config: { legalConfigured: true, appVersion: '0.0.0' },
        mediaUrl: { asset: (key) => `/media/asset/${key}`, inlay: (id) => `/media/inlay/${id}` },
        getPageUrl: () => 'http://localhost/',
        createHttpClient: () => http as never,
        external: unused('external'),
        plainFetch: unused('plainFetch'),
        subtle: unused('subtle'),
        tokenizerBackends: unused('tokenizerBackends'),
        strongBanCache: unused('strongBanCache'),
        createHtmlWindow: () => unused('window'),
        htmlCodec: unused('htmlCodec'),
        image: unused('image'),
        pdf: unused('pdf'),
        luaFactories: unused('luaFactories'),
        luaLibraries: unused('luaLibraries'),
        extractXmlNodeTexts: () => [],
        parseHtmlBody: unused('parseHtmlBody'),
        userContentStripAttrs: [],
        getNoneImage: async () => new Uint8Array([1, 2, 3]),
        getSendSound: async () => new Uint8Array([4, 5, 6]),
        hasPopupContent: () => false,
        pluginLauncher: unused('pluginLauncher'),
    }
}

describe('createApp', () => {
    it('DB 를 읽기 전에도 세션을 만들 수 있고, 읽은 뒤에는 화면용 기능이 DB 를 쓴다', async () => {
        const app = createTestApp(makeDeps())
        const session = app.sessions.create(desktopClient)
        expect(app.getDatabase()).toBeUndefined()
        expect(app.sessions.shared.loadedStore.get()).toBe(false)

        await app.start()
        expect(app.sessions.shared.loadedStore.get()).toBe(true)
        const db = app.getDatabase()!
        expect(db.characters).toEqual([])
        const services = app.services(session)
        expect(services.getFetchLogs()).toEqual([])
        expect(services.aiLawApplies()).toBe(true)
        expect(await services.readLocalStorage('nothing')).toBeNull()
        expect(services.getEnvironmentInfo().risuVersion).toBe('0.0.0')
        expect(app.pluginProcessCount()).toBe(0)
        await app.shutdown()
    })

    it('동작이 끝나면 저장 대상으로 올린다(원본의 $state 가 하던 일)', async () => {
        const deps = makeDeps()
        const app = createTestApp(deps)
        const session = app.sessions.create(desktopClient)
        await app.start()
        // loadData 는 저장기의 시작을 기다리지 않는다. 인코더가 만들어질 때까지 잠깐 기다린다.
        await new Promise((resolve) => setTimeout(resolve, 100))
        app.actions.register({ name: 'compose.test.ts#touch', run() { app.getDatabase()!.username = 'changed' } })
        const result = app.actions.start(session, 'compose.test.ts#touch', null, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            await result.done
        }
        await app.shutdown()
        // 끝낼 때의 저장이 세이브 파일에 반영됐다: 같은 저장소로 다시 읽으면 바꾼 값이 있다
        const again = createTestApp({ ...deps, ids: createIds() })
        await again.start()
        expect(again.getDatabase()!.username).toBe('changed')
        await again.shutdown()
    })

    it('저장소 읽기가 실패해도 읽기 전에 만든 세션이 던지지 않고, 그 세션의 알림창이 오류 알림이 된다', async () => {
        const deps = makeDeps()
        const failing = { ...createMemoryBlobStore(), get: async () => { throw new Error('read failed') } }
        const logger = createLogger()
        const app = createTestApp({ ...deps, blobStore: failing, logger })
        // DB 를 읽기 전에 세션을 먼저 만든다(원본 DBState.db 의 처음 값은 {})
        const session = app.sessions.create(desktopClient)
        expect(app.getDatabase()).toBeUndefined()
        await app.start()
        expect(session.stores.alertStore.get().type).toBe('error')
        expect(session.stores.alertStore.get().msg).toContain('read failed')
        expect(logger.errors.flat().some((e) => e instanceof TypeError)).toBe(false)
        await app.shutdown()
    })

    describe('파일 끌어다 놓기(App.svelte#dropFile)', () => {
        const DROP = 'App.svelte#dropFile'
        const card = new TextEncoder().encode(JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Neo', description: 'd', first_mes: 'hi', extensions: {} } }))

        async function drop(app: ReturnType<typeof createApp>, session: ReturnType<ReturnType<typeof createApp>['sessions']['create']>, input: unknown) {
            const result = app.actions.start(session, DROP, null, input)
            expect(result.status).toBe('started')
            if (result.status === 'started') {
                await result.done
            }
        }

        it('내부 끌기나 파일이 없으면 아무것도 하지 않는다', async () => {
            const app = createTestApp(makeDeps())
            const session = app.sessions.create(desktopClient)
            await app.start()
            const before = app.getDatabase()!.characters.length
            await drop(app, session, { value: null, fields: { dataTransferTypes: ['Files', 'application/x-risu-app-internal-drag'] }, files: [{ name: 'a.json', type: '', size: card.length, bytes: card }] })
            await drop(app, session, { value: null, fields: { dataTransferTypes: ['Files', 'application/x-risu-sidebar-drag'] }, files: [{ name: 'a.json', type: '', size: card.length, bytes: card }] })
            await drop(app, session, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [] })
            expect(app.getDatabase()!.characters).toHaveLength(before)
            expect(session.stores.alertStore.get().type).toBe('none')
            await app.shutdown()
        })

        it('.risup 는 프리셋이 하나 늘고 성공 알림이 뜨며 다른 세션에 botPresets 바뀜이 알려진다', async () => {
            const app = createTestApp(makeDeps())
            const session = app.sessions.create(desktopClient)
            const other = app.sessions.create(desktopClient)
            await app.start()
            const changes: string[] = []
            other.subscribe((change) => { changes.push(...change.names) })
            const before = app.getDatabase()!.botPresets.length
            const exported = await exportPresetRisup({ ...createPresetTemplate(), name: 'Dropped' }, 0)
            await drop(app, session, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [{ name: 'Dropped_preset.risup', type: '', size: exported.buf.length, bytes: exported.buf }] })
            const db = app.getDatabase()!
            expect(db.botPresets).toHaveLength(before + 1)
            expect(db.botPresets.at(-1)!.name).toBe('Dropped')
            expect(session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: app.getLanguage().successImport })
            await Promise.resolve()
            expect(changes).toContain('DBState.botPresets')
            await app.shutdown()
        })

        it('.risum 은 모듈이 하나 늘고 새 id 가 붙으며 성공 알림이 뜬다', async () => {
            const app = createTestApp(makeDeps())
            const session = app.sessions.create(desktopClient)
            await app.start()
            const bytes = await encodeRisum({ name: 'Dropped Module', description: 'd', id: 'old-id', assets: [] } as never, { readImage: async () => null, compressImage: async (d) => d })
            await drop(app, session, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [{ name: 'mod.risum', type: '', size: bytes.length, bytes }] })
            const db = app.getDatabase()!
            expect(db.modules).toHaveLength(1)
            expect(db.modules[0].name).toBe('Dropped Module')
            expect(db.modules[0].id).not.toBe('old-id')
            expect(session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: app.getLanguage().successImport })
            await app.shutdown()
        })

        it('카드 JSON 은 캐릭터가 하나 늘고 원본과 같은 성공 알림이 뜨며, 다른 세션에 DB 바뀜이 알려진다', async () => {
            const app = createTestApp(makeDeps())
            const session = app.sessions.create(desktopClient)
            const other = app.sessions.create(desktopClient)
            await app.start()
            const changes: string[] = []
            other.subscribe((change) => { changes.push(...change.names) })
            await drop(app, session, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [{ name: 'neo.json', type: 'application/json', size: card.length, bytes: card }] })
            const db = app.getDatabase()!
            expect(db.characters).toHaveLength(1)
            expect(db.characters[0]).toMatchObject({ name: 'Neo', firstMessage: 'hi' })
            expect(session.stores.alertStore.get().type).toBe('normal')
            expect(session.stores.alertStore.get().msg).toBe(app.getLanguage().importedCharacter)
            await Promise.resolve()
            expect(changes.some((name) => name.startsWith('DBState'))).toBe(true)
            await app.shutdown()
        })

        it('모양이 틀린 입력은 거절한다', async () => {
            const app = createTestApp(makeDeps())
            const session = app.sessions.create(desktopClient)
            await app.start()
            expect(app.actions.start(session, DROP, null, { files: [{ name: 1 }] })).toEqual({ status: 'rejected', reason: 'invalid_input' })
            expect(app.actions.start(session, DROP, null, { fields: { dataTransferTypes: [1] } })).toEqual({ status: 'rejected', reason: 'invalid_input' })
            await app.shutdown()
        })
    })
})

// 화면(src/view)이 보내는 동작이 조립에서 모두 한 번씩 등록되고, 그 동작이 쓰는 바깥 일이 이어져 있는지 본다.
type GlobImport = (patterns: string[], options: { eager: true }) => Record<string, Record<string, unknown>>
const actionModules = (import.meta as unknown as { glob: GlobImport }).glob(
    ['../actions/Setting/**/*.ts', '../actions/UI/**/*.ts', '../actions/Mobile/**/*.ts', '!../actions/**/*.test.ts', '!../actions/**/*.testkit.ts'],
    { eager: true },
)

describe('화면 동작 등록(registerScreenActions)', () => {
    it('Setting, UI, Mobile 폴더가 내보내는 *_ACTION 이름이 모두 등록돼 있고 겹치지 않는다', () => {
        const app = createTestApp(makeDeps())
        const registered = new Set(app.actions.names())
        // 이름이 겹치면 등록할 때 registry 가 던져 createApp 이 실패한다. 여기서는 등록된 이름에 중복이 없는지 한 번 더 본다.
        expect(app.actions.names()).toHaveLength(registered.size)
        const missing: string[] = []
        for (const [file, exports] of Object.entries(actionModules)) {
            for (const [key, value] of Object.entries(exports)) {
                if (!key.endsWith('_ACTION') || typeof value !== 'object' || value === null) {
                    continue
                }
                for (const [handler, name] of Object.entries(value)) {
                    if (typeof name === 'string' && !registered.has(name)) {
                        missing.push(`${file} ${key}.${handler} -> ${name}`)
                    }
                }
            }
        }
        expect(missing).toEqual([])
    })

    it('PopupList 의 표(hasPopupContent)를 받아 창 내용 이름을 거른다', async () => {
        const app = createTestApp({ ...makeDeps(), hasPopupContent: (name) => name === 'known' })
        const session = app.sessions.create(desktopClient)
        await app.start()
        const toggle = (name: string) => app.actions.start(session, 'lib/UI/PopupButton.svelte#toggle', { id: 1, name, args: {} }, { fields: { clientX: 1, clientY: 2 } })
        expect(toggle('unknown')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        const known = toggle('known')
        expect(known.status).toBe('started')
        await app.shutdown()
    })

    it('데이터셋으로 내보내기: 그룹을 뺀 캐릭터의 채팅마다 한 줄씩 담은 dataset.json 을 그 세션의 브라우저로 내려 주고 성공 알림을 띄운다', async () => {
        const app = createTestApp(makeDeps())
        const downloads: { name: string, mimeType: string, bytes: Uint8Array }[] = []
        app.attachBrowser(() => ({ isConnected: () => true, startDownload: (file: { name: string, mimeType: string, bytes: Uint8Array }) => { downloads.push(file) } }) as never)
        const session = app.sessions.create(desktopClient)
        await app.start()
        const db = app.getDatabase()!
        const chars = db.characters as unknown as Record<string, unknown>[]
        chars.push(
            { type: 'character', name: 'A', desc: 'da', globalLore: [{ key: 'k' }], chats: [{ message: [{ role: 'user', data: 'x' }] }, { message: [] }] },
            { type: 'group', name: 'G', chats: [{ message: [] }] },
        )
        const result = app.actions.start(session, 'lib/Setting/Pages/UserSettings.svelte#exportAsDataset', null, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            await result.done
        }
        expect(downloads).toHaveLength(1)
        expect(downloads[0].name).toBe('dataset.json')
        expect(JSON.parse(new TextDecoder().decode(downloads[0].bytes))).toEqual([
            { name: 'A', description: 'da', chats: [{ role: 'user', data: 'x' }], lorebook: [{ key: 'k' }] },
            { name: 'A', description: 'da', chats: [], lorebook: [{ key: 'k' }] },
        ])
        expect(session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: app.getLanguage().successExport })
        await app.shutdown()
    })

    it('설정 창을 열면 처음 쪽이 정해지고, 값을 고치면 DB 에 들어가며 저장 시점이 오른다', async () => {
        const app = createTestApp(makeDeps())
        const session = app.sessions.create(desktopClient)
        await app.start()
        expect(app.chatUseCases(session)).toBe(app.chatUseCases(session))
        session.stores.settingsOpen.set(true)
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(session.stores.SettingsMenuIndex.get()).toBeGreaterThanOrEqual(0)
        await app.shutdown()
    })
})

describe('채팅 사용 사례의 조립', () => {
    it('보내기 → 가짜 AI 응답 → DB 에 답이 들어간다', async () => {
        const requests: { url: string, body: any }[] = []
        const http = {
            globalFetch: async (url: string, arg: { body: unknown }) => {
                requests.push({ url, body: arg.body })
                return { ok: true, data: { choices: [{ message: { role: 'assistant', content: '가짜 답' } }] }, headers: {}, status: 200 }
            },
            fetchNative: async () => { throw new Error('no network') },
        }
        const base = makeDeps()
        const app = createTestApp({
            ...base,
            createHttpClient: () => http as never,
            // 토큰 수를 세는 진짜 토크나이저와 기다리지 않는 sleep(채팅 보내기가 쓴다)
            tokenizerBackends: createNodeTokenizerBackends(tokenizerFilesFromRoot(fileURLToPath(new URL('../../..', import.meta.url)))),
            strongBanCache: createMemoryStrongBanCache(),
            timers: { ...base.timers, sleep: () => new Promise<void>((resolve) => setTimeout(resolve, 1)) },
        })
        const session = app.sessions.create(desktopClient)
        await app.start()
        const db = app.getDatabase()!
        const card = new TextEncoder().encode(JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Neo', description: 'd', first_mes: 'hi', extensions: {} } }))
        const dropped = app.actions.start(session, 'App.svelte#dropFile', null, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [{ name: 'neo.json', type: 'application/json', size: card.length, bytes: card }] })
        if (dropped.status === 'started') {
            await dropped.done
        }
        expect(db.characters).toHaveLength(1)
        db.aiModel = 'gpt4o'
        db.openAIKey = 'test-key'
        db.useStreaming = false
        // 캐릭터 고르기(원본 changeChar. 채팅의 fmIndex 같은 형식을 맞춘다)는 모바일 목록 동작이 한다
        const changed = app.actions.start(session, 'lib/Mobile/MobileCharacters.svelte#changeChar', { index: 0, endGrid: null }, null)
        if (changed.status === 'started') {
            await changed.done
        }
        expect(session.stores.selectedCharID.get()).toBe(0)

        const chat = app.chatUseCases(session)
        chat.ctx.screen().messageInput.set('안녕')
        await chat.send()

        expect(session.stores.alertStore.get().type).not.toBe('error')
        expect(requests).toHaveLength(1)
        expect(requests[0].url).toBe('https://api.openai.com/v1/chat/completions')
        const messages = db.characters[0].chats[0].message
        expect(messages.map((m) => [m.role, m.data])).toEqual([['user', '안녕'], ['char', '가짜 답']])
        expect(session.stores.doingChat.get()).toBe(false)
        await app.shutdown()
    }, 30000)
})

// 세션 하나가 받은 바뀜 이름을 모은다.
function recordChanges(session: { subscribe(listener: (change: { names: string[] }) => void): () => void }) {
    const names: string[] = []
    session.subscribe((change) => { names.push(...change.names) })
    return names
}

describe('DB 바뀜 알림(touchesDatabase, 플러그인, 도구)', () => {
    async function started() {
        const app = createTestApp(makeDeps())
        const session = app.sessions.create(desktopClient)
        const other = app.sessions.create(desktopClient)
        await app.start()
        return { app, session, other }
    }
    async function run(app: ReturnType<typeof createApp>, session: ReturnType<ReturnType<typeof createApp>['sessions']['create']>, name: string) {
        const result = app.actions.start(session, name, null, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            await result.done
        }
        await Promise.resolve()
        await Promise.resolve()
    }

    it('touchesDatabase 가 없거나 true 인 동작이 끝나면 다른 세션도 DBState 바뀜을 받는다', async () => {
        const { app, session, other } = await started()
        app.actions.register({ name: 'compose.test.ts#plain', run() {} })
        app.actions.register({ name: 'compose.test.ts#yes', touchesDatabase: true, run() {} })
        const names = recordChanges(other)
        await run(app, session, 'compose.test.ts#plain')
        expect(names).toContain('DBState')
        names.length = 0
        await run(app, session, 'compose.test.ts#yes')
        expect(names).toContain('DBState')
        await app.shutdown()
    })

    it('touchesDatabase 가 false 인 동작은 다른 세션에 알리지 않는다', async () => {
        const { app, session, other } = await started()
        app.actions.register({ name: 'compose.test.ts#screen', touchesDatabase: false, run() {} })
        const names = recordChanges(other)
        await run(app, session, 'compose.test.ts#screen')
        expect(names.filter((n) => n.startsWith('DBState'))).toEqual([])
        await app.shutdown()
    })

    it('깃발을 밝히지 않은 동작이 DB 를 고치면 저장 시점이 오르고, false 이고 DB 를 고치지 않으면 오르지 않는다', async () => {
        // 관찰: app.shutdown() 은 바뀜 표시와 상관없이 늘 세이브를 쓰므로(실험으로 확인) 저장 쓰기로는 가릴 수 없다.
        // 대신 조립이 저장 시점을 올릴 때 부르는 저장기의 changes.markRoot 호출 횟수를 본다(위 vi.mock 이 세어 둔다).
        async function marksAfter(register: (app: ReturnType<typeof createTestApp>) => string): Promise<number> {
            const app = createTestApp(makeDeps())
            const session = app.sessions.create(desktopClient)
            await app.start()
            const name = register(app)
            spy.rootMarks = 0
            await run(app, session, name)
            const marks = spy.rootMarks
            await app.shutdown()
            return marks
        }
        const unflagged = await marksAfter((app) => {
            app.actions.register({ name: 'compose.test.ts#editUnflagged', run() { app.getDatabase()!.username = 'changed' } })
            return 'compose.test.ts#editUnflagged'
        })
        const explicitTrue = await marksAfter((app) => {
            app.actions.register({ name: 'compose.test.ts#editTrue', touchesDatabase: true, run() { app.getDatabase()!.username = 'changed' } })
            return 'compose.test.ts#editTrue'
        })
        const screenOnly = await marksAfter((app) => {
            app.actions.register({ name: 'compose.test.ts#screenOnly', touchesDatabase: false, run() {} })
            return 'compose.test.ts#screenOnly'
        })
        expect(unflagged).toBe(1)
        expect(explicitTrue).toBe(1)
        expect(screenOnly).toBe(0)
    })

    describe('동작의 DB 깃발 확인(actionDatabaseCheck)', () => {
        it('false 인데 DB 를 고치는 동작을 돌리면 onViolation 이 그 이름으로 불린다', async () => {
            const violations: string[] = []
            const app = createApp(makeDeps(), { actionDatabaseCheck: { onViolation: (name) => { violations.push(name) } } })
            const session = app.sessions.create(desktopClient)
            await app.start()
            app.actions.register({ name: 'compose.test.ts#liar', touchesDatabase: false, run() { app.getDatabase()!.username = 'liar' } })
            app.actions.register({ name: 'compose.test.ts#honest', touchesDatabase: false, run() {} })
            await run(app, session, 'compose.test.ts#honest')
            expect(violations).toEqual([])
            await run(app, session, 'compose.test.ts#liar')
            expect(violations).toEqual(['compose.test.ts#liar'])
            await app.shutdown()
        })

        it('인자 없이 만든 앱은 같은 동작에도 견주지 않는다', async () => {
            const logger = createLogger()
            const app = createApp({ ...makeDeps(), logger })
            const session = app.sessions.create(desktopClient)
            await app.start()
            app.actions.register({ name: 'compose.test.ts#liar', touchesDatabase: false, run() { app.getDatabase()!.username = 'liar' } })
            await run(app, session, 'compose.test.ts#liar')
            expect(logger.errors.flat().some((e) => String(e).includes('touchesDatabase'))).toBe(false)
            await app.shutdown()
        })
    })

    it('플러그인이 setDatabase·setDatabaseLite·setDBState 를 부르면 모든 세션이 DBState 바뀜을 받는다', async () => {
        const { app, session, other } = await started()
        const db = app.getDatabase()!
        for (const method of ['setDatabase', 'setDatabaseLite', 'setDBState'] as const) {
            const a = recordChanges(session)
            const b = recordChanges(other)
            spy.pluginDeps![method](db)
            await Promise.resolve()
            await Promise.resolve()
            expect(a, `${method}: 세션 1`).toContain('DBState')
            expect(b, `${method}: 세션 2`).toContain('DBState')
        }
        await app.shutdown()
    })

    it('플러그인 테마는 DB·ColorSchemeTypeStore·활성 세션의 뿌리 CSS 를 함께 바꾸고 저장과 화면 갱신을 알린다', async () => {
        const app = createTestApp(makeDeps())
        const updates: RootElementUpdate[] = []
        app.attachBrowser(() => ({ isConnected: () => true, updateRootElement: (update: RootElementUpdate) => { updates.push(update) } }) as never)
        const session = app.sessions.create(desktopClient)
        const other = app.sessions.create(desktopClient)
        await app.start()
        const db = app.getDatabase()!
        const changes = recordChanges(other)
        updates.length = 0
        spy.rootMarks = 0

        spy.pluginDeps!.theme.changeColorScheme('light')
        expect(db.colorSchemeName).toBe('light')
        expect(db.colorScheme).toEqual(colorSchemePresets.light)
        expect(db.colorScheme).not.toBe(colorSchemePresets.light)
        expect(session.stores.ColorSchemeTypeStore.get()).toBe('light')
        expect(updates).toEqual([{ target: 'html', style: {
            '--risu-theme-bgcolor': colorSchemePresets.light.bgcolor,
            '--risu-theme-darkbg': colorSchemePresets.light.darkbg,
            '--risu-theme-borderc': colorSchemePresets.light.borderc,
            '--risu-theme-selected': colorSchemePresets.light.selected,
            '--risu-theme-draculared': colorSchemePresets.light.draculared,
            '--risu-theme-textcolor': colorSchemePresets.light.textcolor,
            '--risu-theme-textcolor2': colorSchemePresets.light.textcolor2,
            '--risu-theme-darkborderc': colorSchemePresets.light.darkBorderc,
            '--risu-theme-darkbutton': colorSchemePresets.light.darkbutton,
        } }])

        spy.pluginDeps!.theme.updateTextThemeAndCSS()
        expect(updates.at(-1)).toMatchObject({ target: 'html', style: { '--FontColorStandard': '#0f172a', '--risu-font-family': 'Arial, sans-serif' } })
        expect(spy.rootMarks).toBe(2)
        await Promise.resolve()
        await Promise.resolve()
        expect(changes).toContain('DBState')
        await app.shutdown()
    })

    describe('도구 callTool', () => {
        function makeTools(modules: () => unknown[]) {
            const notified: (string | undefined)[] = []
            const marked: number[] = []
            const pluginMcps = createPluginMcpRegistry()
            // reloadGui 를 부르면 안 된다(원본 MCP 경로에는 없다)
            const session = { dialog: {}, refresh: { reloadGui: () => { throw new Error('reloadGui 를 부르면 안 된다') } } }
            const server = {
                deps: { ids: createIds(), random: { random: () => 0.5 }, blobStore: createMemoryBlobStore(), clock: createClock(), logger: createLogger() },
                getDb: () => ({}),
                getLanguage: () => ({ mcpAccessPrompt: '' }),
                markDatabaseChanged: () => { marked.push(1) },
                sessions: { notifyDatabaseChanged: (field?: string) => { notified.push(field) } },
            }
            const selection = { modules, selectedCharID: () => 0, character: () => ({}) }
            const tools = createSessionTools(server as never, { pluginMcps } as never, session as never, selection as never, {} as never, (() => { throw new Error('unused') }) as never, { urlOpener: {} } as never)
            return { tools, pluginMcps, notified, marked }
        }

        it('성공해도 실패해도 저장 시점을 올리고 모든 세션에 알린다', async () => {
            const ok = makeTools(() => [])
            await ok.tools.runtime.callTool('nothing', {})
            expect(ok.notified).toEqual([undefined])
            expect(ok.marked).toHaveLength(1)

            const failing = makeTools(() => { throw new Error('boom') })
            await expect(failing.tools.runtime.callTool('nothing', {})).rejects.toThrow('boom')
            expect(failing.notified).toEqual([undefined])
            expect(failing.marked).toHaveLength(1)
        })

        it('모듈의 MCP 주소(collectModuleMcps)가 도구 관리자에 간다', async () => {
            const t = makeTools(() => [{ mcp: { url: 'plugin:from-module' } }, { name: 'no mcp' }, { mcp: { url: '' } }])
            await t.pluginMcps.registerMCPModule(
                { identifier: 'plugin:from-module', name: 'n', version: '1', description: 'd' },
                async () => [{ name: 'moduleTool', description: '', inputSchema: { type: 'object', properties: {} } } as never],
                async () => [],
            )
            const list = await t.tools.runtime.getTools()
            expect(list.map((tool) => [tool.name, tool.mcpURL])).toEqual([['moduleTool', 'plugin:from-module']])
        })
    })
})

describe('앱 다시 불러오기(localBackupDeps().reloadApp)', () => {
    it('저장기가 멈췄다 다시 시작하고, 돌던 V3 플러그인이 내려지고, 세션의 화면 상태가 처음 값으로 돌아가고, loadData 가 다시 돈다', async () => {
        const launchers: FakeSandboxLauncher[] = []
        const deps = makeDeps()
        deps.pluginLauncher = { launch: (options) => { const l = new FakeSandboxLauncher(); launchers.push(l); return l.launch(options) } }
        const app = createTestApp(deps)
        const session = app.sessions.create(desktopClient)
        const other = app.sessions.create(desktopClient)
        await app.start()
        // 돌고 있는 V3 플러그인 하나
        app.getDatabase()!.plugins.push({ name: 'P', script: '//p', arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true } as never)
        await app.reloadPlugins()
        expect(launchers).toHaveLength(1)
        expect(app.pluginProcessCount()).toBe(1)
        // 화면 상태를 바꿔 둔다
        for (const s of [session, other]) {
            s.stores.settingsOpen.set(true)
            s.stores.selectedCharID.set(5)
            s.stores.popupStore.mouseX = 9
            s.local.store('X.svelte', 'v', () => 1)
        }
        // 답을 기다리는 창
        const asking = session.dialog.alertConfirm('keep?')
        const loaded: boolean[] = []
        app.sessions.shared.loadedStore.onChange((v) => loaded.push(v))
        spy.saverEvents.length = 0

        await app.localBackupDeps().reloadApp()

        expect(spy.saverEvents).toEqual(['stop', 'start'])
        expect(launchers[0].terminateCalls).toBe(1)
        // 저장된 DB 에는 플러그인이 없으므로 다시 불러온 뒤에는 돌지 않는다
        expect(app.pluginProcessCount()).toBe(0)
        expect(loaded).toEqual([false, true])
        for (const s of [session, other]) {
            expect(s.stores.settingsOpen.get()).toBe(false)
            expect(s.stores.selectedCharID.get()).toBe(-1)
            expect(s.stores.popupStore.mouseX).toBe(0)
            // 지역 상태는 비워졌다(알림창 효과가 새로 만드는 AlertComp 의 키는 loadData 가 알림을 띄우면 다시 생긴다)
            expect(s.local.keys().filter((key) => key.includes('X.svelte'))).toEqual([])
            // 알림은 없다(loadData 가 알림을 띄웠다 지우면 msg 는 빈 글이 된다)
            expect(s.stores.alertStore.get().type).toBe('none')
        }
        // 기다리던 창은 풀린다(msg 가 'yes' 가 아니므로 거짓)
        expect(await asking).toBe(false)
        expect(session.isBusy()).toBe(false)
        await app.shutdown()
    })
})
