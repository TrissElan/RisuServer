import { describe, expect, it } from 'vitest'
import { parseCookies, serializeCookie } from './cookies'
import { mediaContentType, parseRange } from './media'
import { isOriginAllowed } from './origin'
import { clientAddress, compileTrust, isSecureRequest, parseForwarded, resolveClientAddress } from './trustProxy'

describe('쿠키', () => {
    it('Cookie 머리를 읽는다(같은 이름은 처음 것, 따옴표는 벗긴다)', () => {
        const jar = parseCookies('a=1; b="two"; a=3; =x; novalue; c=')
        expect(jar.get('a')).toBe('1')
        expect(jar.get('b')).toBe('two')
        expect(jar.get('c')).toBe('')
        expect(jar.has('novalue')).toBe(false)
        expect(parseCookies(undefined).size).toBe(0)
    })

    it('HttpOnly, SameSite=Strict 쿠키를 만든다', () => {
        expect(serializeCookie('risu-auth', 'abc', { maxAgeSec: 60.9, secure: true })).toBe('risu-auth=abc; Path=/; HttpOnly; SameSite=Strict; Max-Age=60; Secure')
        expect(serializeCookie('s', 'x')).toBe('s=x; Path=/; HttpOnly; SameSite=Strict')
    })

    it('쿠키 값에 줄바꿈이나 ; 가 들어가는 것을 막는다', () => {
        expect(() => serializeCookie('a', 'x; Domain=evil')).toThrow()
        expect(() => serializeCookie('a', 'x\r\nSet-Cookie: b=1')).toThrow()
        expect(() => serializeCookie('a b', 'x')).toThrow()
    })
})

describe('Origin 검사', () => {
    const base = { origin: undefined, secFetchSite: undefined, host: 'example.com:6001', allowedOrigins: [] as string[] }

    it('Origin 이 Host 와 같은 출처면 받고, 다르면 거절한다', () => {
        expect(isOriginAllowed({ ...base, origin: 'http://example.com:6001' })).toBe(true)
        expect(isOriginAllowed({ ...base, origin: 'https://EXAMPLE.com:6001' })).toBe(true)
        expect(isOriginAllowed({ ...base, origin: 'http://example.com:6002' })).toBe(false)
        expect(isOriginAllowed({ ...base, origin: 'http://evil.example' })).toBe(false)
        expect(isOriginAllowed({ ...base, origin: 'null' })).toBe(false)
        expect(isOriginAllowed({ ...base, origin: 'not a url' })).toBe(false)
        expect(isOriginAllowed({ ...base, origin: 'file://example.com:6001' })).toBe(false)
        expect(isOriginAllowed({ ...base, origin: 'http://example.com:6001', host: undefined })).toBe(false)
    })

    it('Origin 이 없으면 Sec-Fetch-Site 가 있을 때만 따진다', () => {
        expect(isOriginAllowed(base)).toBe(true)
        expect(isOriginAllowed({ ...base, secFetchSite: 'same-origin' })).toBe(true)
        expect(isOriginAllowed({ ...base, secFetchSite: 'none' })).toBe(true)
        expect(isOriginAllowed({ ...base, secFetchSite: 'cross-site' })).toBe(false)
        expect(isOriginAllowed({ ...base, secFetchSite: 'same-site' })).toBe(false)
    })

    it('허용 목록의 출처는 받는다', () => {
        expect(isOriginAllowed({ ...base, origin: 'https://front.example', allowedOrigins: ['https://front.example'] })).toBe(true)
        expect(isOriginAllowed({ ...base, origin: 'https://front.example:1', allowedOrigins: ['https://front.example'] })).toBe(false)
    })
})

describe('요청 주소(TRUST_PROXY)', () => {
    const req = (forwarded: string | undefined, remote = '10.0.0.9', encrypted = false, proto?: string) => ({
        headers: { 'x-forwarded-for': forwarded, 'x-forwarded-proto': proto },
        socket: { remoteAddress: remote, encrypted },
    }) as never

    it('신뢰 설정이 없으면(undefined, false, 빈 글, 빈 배열) 소켓 주소만 쓴다', () => {
        for (const value of [undefined, false, '', [] as string[]]) {
            expect(clientAddress(req('1.1.1.1'), compileTrust(value))).toBe('10.0.0.9')
        }
    })

    it('X-Forwarded-For 를 쉼표로 나누고 앞뒤 공백을 지운다(오른쪽부터)', () => {
        expect(parseForwarded('1.1.1.1, 2.2.2.2 ,3.3.3.3')).toEqual(['3.3.3.3', '2.2.2.2', '1.1.1.1'])
        expect(parseForwarded('')).toEqual([])
        expect(parseForwarded(' , a,, b ')).toEqual(['b', 'a'])
    })

    it('숫자는 소켓 쪽에서 센 홉 수만큼만 믿는다(1 홉, 2 홉)', () => {
        const header = '1.1.1.1, 2.2.2.2'
        expect(clientAddress(req(header), compileTrust(1))).toBe('2.2.2.2')
        expect(clientAddress(req(header), compileTrust(2))).toBe('1.1.1.1')
        expect(clientAddress(req(header), compileTrust(5))).toBe('1.1.1.1')
        expect(clientAddress(req(header), compileTrust(0))).toBe('10.0.0.9')
        expect(clientAddress(req(undefined), compileTrust(2))).toBe('10.0.0.9')
    })

    it('true 는 모두 믿어 X-Forwarded-For 의 맨 앞 주소를 쓴다', () => {
        expect(clientAddress(req('1.1.1.1, 2.2.2.2'), compileTrust(true))).toBe('1.1.1.1')
        expect(clientAddress(req(undefined), compileTrust(true))).toBe('10.0.0.9')
    })

    it('loopback 이름: 소켓이 loopback 일 때만 머리를 믿는다', () => {
        const trust = compileTrust('loopback')
        expect(clientAddress(req('1.1.1.1', '127.0.0.1'), trust)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '::1'), trust)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '10.0.0.9'), trust)).toBe('10.0.0.9')
        // IPv4 대응 IPv6 로 온 소켓도 loopback 으로 믿는다
        expect(clientAddress(req('1.1.1.1', '::ffff:127.0.0.1'), trust)).toBe('1.1.1.1')
    })

    it('쉼표로 나눈 목록과 범위: 10.0.0.0/8, 127.0.0.1', () => {
        const trust = compileTrust('10.0.0.0/8, 127.0.0.1')
        expect(clientAddress(req('1.1.1.1, 10.2.3.4', '127.0.0.1'), trust)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '10.1.1.1'), trust)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '11.0.0.1'), trust)).toBe('11.0.0.1')
        // 믿는 주소 사이에 믿지 않는 주소가 끼면 거기서 끊는다
        expect(clientAddress(req('1.1.1.1, 9.9.9.9, 10.0.0.2', '10.0.0.1'), trust)).toBe('9.9.9.9')
    })

    it('uniquelocal, linklocal 이름과 IPv6 범위', () => {
        const unique = compileTrust('uniquelocal')
        expect(clientAddress(req('1.1.1.1', '192.168.1.5'), unique)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', 'fd00::1'), unique)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '172.32.0.1'), unique)).toBe('172.32.0.1')
        expect(clientAddress(req('1.1.1.1', 'fe80::1'), compileTrust('linklocal'))).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '2001:db8::5'), compileTrust('2001:db8::/32'))).toBe('1.1.1.1')
    })

    it('배열 값도 받는다', () => {
        expect(clientAddress(req('1.1.1.1', '10.0.0.9'), compileTrust(['loopback', '10.0.0.0/8']))).toBe('1.1.1.1')
    })

    it('넷마스크 표기: 255.255.0.0', () => {
        const trust = compileTrust('10.1.0.0/255.255.0.0')
        expect(clientAddress(req('1.1.1.1', '10.1.200.3'), trust)).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '10.2.0.1'), trust)).toBe('10.2.0.1')
        expect(() => compileTrust('10.0.0.0/255.0.255.0')).toThrow('invalid range on address: 10.0.0.0/255.0.255.0')
    })

    it('잘못된 값이면 TypeError(원본에서는 서버가 뜨지 않는다)', () => {
        expect(() => compileTrust('true')).toThrow(new TypeError('invalid IP address: true'))
        expect(() => compileTrust('10.0.0.1/33')).toThrow('invalid range on address: 10.0.0.1/33')
        expect(() => compileTrust('10.0.0.1/0')).toThrow('invalid range on address: 10.0.0.1/0')
        expect(() => compileTrust('::1/129')).toThrow('invalid range on address: ::1/129')
        expect(() => compileTrust('10.0.0.1/abc')).toThrow('invalid range on address: 10.0.0.1/abc')
        expect(() => compileTrust('loopback, nope')).toThrow('invalid IP address: nope')
    })

    it('IPv4 의 여러 표기와 IPv6 영역 이름을 ipaddr.js 처럼 받는다', () => {
        // 한 덩어리 값, 8진수, 16진수
        expect(clientAddress(req('1.1.1.1', '127.0.0.1'), compileTrust('2130706433'))).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '127.0.0.1'), compileTrust('0177.0.0.01'))).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '127.0.0.1'), compileTrust('0x7f.0.0.1'))).toBe('1.1.1.1')
        expect(() => compileTrust('256.0.0.1')).toThrow('invalid IP address: 256.0.0.1')
        expect(clientAddress(req('1.1.1.1', 'fe80::1%eth0'), compileTrust('fe80::/10'))).toBe('1.1.1.1')
        expect(clientAddress(req('1.1.1.1', '::ffff:10.0.0.9'), compileTrust('10.0.0.0/8'))).toBe('1.1.1.1')
        expect(() => compileTrust('1::2::3')).toThrow('invalid IP address: 1::2::3')
    })

    it('소켓에 주소가 없으면 resolveClientAddress 는 undefined, clientAddress 는 unknown', () => {
        const none = { headers: {}, socket: { remoteAddress: undefined } } as never
        expect(resolveClientAddress(none, compileTrust(undefined))).toBeUndefined()
        expect(clientAddress(none, compileTrust(undefined))).toBe('unknown')
    })

    it('https 판단: 소켓이 TLS 이거나, 프록시를 믿는 소켓일 때 X-Forwarded-Proto 의 첫 값이 https', () => {
        expect(isSecureRequest(req(undefined, '1.1.1.1', true), compileTrust(undefined))).toBe(true)
        expect(isSecureRequest(req(undefined, '1.1.1.1', false, 'https'), compileTrust(undefined))).toBe(false)
        expect(isSecureRequest(req(undefined, '1.1.1.1', false, 'https, http'), compileTrust(true))).toBe(true)
        expect(isSecureRequest(req(undefined, '1.1.1.1', false, 'http'), compileTrust(true))).toBe(false)
        // 믿지 않는 소켓이 보낸 머리는 무시한다
        expect(isSecureRequest(req(undefined, '8.8.8.8', false, 'https'), compileTrust('loopback'))).toBe(false)
        expect(isSecureRequest(req(undefined, '127.0.0.1', false, 'https'), compileTrust('loopback'))).toBe(true)
        // 머리가 없으면 소켓 기준
        expect(isSecureRequest(req(undefined, '127.0.0.1', true), compileTrust('loopback'))).toBe(true)
        expect(isSecureRequest(req(undefined, '127.0.0.1', false), compileTrust('loopback'))).toBe(false)
    })
})

describe('에셋·인레이 응답 도우미', () => {
    it('확장자로 content-type 을 정하고 모르면 undefined', () => {
        expect(mediaContentType('assets/a.PNG')).toBe('image/png')
        expect(mediaContentType('assets/a.jpeg')).toBe('image/jpeg')
        expect(mediaContentType('assets/x/y.m4a')).toBe('audio/mp4')
        expect(mediaContentType('assets/a.webm')).toBe('video/webm')
        expect(mediaContentType('assets/a.bin')).toBeUndefined()
        expect(mediaContentType('assets/noext')).toBeUndefined()
        expect(mediaContentType('assets.d/noext')).toBeUndefined()
        expect(mediaContentType('assets/a.constructor')).toBeUndefined()
    })

    it('Range: 한 구간만 받고, 맞출 수 없으면 unsatisfiable, 모양이 틀리거나 여러 구간이면 none', () => {
        expect(parseRange(undefined, 10)).toEqual({ kind: 'none' })
        expect(parseRange('bytes=2-5', 10)).toEqual({ kind: 'range', start: 2, end: 5 })
        expect(parseRange('bytes=2-', 10)).toEqual({ kind: 'range', start: 2, end: 9 })
        expect(parseRange('bytes=-3', 10)).toEqual({ kind: 'range', start: 7, end: 9 })
        expect(parseRange('bytes=-30', 10)).toEqual({ kind: 'range', start: 0, end: 9 })
        expect(parseRange('bytes=5-500', 10)).toEqual({ kind: 'range', start: 5, end: 9 })
        expect(parseRange('bytes=10-', 10)).toEqual({ kind: 'unsatisfiable' })
        expect(parseRange('bytes=-0', 10)).toEqual({ kind: 'unsatisfiable' })
        expect(parseRange('bytes=0-', 0)).toEqual({ kind: 'unsatisfiable' })
        expect(parseRange('bytes=0-1,4-5', 10)).toEqual({ kind: 'none' })
        expect(parseRange('bytes=5-2', 10)).toEqual({ kind: 'none' })
        expect(parseRange('bytes=-', 10)).toEqual({ kind: 'none' })
        expect(parseRange('items=0-1', 10)).toEqual({ kind: 'none' })
        expect(parseRange('bytes=a-b', 10)).toEqual({ kind: 'none' })
    })
})
