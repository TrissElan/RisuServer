import { describe, expect, it } from 'vitest'
import { selectFetchNativeRoute, selectGlobalFetchRoute } from './routeSelection'
import {
    expressJsonRoundTrip,
    filterProxyResponseHeaders,
    formatProxyStreamErrorMessage,
    isServerLocalNetworkHost,
    normalizeForwardHeaders,
    normalizeProxyResponseHeaders,
    normalizeProxyStreamTimeoutMs,
    sanitizeTargetUrl,
} from './serverProxyRules'

// 기대값은 reference/server/node/server.cjs, reference/src/ts/network/proxyJobWs.ts, reference/src/ts/globalApi.svelte.ts 를 읽어 구했다.
describe('서버 쪽 사설망 판정(server.cjs:245-305)', () => {
    it.each([
        ['localhost', true],
        ['LOCALHOST.', true],
        ['::1', true],
        ['printer.local', true],
        ['10.1.2.3', true],
        ['127.0.0.1', true],
        ['0.0.0.0', true],
        ['192.168.0.9', true],
        ['172.16.0.1', true],
        ['172.32.0.1', false],
        ['169.254.1.1', true],
        ['8.8.8.8', false],
        ['example.com', false],
        // 브라우저 쪽 판정(src/shared/net/localNetwork.ts)은 점 없는 이름도 사설망으로 보지만 서버 쪽은 아니다
        ['litellm', false],
        ['fd00::1', true],
        ['fe80::1', true],
        ['2001:db8::1', false],
        ['::ffff:10.0.0.1', true],
        ['::ffff:8.8.8.8', false],
        ['', false],
    ])('%s -> %s', (host, expected) => {
        expect(isServerLocalNetworkHost(host)).toBe(expected)
    })
})

describe('sanitizeTargetUrl(server.cjs:307-325)', () => {
    it('사설망 http(s) 만 통과하고 계정·암호를 지운다', () => {
        expect(sanitizeTargetUrl('http://user:pw@127.0.0.1:8080/v1/chat')).toBe('http://127.0.0.1:8080/v1/chat')
        expect(sanitizeTargetUrl('https://192.168.0.2/x?a=1')).toBe('https://192.168.0.2/x?a=1')
    })
    it('그 밖은 null', () => {
        expect(sanitizeTargetUrl('ftp://127.0.0.1/')).toBeNull()
        expect(sanitizeTargetUrl('http://example.com/')).toBeNull()
        expect(sanitizeTargetUrl('not a url')).toBeNull()
        expect(sanitizeTargetUrl('')).toBeNull()
        expect(sanitizeTargetUrl(undefined)).toBeNull()
    })
})

describe('normalizeForwardHeaders(server.cjs:327-346)', () => {
    it('문자열 값만 남기고 서버가 정하는 머리를 지운다', () => {
        expect(normalizeForwardHeaders({
            a: '1', n: 2, o: { x: 1 }, 'risu-auth': 'x', 'risu-timeout-ms': '5', host: 'h', connection: 'c', 'content-length': '9', Host: 'kept',
        })).toEqual({ a: '1', Host: 'kept' })
    })
    it('객체가 아니면 빈 객체', () => {
        expect(normalizeForwardHeaders(null)).toEqual({})
        expect(normalizeForwardHeaders([1])).toEqual({})
        expect(normalizeForwardHeaders('x')).toEqual({})
    })
})

describe('normalizeProxyResponseHeaders(server.cjs:348-357)', () => {
    it('소문자 키, 배열은 ", " 로 잇고 undefined 는 버린다', () => {
        expect(normalizeProxyResponseHeaders({ 'Content-Type': 'a', 'Set-Cookie': ['x=1', 'y=2'], Gone: undefined })).toEqual({
            'content-type': 'a',
            'set-cookie': 'x=1, y=2',
        })
    })
})

describe('시간 제한과 오류 문구', () => {
    it('normalizeProxyStreamTimeoutMs (server.cjs:229-235)', () => {
        expect(normalizeProxyStreamTimeoutMs(NaN)).toBe(600000)
        expect(normalizeProxyStreamTimeoutMs(0)).toBe(600000)
        expect(normalizeProxyStreamTimeoutMs(-5)).toBe(600000)
        expect(normalizeProxyStreamTimeoutMs(1500.9)).toBe(1500)
        expect(normalizeProxyStreamTimeoutMs(0.4)).toBe(1)
        expect(normalizeProxyStreamTimeoutMs(99999999)).toBe(3600000)
    })
    it('formatProxyStreamErrorMessage (proxyJobWs.ts:30-36)', () => {
        const cf = (s: string) => `Cloudflare/origin timeout (${s}). The origin server did not start sending response in time.`
        expect(formatProxyStreamErrorMessage(504, 'x')).toBe(cf('504'))
        expect(formatProxyStreamErrorMessage(524, 'x')).toBe(cf('524'))
        expect(formatProxyStreamErrorMessage(undefined, 'Gateway time-out')).toBe(cf('unknown'))
        expect(formatProxyStreamErrorMessage(400, 'bad')).toBe('bad')
        expect(formatProxyStreamErrorMessage(502, '')).toBe('Proxy stream failed (502)')
    })
})

describe('프록시가 응답 머리에서 지우는 것(server.cjs:813-818)', () => {
    it('다섯 가지를 지운다', () => {
        const h = filterProxyResponseHeaders(new Headers({
            'content-security-policy': 'a',
            'content-security-policy-report-only': 'b',
            'clear-site-data': 'c',
            'cache-control': 'd',
            'content-encoding': 'e',
            'x-keep': 'k',
        }))
        const left: string[] = []
        h.forEach((_v, k) => left.push(k))
        expect(left).toEqual(['x-keep'])
    })
})

describe('expressJsonRoundTrip (express.json 엄격 모드)', () => {
    it('본문이 없으면 {} 가 된다', () => {
        expect(expressJsonRoundTrip(undefined)).toBe('{}')
        expect(expressJsonRoundTrip('')).toBe('{}')
    })
    it('JSON 을 읽어 다시 쓴다(공백이 사라지고 숫자가 정리된다)', () => {
        expect(expressJsonRoundTrip('{ "a" : 1.0,\n "b":[1, 2] }')).toBe('{"a":1,"b":[1,2]}')
        expect(expressJsonRoundTrip('  [1, 2]')).toBe('[1,2]')
    })
    it('객체나 배열이 아니거나 깨진 JSON 은 거절(null)', () => {
        expect(expressJsonRoundTrip('"abc"')).toBeNull()
        expect(expressJsonRoundTrip('123')).toBeNull()
        expect(expressJsonRoundTrip('{bad')).toBeNull()
    })
})

describe('길 고르기', () => {
    const settings = { usePlainFetch: false }
    it('globalFetch: 기본은 프록시, 알려진 호스트·usePlainFetch·plainFetchForce 는 직접 (globalApi.svelte.ts:843-888)', () => {
        expect(selectGlobalFetchRoute('https://api.example.com/x', {}, settings)).toBe('proxy')
        expect(selectGlobalFetchRoute('http://localhost:1/x', {}, settings)).toBe('plain')
        expect(selectGlobalFetchRoute('http://127.0.0.1:1/x', {}, settings)).toBe('plain')
        expect(selectGlobalFetchRoute('http://0.0.0.0:1/x', {}, settings)).toBe('plain')
        expect(selectGlobalFetchRoute('https://api.example.com/x', {}, { usePlainFetch: true })).toBe('plain')
        expect(selectGlobalFetchRoute('https://api.example.com/x', { plainFetchForce: true }, settings)).toBe('plain')
        expect(selectGlobalFetchRoute('https://api.example.com/x', { plainFetchForce: true, plainFetchDeforce: true }, settings)).toBe('proxy')
        expect(selectGlobalFetchRoute('http://127.0.0.1:1/x', { plainFetchDeforce: true }, settings)).toBe('proxy')
    })
    it('globalFetch: 사설망 경로는 프록시, 사설망이 아니면 networkRoute 를 무시한다', () => {
        expect(selectGlobalFetchRoute('http://127.0.0.1:1/x', { networkRoute: 'local_network' }, settings)).toBe('proxy')
        expect(selectGlobalFetchRoute('http://127.0.0.1:1/x', { networkRoute: 'local_network', plainFetchForce: true }, { usePlainFetch: true })).toBe('proxy')
        expect(selectGlobalFetchRoute('https://api.example.com/x', { networkRoute: 'local_network', plainFetchForce: true }, settings)).toBe('plain')
    })
    it('globalFetch: 주소가 올바르지 않으면 던진다(원본은 바깥 try 가 받아 400 으로 돌려준다)', () => {
        expect(() => selectGlobalFetchRoute('nope', {}, settings)).toThrow()
    })
    it('fetchNative: 사설망 경로일 때만 프록시 (globalApi.svelte.ts:1931-1943)', () => {
        expect(selectFetchNativeRoute('http://127.0.0.1:1/x', undefined)).toBe('direct')
        expect(selectFetchNativeRoute('http://127.0.0.1:1/x', 'auto')).toBe('direct')
        expect(selectFetchNativeRoute('http://127.0.0.1:1/x', 'local_network')).toBe('proxy')
        expect(selectFetchNativeRoute('http://192.168.1.5/x', 'local_network')).toBe('proxy')
        expect(selectFetchNativeRoute('https://api.example.com/x', 'local_network')).toBe('direct')
    })
})

// 원본 시험 옮김: reference/src/ts/network/proxyJobWs.test.ts:29-38
describe('formatProxyStreamErrorMessage (reference/src/ts/network/proxyJobWs.test.ts:29-38)', () => {
    it('maps cloudflare/origin timeout errors to clear message', () => {
        const msg = formatProxyStreamErrorMessage(504, '<!DOCTYPE html><title>Gateway time-out</title>')
        expect(msg).toContain('Cloudflare/origin timeout')
    })

    it('passes through non-timeout messages', () => {
        expect(formatProxyStreamErrorMessage(400, 'bad request')).toBe('bad request')
    })
})
