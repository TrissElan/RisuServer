import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'
import { assertPluginUrlAllowed } from './network'

describe('assertPluginUrlAllowed (원본 v3.svelte.ts:662-680)', () => {
    it('문자열이 아니면 Invalid URL', () => {
        expect(() => assertPluginUrlAllowed(123 as any, 'https://x.test/')).toThrow('Invalid URL')
    })
    it('막힌 도메인과 그 하위 도메인, 끝점, 대문자를 막는다', () => {
        for (const url of ['https://risuai.xyz/a', 'https://api.risuai.net/a', 'https://SIONYW.com./a', 'https://a.b.sionyw.com/x']) {
            expect(() => assertPluginUrlAllowed(url, 'https://x.test/'), url).toThrow(/are blocked for security reasons/)
        }
        expect(() => assertPluginUrlAllowed('https://risuai.xyz/a', 'https://x.test/')).toThrow('Requests to risuai.xyz are blocked for security reasons.')
    })
    it('비슷하지만 다른 도메인은 허용한다', () => {
        expect(() => assertPluginUrlAllowed('https://notrisuai.xyz/', 'https://x.test/')).not.toThrow()
        expect(() => assertPluginUrlAllowed('https://risuai.xyz.example.com/', 'https://x.test/')).not.toThrow()
    })
    it('상대 주소는 접속 주소를 기준으로 푼다', () => {
        expect(() => assertPluginUrlAllowed('/api', 'https://risuai.net/app')).toThrow('Requests to risuai.net are blocked for security reasons.')
        expect(() => assertPluginUrlAllowed('/api', 'https://my.server/app')).not.toThrow()
    })
    it('어떤 기준으로도 풀 수 없으면 Invalid URL', () => {
        expect(() => assertPluginUrlAllowed('::::', 'not a url')).toThrow('Invalid URL')
    })
})

describe('network API', () => {
    it('risuFetch: 폐기 경고를 남기고 globalFetch 로 넘긴다', async () => {
        const env = createApiTestEnv()
        const result = await env.api.risuFetch('https://ok.test/x', { method: 'GET' })
        expect(result).toEqual({ ok: true, data: 'g', headers: {}, status: 200 })
        expect(env.calls).toContainEqual({ name: 'globalFetch', args: ['https://ok.test/x', { method: 'GET' }] })
        expect(env.logs.some((l) => l.level === 'error' && String(l.args[0]).startsWith('[DEPRECATION WARNING] risuFetch is deprecated'))).toBe(true)
    })

    it('risuFetch: 막힌 주소는 던지고 요청하지 않는다', () => {
        const env = createApiTestEnv()
        expect(() => env.api.risuFetch('https://risuai.xyz/x')).toThrow('Requests to risuai.xyz are blocked for security reasons.')
        expect(env.calls.filter((c) => c.name === 'globalFetch')).toHaveLength(0)
    })

    it('risuFetch: 민감한 머리글이 있으면 경고하고 요청은 그대로 한다', async () => {
        const env = createApiTestEnv()
        await env.api.risuFetch('https://ok.test/x', { headers: { Authorization: 'k' } })
        expect(env.logs.some((l) => l.level === 'warn' && String(l.args[0]) === `Request contains potentially sensitive header 'Authorization'. handling of such headers may be changed to only work with nativeFetch.`)).toBe(true)
        expect(env.calls.filter((c) => c.name === 'globalFetch')).toHaveLength(1)
    })

    it('nativeFetch: fetchNative 로 넘기고 민감한 머리글에 경고한다', async () => {
        const env = createApiTestEnv()
        const res = await env.api.nativeFetch('https://ok.test/x', { headers: { 'X-API-Key': 'k', other: 'v' } })
        expect(await res.text()).toBe('native')
        expect(env.logs.filter((l) => l.level === 'warn')).toHaveLength(1)
        expect(String(env.logs.find((l) => l.level === 'warn')!.args[0])).toContain(`'X-API-Key'`)
    })

    it('nativeFetch: 막힌 주소는 던진다', () => {
        const env = createApiTestEnv()
        expect(() => env.api.nativeFetch('https://x.risuai.net/', {})).toThrow('Requests to risuai.net are blocked for security reasons.')
    })

    it('getFetchLogs: 권한이 없으면 null, 있으면 주소에서 쿼리를 뺀다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        env.state.fetchLogs = [{ body: 'b', header: 'h', response: 'r', success: true, date: 'd', url: 'https://a.test/p/q?key=secret#x', status: 201 }]
        expect(await env.api.getFetchLogs()).toBeNull()
        expect(env.dialog.confirms).toHaveLength(1)

        const env2 = createApiTestEnv()
        env2.state.fetchLogs = env.state.fetchLogs
        expect(await env2.api.getFetchLogs()).toEqual([{ url: 'https://a.test/p/q', body: 'b', status: 201, response: 'r' }])
    })

    it('getFetchLogs: 권한 확인창 글에 플러그인 이름이 들어가고, 한 번 허락하면 다시 묻지 않는다', async () => {
        const env = createApiTestEnv()
        await env.api.getFetchLogs()
        await env.api.getFetchLogs()
        expect(env.dialog.confirms).toHaveLength(1)
        expect(env.dialog.confirms[0]).toContain('P')
    })
})
