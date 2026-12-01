// 테스트 전용. 제품 코드에서 가져오지 않는다.
// 진짜 Lua(wasmoon)가 필요한 엔진 테스트를 위한 보조. wasmoon 과 resources/lua 는 src/adapters/lua 를 통해서만 쓴다.
import { fileURLToPath } from 'node:url'
import { createLuaLibraryFiles } from '../../adapters/lua/luaLibraryFiles'
import { createWasmoonFactoryProvider } from '../../adapters/lua/wasmoonFactory'
import type { Database } from '../../domain/database'
import type { LuaFactoryLike, LuaFactoryProvider } from '../../ports/luaRuntime'
import type { LuaCallEnv, LuaRuntimeDeps } from './types'

const luaLibraryDir = fileURLToPath(new URL('../../../resources/lua', import.meta.url))

export interface TestLogger {
    debug: (...args: unknown[]) => void
    info: (...args: unknown[]) => void
    warn: (...args: unknown[]) => void
    error: (...args: unknown[]) => void
    infos: unknown[][]
    errors: unknown[][]
}

export function createTestLogger(): TestLogger {
    const infos: unknown[][] = []
    const errors: unknown[][] = []
    return {
        debug: () => undefined,
        info: (...args) => { infos.push(args) },
        warn: () => undefined,
        error: (...args) => { errors.push(args) },
        infos,
        errors,
    }
}

export interface TestDepsOptions {
    // 라이브러리 읽기를 바꾼다(기본: resources/lua 의 파일)
    read?: (name: string) => Promise<string | null>
    // 팩토리를 바꾼다(기본: 진짜 wasmoon)
    factories?: LuaFactoryProvider
    // 기다리기를 바꾼다(기본: setTimeout 으로 기다린다)
    sleep?: (ms: number) => Promise<void>
}

export function createTestDeps(options: TestDepsOptions = {}): LuaRuntimeDeps & { logger: TestLogger } {
    let n = 0
    const logger = createTestLogger()
    return {
        factories: options.factories ?? createWasmoonFactoryProvider(),
        libraries: options.read ? { read: options.read } : createLuaLibraryFiles(luaLibraryDir),
        ids: { uuid: () => `test-key-${++n}` },
        clock: { now: () => 0 },
        logger,
        sleep: options.sleep ?? ((ms) => new Promise<void>((resolve) => { setTimeout(resolve, ms) })),
    }
}

// 팩토리를 감싸 호출을 기록한다
export interface RecordingFactory {
    provider: LuaFactoryProvider
    created: number
    mounted: { path: string; content: string }[]
    engines: { closed: boolean }[]
}

export function createRecordingFactory(): RecordingFactory {
    const rec: RecordingFactory = {
        created: 0,
        mounted: [],
        engines: [],
        provider: {
            createFactory(): LuaFactoryLike {
                rec.created++
                const inner = createWasmoonFactoryProvider().createFactory()
                return {
                    async mountFile(path, content) {
                        rec.mounted.push({ path, content })
                        await inner.mountFile(path, content)
                    },
                    async createEngine(opts) {
                        const engine = await inner.createEngine(opts)
                        const info = { closed: false }
                        rec.engines.push(info)
                        const global = engine.global
                        return {
                            doString: (s) => engine.doString(s),
                            global: {
                                set: (n, v) => global.set(n, v),
                                get: (n) => global.get(n),
                                close: () => { info.closed = true; global.close() },
                            },
                        }
                    },
                }
            },
        },
    }
    return rec
}

export interface TestEnv {
    env: LuaCallEnv
    db: Database
    alerts: { kind: string; args: unknown[] }[]
    reloads: { display: number; chat: number[] }
    mutated: string[]
    vars: Map<string, string>
}

// 가짜 환경. 기록하는 dialog, screen, tokenize 등을 넣는다.
export function createTestEnv(overrides: Partial<LuaCallEnv> = {}, characters: unknown[] = []): TestEnv {
    const db = { characters, maxContext: 1000 } as unknown as Database
    const alerts: TestEnv['alerts'] = []
    const reloads = { display: 0, chat: [] as number[] }
    const mutated: string[] = []
    const vars = new Map<string, string>()
    const env: LuaCallEnv = {
        db,
        selectedCharID: 0,
        dialog: {
            alertError: (...args) => { alerts.push({ kind: 'error', args }) },
            alertNormal: (...args) => { alerts.push({ kind: 'normal', args }) },
            alertInput: async (...args) => { alerts.push({ kind: 'input', args }); return 'input-result' },
            alertSelect: async (...args) => { alerts.push({ kind: 'select', args }); return '1' },
            alertConfirm: async (...args) => { alerts.push({ kind: 'confirm', args }); return true },
            setAlert: () => { throw new Error('테스트에서 부르지 않는 알림: setAlert') },
            waitAlert: () => { throw new Error('테스트에서 부르지 않는 알림: waitAlert') },
            alertNormalWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertNormalWait') },
            alertAddCharacter: () => { throw new Error('테스트에서 부르지 않는 알림: alertAddCharacter') },
            alertChatOptions: () => { throw new Error('테스트에서 부르지 않는 알림: alertChatOptions') },
            alertErrorWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertErrorWait') },
            alertMd: () => { throw new Error('테스트에서 부르지 않는 알림: alertMd') },
            doingAlert: () => { throw new Error('테스트에서 부르지 않는 알림: doingAlert') },
            alertToast: () => { throw new Error('테스트에서 부르지 않는 알림: alertToast') },
            alertWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertWait') },
            alertClear: () => { throw new Error('테스트에서 부르지 않는 알림: alertClear') },
            alertSelectChar: () => { throw new Error('테스트에서 부르지 않는 알림: alertSelectChar') },
            alertPluginConfirm: () => { throw new Error('테스트에서 부르지 않는 알림: alertPluginConfirm') },
            alertCardExport: () => { throw new Error('테스트에서 부르지 않는 알림: alertCardExport') },
            alertTOS: () => { throw new Error('테스트에서 부르지 않는 알림: alertTOS') },
            alertModuleSelect: () => { throw new Error('테스트에서 부르지 않는 알림: alertModuleSelect') },
            alertRequestData: () => { throw new Error('테스트에서 부르지 않는 알림: alertRequestData') },
            showHypaV2Alert: () => { throw new Error('테스트에서 부르지 않는 알림: showHypaV2Alert') },
            alertRequestLogs: () => { throw new Error('테스트에서 부르지 않는 알림: alertRequestLogs') },
        },
        http: { fetchNative: async () => ({ status: 200, text: async () => '' }) as unknown as Response },
        parseCbs: (text, arg) => `cbs(${text})` + (arg?.chara ? '+chara' : ''),
        tokenize: async (text) => text.length,
        defaultGetVar: (key) => vars.get(key) ?? 'null',
        defaultSetVar: (key, value) => { const changed = vars.get(key) !== value; vars.set(key, value); return changed },
        getGlobalChatVar: (key) => `global:${key}`,
        getUserName: () => 'user',
        getUserIcon: () => '',
        getPersonaPrompt: () => '',
        getModuleTriggers: () => [],
        getModuleLorebooks: () => [],
        loadLorebookPrompt: async () => ({ actives: [] }),
        requestChatData: async () => ({ type: 'success', result: '' }),
        generateAIImage: async () => false,
        inlays: {
            writeFromSource: async () => '',
            writeFromBytes: async () => '',
            get: async () => null,
        },
        readImage: async () => new Uint8Array(),
        createSimilarityIndex: async () => ({ similaritySearch: async () => [] }),
        screen: {
            reloadGui: () => { reloads.display++ },
            reloadChatAt: (index) => { reloads.chat.push(index as number) },
        },
        onMutated: (kind) => { mutated.push(kind) },
        ...overrides,
    }
    return { env, db, alerts, reloads, mutated, vars }
}
