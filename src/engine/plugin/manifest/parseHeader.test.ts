import { describe, expect, it } from 'vitest'
import { checkPluginApiVersion, parsePluginHeader } from './parseHeader'
import { compareVersions } from './versions'

// 기대값은 원본 reference/src/ts/plugins/plugins.svelte.ts:51-62, 157-361 을 읽고 구했다.
function ok(code: string) {
    const r = parsePluginHeader(code)
    if (!r.ok) throw new Error('해석 실패: ' + r.message)
    return r
}
function fail(code: string) {
    const r = parsePluginHeader(code)
    if (r.ok) throw new Error('실패해야 하는데 성공했다')
    return r
}

describe('compareVersions', () => {
    it('앞자리부터 숫자로 비교하고 없는 자리는 0 이다', () => {
        expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
        expect(compareVersions('1.0', '1.0.0')).toBe(0)
        expect(compareVersions('1.2.0', '1.1.9')).toBe(1)
        expect(compareVersions('1.10', '1.9')).toBe(1)
        expect(compareVersions('0.0.1', '0.1')).toBe(-1)
        expect(compareVersions('2', '1.99.99')).toBe(1)
    })
    it('숫자가 아닌 자리(NaN)는 0 으로 본다', () => {
        expect(compareVersions('1.x.3', '1.0.3')).toBe(0)
        expect(compareVersions('abc', '0')).toBe(0)
    })
})

describe('parsePluginHeader 정상', () => {
    it('이름만 있는 최소 머리말: 기본값과 API 판 2.0', () => {
        const r = ok('//@name Hello\ncode')
        expect(r.header).toEqual({
            name: 'Hello',
            displayName: undefined,
            arguments: {},
            realArg: {},
            argMeta: {},
            customLink: [],
            updateURL: '',
            versionOfPlugin: '',
            apiVersion: '2.0',
            allowedIPC: [],
        })
        expect(r.warnings).toEqual([])
    })

    it('이름의 앞뒤 공백은 지운다', () => {
        expect(ok('//@name    Spaced Name   \n').header.name).toBe('Spaced Name')
    })

    it('같은 //@name 이 여러 번이면 마지막 것을 쓴다', () => {
        expect(ok('//@name A\n//@name B\n').header.name).toBe('B')
    })

    it('표시 이름: //@display-name 뒤 한 글자를 건너뛰고 나머지를 trim', () => {
        expect(ok('//@name A\n//@display-name  My Display \n').header.displayName).toBe('My Display')
        // 한 글자(구분 공백)만 건너뛴다: 접두어 바로 뒤에 글자가 오면 첫 글자가 잘린다
        expect(ok('//@name A\n//@display-nameXYZ\n').header.displayName).toBe('YZ')
    })

    it('API 판: 지원하는 첫 값을 쓰고 지원하지 않는 값은 경고를 남긴다', () => {
        const r = ok('//@name A\n//@api 4.0 3.0 2.1')
        expect(r.header.apiVersion).toBe('3.0')
        expect(r.warnings).toEqual(['Plugin API version "4.0" is not supported.'])
        expect(ok('//@name A\n//@api 2.1').header.apiVersion).toBe('2.1')
        expect(ok('//@name A\n//@api 9').header.apiVersion).toBe('2.0')
        // //@api 줄이 여러 개이면 뒤의 것이 이긴다
        expect(ok('//@name A\n//@api 2.1\n//@api 3.0').header.apiVersion).toBe('3.0')
    })

    it('링크: 설명이 없으면 hoverText 는 undefined, 있으면 나머지 글', () => {
        const r = ok('//@name A\n//@link https://a.example\n//@link https://b.example hello  world ')
        expect(r.header.customLink).toEqual([
            { link: 'https://a.example', hoverText: undefined },
            { link: 'https://b.example', hoverText: 'hello  world' },
        ])
    })

    it('인자: int 는 0, string 은 빈 글이 기본값이고 //@risu-arg 도 같다', () => {
        const r = ok('//@name A\n//@arg count int\n//@risu-arg title string')
        expect(r.header.arguments).toEqual({ count: 'int', title: 'string' })
        expect(r.header.realArg).toEqual({ count: 0, title: '' })
        expect(r.header.argMeta).toEqual({})
    })

    it('인자 설명과 {{키::값}} 메타', () => {
        const r = ok('//@name A\n//@arg model string {{type::select}} {{flag}} the description')
        expect(r.header.argMeta).toEqual({ model: { type: 'select', flag: '1', description: 'the description' } })
        // 설명이 메타만이면 description 은 없다
        const r2 = ok('//@name A\n//@arg model string {{only:val}}')
        expect(r2.header.argMeta).toEqual({ model: { only: 'val' } })
    })

    it('같은 이름의 인자를 다시 쓰면 덮어쓴다', () => {
        const r = ok('//@name A\n//@arg x int\n//@arg x string')
        expect(r.header.arguments).toEqual({ x: 'string' })
        expect(r.header.realArg).toEqual({ x: '' })
    })

    it('업데이트 주소와 버전', () => {
        const r = ok('//@name A\n//@version 1.2.3\n//@update-url https://example.com/a.js')
        expect(r.header.updateURL).toBe('https://example.com/a.js')
        expect(r.header.versionOfPlugin).toBe('1.2.3')
    })

    it('버전만 있고 업데이트 주소가 없어도 된다', () => {
        expect(ok('//@name A\n//@version 0.0.1').header.versionOfPlugin).toBe('0.0.1')
    })

    it('//@allowed-ipc 는 줄마다 이어 붙인다', () => {
        const r = ok('//@name A\n//@allowed-ipc one two\n//@allowed-ipc three')
        expect(r.header.allowedIPC).toEqual(['one', 'two', 'three'])
    })

    it('윈도 줄바꿈(\\r\\n)이면 이름 줄 끝의 \\r 이 trim 되어 이름은 같다', () => {
        expect(ok('//@name A\r\n//@api 3.0\r\n').header.name).toBe('A')
    })

    it('머리말 줄은 줄 맨 앞에서 시작해야 한다', () => {
        const r = fail('  //@name A\n')
        expect(r.message).toBe('plugin name not found, did you put it correctly?')
    })

    it('//@version 은 500 바이트 안에서 끝나야 한다: 500 은 허용, 501 은 오류', () => {
        // 앞부분(첫 줄 포함)이 정확히 500 바이트가 되도록 채운다
        const versionLine = '//@version 1.0.0'
        const nameLine = '//@name A\n'
        const filler = '//' + 'x'.repeat(500 - nameLine.length - versionLine.length - 3) + '\n'
        const okCode = nameLine + filler + versionLine
        expect(new TextEncoder().encode(okCode.slice(0, okCode.indexOf('//@version')) + versionLine).length).toBe(500)
        expect(ok(okCode).header.versionOfPlugin).toBe('1.0.0')
        const tooLong = nameLine + filler + 'x\n' + versionLine
        expect(fail(tooLong).message).toBe('plugin version declaration must be within the first 512 Bytes of the file for proper parsing. move //@version line to the top of the file.')
    })

    it('//@version 위치는 바이트(UTF-8)로 센다', () => {
        const nameLine = '//@name A\n'
        const versionLine = '//@version 1.0.0'
        // 한글 한 글자는 3바이트: 글자 수로는 500 이하이지만 바이트로는 넘는다
        const filler = '//' + '가'.repeat(170) + '\n'
        const code = nameLine + filler + versionLine
        expect(code.slice(0, code.indexOf('//@version')).length + versionLine.length).toBeLessThan(500)
        expect(fail(code).message).toContain('plugin version declaration must be within the first 512 Bytes')
    })
})

describe('parsePluginHeader 오류(원본 문구 그대로)', () => {
    it('//@name 뒤가 비어 있다', () => {
        const r = fail('//@name')
        expect(r.message).toBe('plugin name must be longer than 0, did you put it correctly?')
    })

    it('이름이 없다', () => {
        expect(fail('console.log(1)').message).toBe('plugin name not found, did you put it correctly?')
        expect(fail('//@name   \n').message).toBe('plugin name not found, did you put it correctly?')
    })

    it('//@display-name 뒤가 비어 있다', () => {
        const r = fail('//@name A\n//@display-name')
        expect(r.message).toBe('plugin display name must be longer than 0, did you put it correctly?')
        expect(r.name).toBe('A')
    })

    it('링크가 비었거나 https 가 아니다', () => {
        expect(fail('//@name A\n//@link').message).toBe('plugin link is empty, did you put it correctly?')
        expect(fail('//@name A\n//@link ').message).toBe('plugin link is empty, did you put it correctly?')
        expect(fail('//@name A\n//@link http://a.example').message).toBe('plugin link must start with https, did you check it?')
    })

    it('인자가 모자라거나 모르는 형이다', () => {
        expect(fail('//@name A\n//@arg only').message).toBe('plugin argument is incorrect, did you put space in argument name?')
        expect(fail('//@name A\n//@arg x float').message).toBe('plugin argument type is "float", which is an unknown type.')
    })

    it('업데이트 주소가 https 가 아니거나 주소가 아니다', () => {
        expect(fail('//@name A\n//@update-url http://a.example/x.js').message).toBe('plugin update URL must start with https, did you put it correctly?')
        expect(fail('//@name A\n//@update-url not-a-url').message).toBe('plugin update URL is not a valid URL, did you put it correctly?')
        expect(fail('//@name A\n//@update-url').message).toBe('plugin update URL is not a valid URL, did you put it correctly?')
    })

    it('업데이트 주소가 있는데 버전이 없다', () => {
        const r = fail('//@name A\n//@update-url https://a.example/x.js')
        expect(r.message).toBe('plugin version not found, did you put it correctly? It is required when update URL is provided.')
    })

    it('버전이 0.0.1 보다 낮다', () => {
        expect(fail('//@name A\n//@version 0.0.0').message).toBe('plugin version must be at least 0.0.1')
        expect(fail('//@name A\n//@version 0.0.0.5').message).toBe('plugin version must be at least 0.0.1')
    })

    it('//@allowed-ipc 뒤에 아무것도 없다', () => {
        expect(fail('//@name A\n//@allowed-ipc').message).toBe('plugin allowed IPC declaration is incorrect, did you put space after //@allowed-ipc?')
    })

    it('첫 오류에서 멈추고, 그때까지 읽은 이름을 돌려준다', () => {
        const r = fail('//@name First\n//@link http://x\n//@name Second\n//@arg')
        expect(r.message).toBe('plugin link must start with https, did you check it?')
        expect(r.name).toBe('First')
    })

    it('오류를 만나기 전까지의 경고를 함께 돌려준다', () => {
        const r = fail('//@name A\n//@api 7\n//@arg')
        expect(r.warnings).toEqual(['Plugin API version "7" is not supported.'])
    })

    it('앞쪽 //@name 줄이 비어 있어도 첫 줄에서 바로 오류가 난다(미리 읽은 이름이 아니라 순서대로 본다)', () => {
        const r = fail('//@name\n//@name Later')
        expect(r.message).toBe('plugin name must be longer than 0, did you put it correctly?')
        expect(r.name).toBe('')
    })
})

describe('checkPluginApiVersion', () => {
    it('2.1, 2.0 은 원본 문구로 막고 3.0 은 통과', () => {
        expect(checkPluginApiVersion('2.1')).toBe('Your plugin specifies API version 2.1, which is outdated and no longer supported. Please update your plugin to use at least API version 3.0.')
        expect(checkPluginApiVersion('2.0')).toBe('Your code does not include //@api or specifies API version 2.0, which is outdated. Please update your plugin to use at least API version 3.0.')
        expect(checkPluginApiVersion('3.0')).toBeNull()
    })
})
