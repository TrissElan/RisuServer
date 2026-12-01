import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNodePluginSandboxLauncher } from '../../adapters/plugin/nodePluginSandbox'
import type { PluginSandboxLauncher } from '../../ports/pluginSandbox'
import { createApiTestEnv, makePlugin, type ApiTestEnv } from './api/api.testkit'
import { createPluginApiRuntime } from './api/runtime'
import { createPluginHost, type PluginHost } from './index'
import { FakeSandboxLauncher } from './rpc/sandboxHost.testkit'

// 진짜 자식 프로세스 샌드박스에서 작은 플러그인을 돌려, 불러오기 -> 공급자 등록 -> 호출 -> 결과 -> 내리기까지의 왕복을 시험한다.

const hosts: PluginHost[] = []
afterEach(async () => {
    for (const h of hosts.splice(0)) {
        for (const name of ['Echo', 'Menus', 'Second']) {
            await h.unloadV3Plugin(name).catch(() => {})
        }
    }
})

function makeHost(env: ApiTestEnv, launcher: PluginSandboxLauncher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })) {
    const { permissions, loadPlugins, installPlugin, ...rest } = env.deps
    void permissions; void loadPlugins; void installPlugin
    const hotReloading = (() => { let v: string[] = []; return { get: () => v, set: (n: string[]) => { v = n } } })()
    const host = createPluginHost({ ...rest, launcher, hotReloading })
    hosts.push(host)
    return host
}

const until = (cond: () => boolean) => vi.waitFor(() => { if (!cond()) throw new Error('not yet') }, { timeout: 20000, interval: 25 })

describe('createPluginHost: 진짜 샌드박스 왕복', () => {
    it('플러그인이 공급자를 등록하고, 호출하면 플러그인 코드가 돌려준 결과가 온다', async () => {
        const plugin = makePlugin('Echo', {
            script: `
                await risuai.addProvider('EchoProv', async (arg) => {
                    return { success: true, content: 'echo:' + arg.prompt_chat[0].content + ':' + arg.mode + ':' + arg.max_tokens }
                }, { tokenizer: 'tk' });
                await risuai.log('registered');
            `,
        })
        const env = createApiTestEnv({ plugin })
        const host = makeHost(env)

        await host.loadPlugins()
        await until(() => env.deps.registry.pluginV2.providers.has('EchoProv'))

        // 공급자 이름, 옵션, 모델 정보가 등록 보관소에 있다
        expect(env.deps.registry.customProviderStore.get()).toEqual(['EchoProv'])
        expect(host.hooks.getPluginProviderOptions('EchoProv')).toEqual({ tokenizer: 'tk' })
        expect(host.hooks.getPluginModels().map((m) => m.id)).toEqual(['pluginmodel:::EchoProv'])

        // 호출: 허락 확인창이 한 번 뜨고(provider 권한), 플러그인 코드가 결과를 만든다. mode 는 v3 로 덮인다.
        const provider = host.hooks.getProvider('EchoProv')!
        const result = await provider({ prompt_chat: [{ role: 'user', content: 'hi' }], mode: 'model', max_tokens: 7 } as any)
        expect(result).toEqual({ success: true, content: 'echo:hi:v3:7' })
        expect(env.dialog.confirms).toHaveLength(1)
        expect(env.dialog.confirms[0]).toContain('Echo')

        // 두 번째 호출은 다시 묻지 않는다
        await provider({ prompt_chat: [{ role: 'user', content: 'again' }], mode: 'x', max_tokens: 1 } as any)
        expect(env.dialog.confirms).toHaveLength(1)

        // 플러그인 2.0 용 pluginProcess 는 원본처럼 항상 실패한다
        expect(await host.hooks.pluginProcess({} as any)).toEqual({ success: false, content: env.deps.getLanguage().pluginProviderNotFound })
        expect(await host.hooks.translatorPlugin('a', 'b', 'c')).toBe(false)

        // 내리기: 샌드박스가 끝나고 실행 목록에서 빠진다
        expect(host.getV3PluginInstance('Echo')).toBeDefined()
        await host.unloadV3Plugin('Echo')
        expect(host.getV3PluginInstance('Echo')).toBeUndefined()
        expect(env.ui.callsOf('removeContainer').map((c) => c.args[0])).toEqual(['Echo'])
    }, 60000)

    it('거절하면 플러그인 코드를 부르지 않고 거절 글이 온다', async () => {
        const plugin = makePlugin('Echo', {
            script: `await risuai.addProvider('NoProv', async () => ({ success: true, content: 'should not run' }));`,
        })
        const env = createApiTestEnv({ plugin, confirmAnswer: false })
        const host = makeHost(env)
        await host.loadPlugins()
        await until(() => env.deps.registry.pluginV2.providers.has('NoProv'))
        const res = await host.hooks.getProvider('NoProv')!({ prompt_chat: [], mode: 'model', max_tokens: 1 } as any)
        expect(res).toEqual({ success: false, content: 'Plugin provider permission denied by user.' })
    }, 60000)

    it('플러그인이 등록한 메뉴는 내릴 때 사라지고, 등록 때 쓴 getArgument 가 플러그인 인자를 읽는다', async () => {
        const plugin = makePlugin('Menus', {
            realArg: { greeting: 'hello' },
            script: `
                const g = await risuai.getArgument('greeting');
                await risuai.registerSetting('Menu ' + g, () => {}, '', 'none', 'menu-id');
                await risuai.onUnload(async () => { await risuai.log('bye'); });
            `,
        })
        const env = createApiTestEnv({ plugin })
        const host = makeHost(env)
        await host.loadPlugins()
        await until(() => env.deps.stores.additionalSettingsMenu.length === 1)
        expect(env.deps.stores.additionalSettingsMenu[0].name).toBe('Menu hello')
        // 메뉴 등록(내릴 때 뺄 함수 1개)과 onUnload(1개)가 모두 등록된 뒤에 내린다
        await until(() => (host.runtime.unloadCallbacks.get('Menus')?.length ?? 0) === 2)
        await host.unloadV3Plugin('Menus')
        expect(env.deps.stores.additionalSettingsMenu).toEqual([])
        expect(env.logs.some((l) => l.args[0] === '[RisuAI Plugin: Menus] bye')).toBe(true)
    }, 60000)

    it('다시 불러오면 이전 샌드박스를 내리고 켜진 플러그인만 새로 띄운다', async () => {
        const first = makePlugin('Echo', { script: `await risuai.log('first');` })
        const second = makePlugin('Second', { script: `await risuai.log('second');`, enabled: false })
        const env = createApiTestEnv({ plugin: first, db: { plugins: [first, second] } })
        const launcher = new FakeSandboxLauncher()
        const host = makeHost(env, { launch: (o) => launcher.launch(o) })
        await host.loadPlugins()
        expect(launcher.launched).toBe(1)
        await host.loadPlugins()
        expect(launcher.launched).toBe(2)
        expect(launcher.terminateCalls).toBe(1)
        expect(host.getV3PluginInstance('Second')).toBeUndefined()
    })
})

// 거부되면 오류 글을, 풀리면 'resolved' 를, 0.5초 안에 끝나지 않으면 'hang' 을 돌려준다.
const settleOrHang = (p: Promise<unknown>): Promise<string> =>
    Promise.race([
        p.then(() => 'resolved', (e: Error) => e.message),
        new Promise<string>((r) => setTimeout(() => r('hang'), 500)),
    ])

// 원본에는 없는 동작(AGENTS.md 플러그인 절): 플러그인 프로세스가 스스로 끝나면 그 플러그인을 내리고 등록을 걷는다.
describe('createPluginHost: 플러그인 프로세스가 스스로 끝났을 때', () => {
    const register = `
        await risuai.addProvider('EchoProv', async () => ({ success: true, content: 'x' }));
        await risuai.addRisuReplacer('beforeRequest', (c) => c);
        await risuai.addRisuChatListener('output', (c) => c);
        await risuai.registerSetting('M', () => {}, '', 'none', 'm-id');
        await risuai.log('ready');
    `

    async function startAndCapture(tail: string, launcherOptions: Parameters<typeof createNodePluginSandboxLauncher>[0]) {
        const env = createApiTestEnv({ plugin: makePlugin('Echo', { script: register + tail }) })
        const real = createNodePluginSandboxLauncher(launcherOptions)
        const sandboxes: { pid: number | undefined }[] = []
        const host = makeHost(env, { launch: (o) => { const s = real.launch(o); sandboxes.push(s); return s } })
        await host.loadPlugins()
        await until(() => env.logs.some((l) => l.args[0] === '[RisuAI Plugin: Echo] ready'))
        await until(() => env.deps.registry.pluginV2.providers.has('EchoProv')
            && env.deps.registry.pluginV2.replacerbeforeRequest.size === 1
            && env.deps.registry.pluginV2.chatOutput.size === 1
            && env.deps.stores.additionalSettingsMenu.length === 1)
        const provider = host.hooks.getProvider('EchoProv')!
        const replacer = [...host.hooks.replacersBeforeRequest()][0] as Function
        return { env, host, sandboxes, provider, replacer }
    }

    async function expectCleaned(t: Awaited<ReturnType<typeof startAndCapture>>) {
        const { env, host, provider, replacer } = t
        await until(() => host.getV3PluginInstance('Echo') === undefined && env.ui.callsOf('removeContainer').length >= 1)
        expect(host.hooks.getProvider('EchoProv')).toBeUndefined()
        expect(env.deps.registry.customProviderStore.get()).not.toContain('EchoProv')
        expect(host.hooks.getPluginModels().map((m) => m.id)).not.toContain('pluginmodel:::EchoProv')
        expect(host.hooks.getPluginProviderOptions('EchoProv')).toBeUndefined()
        expect([...host.hooks.replacersBeforeRequest()]).toHaveLength(0)
        expect([...host.hooks.chatOutputListeners()]).toHaveLength(0)
        expect(env.deps.stores.additionalSettingsMenu).toEqual([])
        expect(env.ui.callsOf('removeContainer').map((c) => c.args[0])).toContain('Echo')
        // 요청 코드는 공급자가 없으면 pluginProcess 를 부른다(request.ts:872)
        expect(await host.hooks.pluginProcess({} as any)).toEqual({ success: false, content: env.deps.getLanguage().pluginProviderNotFound })
        // 미리 잡아 둔 함수를 불러도 기다리지 않고 바로 거부된다
        const providerResult = await settleOrHang(provider({ prompt_chat: [], mode: 'model', max_tokens: 1 } as any))
        expect(providerResult).toContain('Sandbox exited')
        expect(await settleOrHang(replacer({}))).toContain('Sandbox exited')
    }

    it('프로세스가 죽으면 등록을 걷고 내린다', async () => {
        const t = await startAndCapture('', { heartbeatIntervalMs: 0 })
        process.kill(t.sandboxes[0].pid!, 'SIGKILL')
        await expectCleaned(t)
    }, 60000)

    // 플러그인 코드는 비동기로 돌아 오래 도는 것만으로는 내려가지 않는다(원본처럼 계속 돈다). 스스로 끝나는 길은 메모리 한계 초과다(자식이 'fatal' 을 알리고 끝난다).
    it('메모리 한계를 넘으면 등록을 걷고 내린다', async () => {
        const t = await startAndCapture('setTimeout(() => { const a = []; while (true) a.push(new Array(10000).fill(1)); }, 0);', { heartbeatIntervalMs: 0, memoryLimitMb: 16 })
        await expectCleaned(t)
    }, 60000)
})

describe('createPluginHost: 묶음', () => {
    it('가져오기, 갱신, 권한, 훅, 핫 리로드가 모두 들어 있다', () => {
        const env = createApiTestEnv()
        const host = makeHost(env, new FakeSandboxLauncher())
        for (const name of [
            'loadPlugins', 'loadV2Plugin', 'loadV3Plugins', 'executePluginV3', 'unloadV3Plugin', 'getV3PluginInstance',
            'importPlugin', 'importPluginFile', 'createBlankPlugin', 'checkPluginUpdate', 'updatePlugin',
            'installPlugin', 'hotReloadPluginFiles',
        ]) {
            expect(typeof (host as any)[name], name).toBe('function')
        }
        expect(typeof host.permissions.getPluginPermission).toBe('function')
        expect(Object.keys(host.hooks).sort()).toEqual([
            'chatOutputListeners', 'getPluginModels', 'getPluginProviderOptions', 'getProvider', 'getScriptHandlers',
            'pluginProcess', 'replacersAfterRequest', 'replacersBeforeRequest', 'translatorPlugin',
        ])
    })

    it('installPlugin: 3.0 이 아니면 건너뛰고, 새것은 확인창을 거친다', async () => {
        const env = createApiTestEnv()
        const host = makeHost(env, new FakeSandboxLauncher())
        const newOne = makePlugin('New')
        const old = makePlugin('Old', { version: 2 })
        const approved = await host.installPlugin([newOne, old])
        expect(approved).toEqual([newOne])
        expect(env.dialog.confirms).toHaveLength(1)
        expect(env.dialog.confirms[0]).toContain('New')
    })

    it('API 의 loadPlugins 와 가져온 뒤의 loadPlugins 가 같은 로더를 부른다', async () => {
        const first = makePlugin('Echo', { script: `//no code needed: the fake sandbox does not run it` })
        const env = createApiTestEnv({ plugin: first })
        const launcher = new FakeSandboxLauncher()
        const host = makeHost(env, { launch: (o) => launcher.launch(o) })
        await host.loadPlugins()
        expect(launcher.launched).toBe(1)
        // 플러그인이 risuai.loadPlugins() 를 부르면 로더가 다시 돈다(본체 함수를 직접 시험한다)
        const api = (await import('./api')).makeRisuaiAPIV3(first, { ...env.deps, loadPlugins: () => host.loadPlugins(), permissions: host.permissions, installPlugin: host.installPlugin }, createPluginApiRuntime())
        await api.loadPlugins()
        expect(launcher.launched).toBe(2)
    })
})
