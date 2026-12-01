import { describe, expect, it, vi } from 'vitest'
import type { RisuPlugin } from '../../../domain/plugin'
import { createPluginApiRuntime } from '../api/runtime'
import { createPluginRegistry } from '../registry/pluginRegistry'
import { counterIds, FakeSandboxLauncher } from '../rpc/sandboxHost.testkit'
import { createPluginLoader, type PluginLoaderDeps } from './pluginLoader'

const plugin = (name: string, extra: Partial<RisuPlugin> = {}): RisuPlugin => ({
    name, script: `//script ${name}`, arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true, ...extra,
})

function setup(plugins: RisuPlugin[] = []) {
    const launchers: FakeSandboxLauncher[] = []
    // 플러그인마다 샌드박스가 하나씩 뜬다. 어느 플러그인의 것인지 알도록 launch 마다 기록한다.
    const launched: { code: string, launcher: FakeSandboxLauncher }[] = []
    const launcher = {
        launch(options: Parameters<FakeSandboxLauncher['launch']>[0]) {
            const l = new FakeSandboxLauncher()
            launchers.push(l)
            launched.push({ code: options.code, launcher: l })
            return l.launch(options)
        },
    }
    const logs: { level: string, args: unknown[] }[] = []
    const logger = {
        debug: (...args: unknown[]) => logs.push({ level: 'debug', args }),
        info: (...args: unknown[]) => logs.push({ level: 'info', args }),
        warn: (...args: unknown[]) => logs.push({ level: 'warn', args }),
        error: (...args: unknown[]) => logs.push({ level: 'error', args }),
    }
    const db = { plugins }
    const registry = createPluginRegistry()
    const runtime = createPluginApiRuntime()
    const removedListeners: string[] = []
    const removedContainers: string[] = []
    const madeApi: string[] = []
    const deps: PluginLoaderDeps = {
        getDatabase: () => db,
        registry,
        launcher,
        ids: counterIds(),
        logger,
        ui: { removeContainer: async (name) => { removedContainers.push(name) } },
        runtime,
        makeApi: (p) => { madeApi.push(p.name); return {} },
        removeEventListener: async (id) => { removedListeners.push(id) },
    }
    const loader = createPluginLoader(deps)
    return { loader, deps, db, registry, runtime, logs, launched, launchers, removedListeners, removedContainers, madeApi }
}

describe('executePluginV3', () => {
    it('플러그인 코드로 샌드박스를 띄우고 실행 목록에 넣는다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        expect(t.launched.map((l) => l.code)).toEqual(['//script A'])
        expect(t.madeApi).toEqual(['A'])
        expect(t.loader.getV3PluginInstance('A')?.name).toBe('A')
        expect(t.logs).toContainEqual({ level: 'info', args: ['[RisuAI Plugin: A] Loaded API V3 plugin.'] })
    })
    it('이미 실행 중이면 건너뛴다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        await t.loader.executePluginV3(plugin('A'))
        expect(t.launched).toHaveLength(1)
        expect(t.logs).toContainEqual({ level: 'info', args: ['[RisuAI Plugin: A] Plugin is already running. Skipping load.'] })
    })
    it('샌드박스가 스스로 끝나면 오류로 기록한다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        t.launched[0].launcher.options.onExit('crashed')
        expect(t.logs.some((l) => l.level === 'error' && String(l.args[0]).includes('Sandbox exited: crashed'))).toBe(true)
    })
    it('샌드박스가 스스로 끝나면 exit 콜백을 먼저, unload 콜백을 그다음 부르고 목록에서 빼고 컨테이너를 지운다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        const order: string[] = []
        t.runtime.unloadCallbacks.set('A', [() => { order.push('unload') }])
        t.runtime.exitCallbacks.set('A', [() => { order.push('exit') }])
        t.launched[0].launcher.options.onExit('boom')
        await vi.waitFor(() => { if (t.loader.getV3PluginInstance('A') || t.removedContainers.length === 0) throw new Error('not yet') })
        expect(order).toEqual(['exit', 'unload'])
        expect(t.removedContainers).toEqual(['A'])
        expect(t.runtime.exitCallbacks.has('A')).toBe(false)
        expect(t.runtime.unloadCallbacks.has('A')).toBe(false)
        expect(t.logs).toContainEqual({ level: 'error', args: ['[RisuAI Plugin: A] Sandbox exited: boom'] })
    })
    it('exit 콜백이 던져도 다음 콜백과 내리기는 계속된다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        let second = false
        t.runtime.exitCallbacks.set('A', [() => { throw new Error('exit failed') }, () => { second = true }])
        t.launched[0].launcher.options.onExit('boom')
        await vi.waitFor(() => { if (t.loader.getV3PluginInstance('A')) throw new Error('not yet') })
        expect(second).toBe(true)
        expect(t.logs.some((l) => l.level === 'error' && String(l.args[0]).includes('exit callback failed'))).toBe(true)
    })
    it('이미 다시 불러 새 인스턴스가 있으면 옛 샌드박스가 끝나도 새 것을 내리지 않는다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        const oldLauncher = t.launched[0].launcher
        let exitCalled = false
        await t.loader.unloadV3Plugin('A')
        await t.loader.executePluginV3(plugin('A'))
        t.runtime.exitCallbacks.set('A', [() => { exitCalled = true }])
        oldLauncher.options.onExit('late')
        await new Promise((r) => setTimeout(r, 20))
        expect(t.loader.getV3PluginInstance('A')).toBeDefined()
        expect(exitCalled).toBe(false)
        expect(t.launched[1].launcher.terminateCalls).toBe(0)
    })
    it('getV3PluginInstance: 없으면 undefined', () => {
        expect(setup().loader.getV3PluginInstance('none')).toBeUndefined()
    })
})

describe('unloadV3Plugin', () => {
    it('내릴 때 함수를 모두 부르고 샌드박스를 끝내고 컨테이너를 지운다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        const order: string[] = []
        t.runtime.unloadCallbacks.set('A', [() => { order.push('one') }, async () => { order.push('two') }])
        await t.loader.unloadV3Plugin('A')
        expect(order).toEqual(['one', 'two'])
        expect(t.launched[0].launcher.terminateCalls).toBe(1)
        expect(t.removedContainers).toEqual(['A'])
        expect(t.loader.getV3PluginInstance('A')).toBeUndefined()
        expect(t.runtime.unloadCallbacks.has('A')).toBe(false)
    })
    it('내리는 함수가 1초 안에 끝나지 않아도 기다리지 않고 끝낸다', async () => {
        vi.useFakeTimers()
        try {
            const t = setup()
            await t.loader.executePluginV3(plugin('A'))
            t.runtime.unloadCallbacks.set('A', [() => new Promise<void>(() => {})])
            let done = false
            const p = t.loader.unloadV3Plugin('A').then(() => { done = true })
            await vi.advanceTimersByTimeAsync(999)
            expect(done).toBe(false)
            await vi.advanceTimersByTimeAsync(2)
            await p
            expect(done).toBe(true)
            expect(t.launched[0].launcher.terminateCalls).toBe(1)
        } finally {
            vi.useRealTimers()
        }
    })
    it('평소 내릴 때는 exit 콜백을 부르지 않고 지운다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        let exitCalled = false
        t.runtime.exitCallbacks.set('A', [() => { exitCalled = true }])
        await t.loader.unloadV3Plugin('A')
        expect(exitCalled).toBe(false)
        expect(t.runtime.exitCallbacks.has('A')).toBe(false)
    })
    it('실행 중이 아닌 플러그인은 함수만 부르고 샌드박스나 컨테이너는 건드리지 않는다', async () => {
        const t = setup()
        let called = false
        t.runtime.unloadCallbacks.set('Ghost', [() => { called = true }])
        await t.loader.unloadV3Plugin('Ghost')
        expect(called).toBe(true)
        expect(t.removedContainers).toEqual([])
    })
    it('컨테이너를 지우지 못해도(브라우저 없음) 내리기는 끝난다', async () => {
        const t = setup()
        t.deps.ui.removeContainer = async () => { throw new Error('No browser connected') }
        await t.loader.executePluginV3(plugin('A'))
        await t.loader.unloadV3Plugin('A')
        expect(t.launched[0].launcher.terminateCalls).toBe(1)
    })
    it('내리는 함수가 던지면 원본처럼 그대로 전달한다(샌드박스는 그대로)', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('A'))
        t.runtime.unloadCallbacks.set('A', [() => { throw new Error('cb failed') }])
        await expect(t.loader.unloadV3Plugin('A')).rejects.toThrow('cb failed')
        expect(t.launched[0].launcher.terminateCalls).toBe(0)
    })
})

describe('loadV3Plugins', () => {
    it('실행 중인 것을 먼저 내리고, 붙어 있던 이벤트 등록을 빼고, 새로 띄운다', async () => {
        const t = setup()
        await t.loader.executePluginV3(plugin('Old'))
        t.runtime.eventListeners.push({ listenerId: 'l1' }, { listenerId: 'l2' })
        await t.loader.loadV3Plugins([plugin('A'), plugin('B')])
        expect(t.launched[0].launcher.terminateCalls).toBe(1)
        expect(t.removedListeners).toEqual(['l1', 'l2'])
        expect(t.runtime.eventListeners).toEqual([])
        expect(t.loader.getV3PluginInstance('Old')).toBeUndefined()
        expect(t.launched.map((l) => l.code)).toEqual(['//script Old', '//script A', '//script B'])
    })
    it('이벤트 등록을 빼지 못해도(브라우저 없음) 불러오기는 계속된다', async () => {
        const t = setup()
        t.deps.removeEventListener = async () => { throw new Error('No browser connected') }
        t.runtime.eventListeners.push({ listenerId: 'l1' })
        await t.loader.loadV3Plugins([plugin('A')])
        expect(t.runtime.eventListeners).toEqual([])
        expect(t.loader.getV3PluginInstance('A')).toBeDefined()
    })
})

describe('loadV2Plugin', () => {
    it('처음 부를 때는 지우지 않고 loaded 만 켠다. 2.0·2.1 은 실행하지 않고 경고한다', async () => {
        const t = setup()
        const keep = async () => ({ success: true, content: '' })
        t.registry.pluginV2.providers.set('x', keep)
        await t.loader.loadV2Plugin([plugin('Old20', { version: 2 }), plugin('Old21', { version: '2.1' })])
        expect(t.registry.pluginV2.loaded).toBe(true)
        expect(t.registry.pluginV2.providers.has('x')).toBe(true)
        expect(t.logs.filter((l) => l.level === 'warn').map((l) => l.args[0])).toEqual([
            'Plugin 2.0 is removed and no longer supported. Please update plugin "Old20" to API version 3.0',
            'Plugin API 2.1 is not supported. Please update plugin "Old21" to API version 3.0',
        ])
        expect(t.launched).toHaveLength(0)
    })
    it('다시 부르면 unload 함수를 부르고 공급자·정규식 처리기·채팅 리스너를 비운다(교체기와 옵션은 그대로)', async () => {
        const t = setup()
        await t.loader.loadV2Plugin([])
        const v2 = t.registry.pluginV2
        let unloaded = 0
        v2.unload.add(() => { unloaded++ })
        v2.providers.set('x', async () => ({ success: true, content: '' }))
        v2.providerOptions.set('x', {})
        v2.editdisplay.add(() => '')
        v2.editoutput.add(() => '')
        v2.editprocess.add(() => '')
        v2.editinput.add(() => '')
        v2.chatOutput.add(() => {})
        v2.replacerbeforeRequest.add((c) => c)
        v2.replacerafterRequest.add((c) => c)
        await t.loader.loadV2Plugin([])
        expect(unloaded).toBe(1)
        expect([v2.providers.size, v2.editdisplay.size, v2.editoutput.size, v2.editprocess.size, v2.editinput.size, v2.chatOutput.size]).toEqual([0, 0, 0, 0, 0, 0])
        expect(v2.providerOptions.size).toBe(1)
        expect(v2.replacerbeforeRequest.size).toBe(1)
        expect(v2.replacerafterRequest.size).toBe(1)
        expect(v2.unload.size).toBe(1)
    })
})

describe('loadPlugins', () => {
    it('켜져 있는 것만, 버전별로 나눠 부른다(3.0 만 샌드박스로)', async () => {
        const t = setup([
            plugin('V3on'),
            plugin('V3off', { enabled: false }),
            plugin('V2', { version: 2 }),
            plugin('V21', { version: '2.1' }),
            plugin('V1', { version: 1 }),
            plugin('NoVersion', { version: undefined }),
        ])
        await t.loader.loadPlugins()
        expect(t.madeApi).toEqual(['V3on'])
        expect(t.logs.filter((l) => l.level === 'warn').map((l) => String(l.args[0]).match(/"(\w+)"/)![1])).toEqual(['V2', 'V21'])
        expect(t.logs[0]).toEqual({ level: 'info', args: ['Loading plugins...'] })
    })
    it('DB 의 플러그인 기록은 복사해서 쓴다(불러오는 중에 바뀌어도 영향 없다)', async () => {
        const t = setup([plugin('A')])
        await t.loader.loadPlugins()
        t.db.plugins[0].script = 'changed'
        expect(t.launched[0].code).toBe('//script A')
    })
    it('다시 부르면 이전 것을 내리고 새로 띄운다', async () => {
        const t = setup([plugin('A')])
        await t.loader.loadPlugins()
        await t.loader.loadPlugins()
        expect(t.launched).toHaveLength(2)
        expect(t.launched[0].launcher.terminateCalls).toBe(1)
    })
})
