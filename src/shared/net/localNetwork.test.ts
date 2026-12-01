import { describe, expect, it } from 'vitest'

import { isLocalNetworkHost, isLocalNetworkUrl } from './localNetwork'

// 아래 두 describe 는 reference/src/ts/network/localNetwork.test.ts 에서 옮겼다.
describe('isLocalNetworkHost', () => {
    it('accepts localhost and loopback hosts', () => {
        expect(isLocalNetworkHost('localhost')).toBe(true)
        expect(isLocalNetworkHost('127.0.0.1')).toBe(true)
        expect(isLocalNetworkHost('0.0.0.0')).toBe(true)
        expect(isLocalNetworkHost('::1')).toBe(true)
    })

    it('accepts private and link-local IPv4 ranges', () => {
        expect(isLocalNetworkHost('10.1.2.3')).toBe(true)
        expect(isLocalNetworkHost('172.16.0.1')).toBe(true)
        expect(isLocalNetworkHost('172.31.255.254')).toBe(true)
        expect(isLocalNetworkHost('192.168.10.20')).toBe(true)
        expect(isLocalNetworkHost('169.254.12.34')).toBe(true)
    })

    it('accepts local IPv6 ranges and .local suffix', () => {
        expect(isLocalNetworkHost('fc00::1')).toBe(true)
        expect(isLocalNetworkHost('fd12:3456:789a::1')).toBe(true)
        expect(isLocalNetworkHost('fe80::1234')).toBe(true)
        expect(isLocalNetworkHost('model-server.local')).toBe(true)
        expect(isLocalNetworkHost('litellm')).toBe(true)
    })

    it('rejects public hosts', () => {
        expect(isLocalNetworkHost('8.8.8.8')).toBe(false)
        expect(isLocalNetworkHost('1.1.1.1')).toBe(false)
        expect(isLocalNetworkHost('api.openai.com')).toBe(false)
        expect(isLocalNetworkHost('2001:4860:4860::8888')).toBe(false)
    })
})

describe('isLocalNetworkUrl', () => {
    it('accepts local URLs', () => {
        expect(isLocalNetworkUrl('http://192.168.0.10:11435/v1')).toBe(true)
        expect(isLocalNetworkUrl('http://localhost:8080')).toBe(true)
        expect(isLocalNetworkUrl('http://[fd00::1]:4000/v1')).toBe(true)
        expect(isLocalNetworkUrl('http://my-box.local/v1/chat/completions')).toBe(true)
        expect(isLocalNetworkUrl('http://litellm:4000/v1/chat/completions')).toBe(true)
    })

    it('rejects public URLs', () => {
        expect(isLocalNetworkUrl('https://api.openai.com/v1/chat/completions')).toBe(false)
        expect(isLocalNetworkUrl('https://example.com')).toBe(false)
    })

    it('rejects invalid URLs', () => {
        expect(isLocalNetworkUrl('')).toBe(false)
        expect(isLocalNetworkUrl('not-a-url')).toBe(false)
    })
})

// 아래부터는 원본 코드를 따라 손으로 만든 경계 입력이다.
describe('isLocalNetworkHost 경계', () => {
    it('빈 문자열과 공백뿐인 문자열은 false', () => {
        expect(isLocalNetworkHost('')).toBe(false)
        expect(isLocalNetworkHost('   ')).toBe(false)
    })

    it('앞뒤 공백과 대문자를 정리한다', () => {
        expect(isLocalNetworkHost('  LOCALHOST ')).toBe(true)
    })

    it('대괄호와 존 ID(%) 를 벗긴다', () => {
        expect(isLocalNetworkHost('[::1]')).toBe(true)
        expect(isLocalNetworkHost('fe80::1%eth0')).toBe(true)
    })

    it('172 대역은 16~31 만', () => {
        expect(isLocalNetworkHost('172.15.0.1')).toBe(false)
        expect(isLocalNetworkHost('172.16.0.1')).toBe(true)
        expect(isLocalNetworkHost('172.31.0.1')).toBe(true)
        expect(isLocalNetworkHost('172.32.0.1')).toBe(false)
    })

    it('169.254 만 링크 로컬이고 169.253 은 아니다', () => {
        expect(isLocalNetworkHost('169.254.0.1')).toBe(true)
        expect(isLocalNetworkHost('169.253.0.1')).toBe(false)
    })

    it('IPv4 모양이 아니면 사설 대역으로 치지 않는다', () => {
        expect(isLocalNetworkHost('10.0.0')).toBe(false)
        expect(isLocalNetworkHost('10.0.0.256')).toBe(false)
        expect(isLocalNetworkHost('10.0.0.1.1')).toBe(false)
        expect(isLocalNetworkHost('10.0.0.a')).toBe(false)
    })

    it('점이 없는 이름은 모두 로컬로 본다 (글자, 숫자, _, - 만)', () => {
        expect(isLocalNetworkHost('model_server-1')).toBe(true)
        expect(isLocalNetworkHost('a.b')).toBe(false)
        expect(isLocalNetworkHost('a b')).toBe(false)
    })

    it('fc00::/7 와 fe80::/10 의 경계', () => {
        expect(isLocalNetworkHost('fbff::1')).toBe(false)
        expect(isLocalNetworkHost('fc00::1')).toBe(true)
        expect(isLocalNetworkHost('fdff::1')).toBe(true)
        expect(isLocalNetworkHost('fe00::1')).toBe(false)
        expect(isLocalNetworkHost('fe80::1')).toBe(true)
        expect(isLocalNetworkHost('febf::1')).toBe(true)
        expect(isLocalNetworkHost('fec0::1')).toBe(false)
    })

    it('콜론으로 시작하는 ::2 는 첫 조각이 비어 false', () => {
        expect(isLocalNetworkHost('::2')).toBe(false)
    })

    it('첫 조각이 16진수가 아니면 false', () => {
        expect(isLocalNetworkHost('zzzz::1')).toBe(false)
    })
})

describe('isLocalNetworkUrl 경계', () => {
    it('IPv6 URL 의 대괄호를 벗겨 판정한다', () => {
        expect(isLocalNetworkUrl('http://[::1]:3000/')).toBe(true)
        expect(isLocalNetworkUrl('http://[2001:4860:4860::8888]/')).toBe(false)
    })

    it('0.0.0.0 은 로컬', () => {
        expect(isLocalNetworkUrl('http://0.0.0.0:8000')).toBe(true)
    })
})
