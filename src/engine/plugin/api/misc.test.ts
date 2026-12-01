import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

describe('기타 API', () => {
    it('log: [RisuAI Plugin: 이름] 메시지', () => {
        const env = createApiTestEnv()
        env.api.log('hello')
        expect(env.logs).toEqual([{ level: 'info', args: ['[RisuAI Plugin: P] hello'] }])
    })
    it('onUnload: 내릴 때 부른다', async () => {
        const env = createApiTestEnv()
        let called = 0
        env.api.onUnload(() => { called++ })
        await env.unloadAll()
        expect(called).toBe(1)
    })
    it('alert, alertConfirm, alertError 는 알림창으로 간다', async () => {
        const env = createApiTestEnv()
        env.api.alert('a')
        expect(await env.api.alertConfirm('c')).toBe(true)
        env.api.alertError('e')
        expect(env.dialog.normals).toEqual(['a'])
        expect(env.dialog.confirms).toEqual(['c'])
        expect(env.dialog.errors).toEqual(['e'])
    })
    it('getRuntimeInfo: Node 서버판 값', () => {
        expect(createApiTestEnv().api.getRuntimeInfo()).toEqual({ apiVersion: '3.0', platform: 'node', saveMethod: 'local' })
    })
    it('requestPluginPermission: 권한 종류를 그대로 묻는다. 모르는 종류는 false', async () => {
        const env = createApiTestEnv()
        expect(await env.api.requestPluginPermission('db')).toBe(true)
        expect(env.dialog.confirms[0]).toContain('P')
        expect(await env.api.requestPluginPermission('unknownPermission')).toBe(false)
        expect(env.dialog.confirms).toHaveLength(1)
    })
    it('requestPluginPermission: 거절하면 false 이고 같은 세션에서 다시 묻지 않는다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        expect(await env.api.requestPluginPermission('inlay')).toBe(false)
        expect(await env.api.requestPluginPermission('inlay')).toBe(false)
        expect(env.dialog.confirms).toHaveLength(1)
    })
    it('saveSecretHeader: 아직 구현되지 않았다는 경고만 남긴다', async () => {
        const env = createApiTestEnv()
        expect(await env.api.saveSecretHeader('k', 'v')).toBeUndefined()
        expect(env.logs).toHaveLength(1)
        expect(String(env.logs[0].args[0])).toContain('saveServerSecret is not implemented yet')
    })
})

describe('번역 캐시', () => {
    it('getTranslationCache, searchTranslationCache', async () => {
        const env = createApiTestEnv()
        expect(await env.api.getTranslationCache('k')).toBe('cached:k')
        expect(await env.api.searchTranslationCache('part')).toEqual([{ key: 'part', value: 'v' }])
    })
})
