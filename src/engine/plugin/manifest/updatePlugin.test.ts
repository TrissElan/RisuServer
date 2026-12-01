import { describe, expect, it, vi } from 'vitest'
import type { RisuPlugin } from '../../../domain/plugin'
import type { FetchNativeArgs } from '../../../ports/http'
import type { Logger } from '../../../ports/logger'
import { createPluginUpdater } from './updatePlugin'

// 기대값은 원본 reference/src/ts/plugins/plugins.svelte.ts:64-127 를 읽고 구했다.
function setup(respond: (url: string, arg: FetchNativeArgs) => Response | Promise<Response>) {
    const calls: { url: string, arg: FetchNativeArgs }[] = []
    const logs: { level: string, args: unknown[] }[] = []
    const logger: Logger = {
        debug: () => {}, info: () => {},
        warn: (...args) => { logs.push({ level: 'warn', args }) },
        error: (...args) => { logs.push({ level: 'error', args }) },
    }
    const importPlugin = vi.fn(async () => {})
    const updater = createPluginUpdater({
        http: { fetchNative: async (url, arg) => { calls.push({ url, arg }); return respond(url, arg) } },
        logger,
        importPlugin,
    })
    return { updater, calls, logs, importPlugin }
}

const plugin = (extra: Partial<RisuPlugin> = {}) => ({ name: 'P', script: '', updateURL: 'https://e.example/p.js', versionOfPlugin: '1.0.0', ...extra }) as RisuPlugin

describe('checkPluginUpdate', () => {
    it('updateURL 이 없으면 아무것도 하지 않는다', async () => {
        const t = setup(() => new Response(''))
        expect(await t.updater.checkPluginUpdate(plugin({ updateURL: '' }))).toBeUndefined()
        expect(t.calls).toEqual([])
    })

    it('앞 512 바이트만 요청하고(Range) 더 높은 //@version 이면 정보를 돌려준다', async () => {
        const t = setup(() => new Response('//@name P\n//@version 1.1.0\ncode', { status: 200 }))
        expect(await t.updater.checkPluginUpdate(plugin())).toEqual({ version: '1.1.0', updateURL: 'https://e.example/p.js' })
        expect(t.calls).toEqual([{ url: 'https://e.example/p.js', arg: { method: 'GET', headers: { Range: 'bytes=0-512' }, logFetch: false } }])
    })

    it('요청 기록에 남기지 않는다(logFetch: false). 원본은 브라우저 fetch 라 기록이 없다', async () => {
        const t = setup(() => new Response('//@version 1.1.0', { status: 200 }))
        await t.updater.checkPluginUpdate(plugin())
        expect(t.calls[0].arg.logFetch).toBe(false)
        const t2 = setup(() => new Response('//@name P', { status: 200 }))
        await t2.updater.updatePlugin(plugin())
        expect(t2.calls[0].arg.logFetch).toBe(false)
    })

    it('206 도 성공으로 본다', async () => {
        const t = setup(() => new Response('//@version 2.0.0', { status: 206 }))
        expect((await t.updater.checkPluginUpdate(plugin()))?.version).toBe('2.0.0')
    })

    it('같거나 낮은 판이면 없다', async () => {
        const t = setup(() => new Response('//@version 1.0.0', { status: 200 }))
        expect(await t.updater.checkPluginUpdate(plugin())).toBeUndefined()
        const t2 = setup(() => new Response('//@version 0.9', { status: 200 }))
        expect(await t2.updater.checkPluginUpdate(plugin())).toBeUndefined()
    })

    it('현재 버전이 비어 있으면 0.0.0 으로 본다', async () => {
        const t = setup(() => new Response('//@version 0.0.1', { status: 200 }))
        expect((await t.updater.checkPluginUpdate(plugin({ versionOfPlugin: '' })))?.version).toBe('0.0.1')
    })

    it('//@version 이 없거나 상태가 성공이 아니면 없다', async () => {
        const t = setup(() => new Response('no version here', { status: 200 }))
        expect(await t.updater.checkPluginUpdate(plugin())).toBeUndefined()
        const t2 = setup(() => new Response('//@version 9.9.9', { status: 404 }))
        expect(await t2.updater.checkPluginUpdate(plugin())).toBeUndefined()
        const t3 = setup(() => new Response('//@version 9.9.9', { status: 300 }))
        expect(await t3.updater.checkPluginUpdate(plugin())).toBeUndefined()
    })

    it('찾은 새 판은 이름별로 캐시해서 다음에는 요청하지 않는다', async () => {
        const t = setup(() => new Response('//@version 1.5.0', { status: 200 }))
        await t.updater.checkPluginUpdate(plugin())
        const again = await t.updater.checkPluginUpdate(plugin())
        expect(again).toEqual({ version: '1.5.0', updateURL: 'https://e.example/p.js' })
        expect(t.calls).toHaveLength(1)
        // 현재 버전이 캐시된 것 이상이면 캐시를 쓰지 않고 다시 요청한다
        await t.updater.checkPluginUpdate(plugin({ versionOfPlugin: '1.5.0' }))
        expect(t.calls).toHaveLength(2)
    })

    it('캐시는 만든 갱신기마다 따로다', async () => {
        const respond = () => new Response('//@version 1.5.0', { status: 200 })
        const a = setup(respond)
        const b = setup(respond)
        await a.updater.checkPluginUpdate(plugin())
        await b.updater.checkPluginUpdate(plugin())
        expect(a.calls).toHaveLength(1)
        expect(b.calls).toHaveLength(1)
    })

    it('요청이 실패하면 경고만 남기고 없음', async () => {
        const t = setup(() => { throw new Error('network') })
        expect(await t.updater.checkPluginUpdate(plugin())).toBeUndefined()
        expect(t.logs[0].level).toBe('warn')
        expect(t.logs[0].args[0]).toBe('Failed to check plugin update:')
    })
})

describe('updatePlugin', () => {
    it('updateURL 이 없으면 거짓', async () => {
        const t = setup(() => new Response(''))
        expect(await t.updater.updatePlugin(plugin({ updateURL: undefined }))).toBe(false)
        expect(t.calls).toEqual([])
    })

    it('받은 코드를 isUpdate 와 원래 이름으로 가져온다', async () => {
        const t = setup(() => new Response('//@name P\n//@api 3.0', { status: 200 }))
        expect(await t.updater.updatePlugin(plugin())).toBe(true)
        expect(t.importPlugin).toHaveBeenCalledWith('//@name P\n//@api 3.0', { isUpdate: true, originalPluginName: 'P' })
        // 갱신 요청에는 Range 를 붙이지 않는다
        expect(t.calls[0].arg.headers).toBeUndefined()
    })

    it('상태가 성공이 아니면 거짓이고 가져오지 않는다', async () => {
        const t = setup(() => new Response('x', { status: 500 }))
        expect(await t.updater.updatePlugin(plugin())).toBe(false)
        expect(t.importPlugin).not.toHaveBeenCalled()
    })

    it('요청이나 가져오기가 던지면 오류를 남기고 거짓', async () => {
        const t = setup(() => { throw new Error('network') })
        expect(await t.updater.updatePlugin(plugin())).toBe(false)
        expect(t.logs[0].level).toBe('error')
        const t2 = setup(() => new Response('x', { status: 200 }))
        t2.importPlugin.mockRejectedValueOnce(new Error('import failed'))
        expect(await t2.updater.updatePlugin(plugin())).toBe(false)
    })
})
