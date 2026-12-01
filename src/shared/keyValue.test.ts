import { describe, expect, it } from 'vitest'
import { isKnownUri, parseKeyValue, parseToggleSyntax } from './keyValue'

describe('isKnownUri', () => {
    it('알려진 접두사', () => {
        expect(isKnownUri('http://x')).toBe(true)
        expect(isKnownUri('https://x')).toBe(true)
        expect(isKnownUri('ccdefault:')).toBe(true)
        expect(isKnownUri('embeded://a')).toBe(true)
    })
    it('대소문자와 철자를 가린다 (원본의 embeded 철자 그대로)', () => {
        expect(isKnownUri('HTTP://x')).toBe(false)
        expect(isKnownUri('embedded://a')).toBe(false)
        expect(isKnownUri('')).toBe(false)
        expect(isKnownUri('ftp://x')).toBe(false)
    })
})

describe('parseKeyValue', () => {
    it('빈 입력은 []', () => {
        expect(parseKeyValue('')).toEqual([])
        expect(parseKeyValue(undefined as unknown as string)).toEqual([])
    })
    it('줄마다 key=value', () => {
        expect(parseKeyValue('a=b\nc=d')).toEqual([['a', 'b'], ['c', 'd']])
    })
    it('= 가 둘 이상이면 두 번째 조각까지만 값이다', () => {
        expect(parseKeyValue('a=b=c')).toEqual([['a', 'b']])
    })
    it('키나 값이 비면 버린다', () => {
        expect(parseKeyValue('a=\n=b\nc\n\nd=e')).toEqual([['d', 'e']])
    })
    it('\\r 은 값에 남는다', () => {
        expect(parseKeyValue('a=b\r\nc=d')).toEqual([['a', 'b\r'], ['c', 'd']])
    })
})

describe('parseToggleSyntax', () => {
    it('빈 입력은 []', () => {
        expect(parseToggleSyntax('')).toEqual([])
        expect(parseToggleSyntax(undefined as unknown as string)).toEqual([])
    })
    it('type 이 없으면 type undefined, options []', () => {
        expect(parseToggleSyntax('k=v')).toStrictEqual([{ key: 'k', value: 'v', type: undefined, options: [] }])
    })
    it('select 는 options 를 쉼표로 나눈다', () => {
        expect(parseToggleSyntax('k=v=select=a,b')).toStrictEqual([
            { key: 'k', value: 'v', type: 'select', options: ['a', 'b'] },
        ])
    })
    it('text, textarea 는 유지하고, 모르는 type 은 undefined', () => {
        expect(parseToggleSyntax('a=b=text\nc=d=textarea\ne=f=bogus')).toStrictEqual([
            { key: 'a', value: 'b', type: 'text', options: [] },
            { key: 'c', value: 'd', type: 'textarea', options: [] },
            { key: 'e', value: 'f', type: undefined, options: [] },
        ])
    })
    it('group, groupEnd, divider 는 children [] 를 달고 값이 비어도 들어간다', () => {
        expect(parseToggleSyntax('g=title=group\nx=y=groupEnd\n==divider')).toStrictEqual([
            { key: 'g', value: 'title', type: 'group', children: [] },
            { key: 'x', value: 'y', type: 'groupEnd', children: [] },
            { key: '', value: '', type: 'divider', children: [] },
        ])
    })
    it('caption 은 값이 있어야 하고 children 이 없다', () => {
        expect(parseToggleSyntax('k=v=caption')).toStrictEqual([{ key: 'k', value: 'v', type: 'caption' }])
        expect(parseToggleSyntax('k==caption')).toStrictEqual([])
    })
    it('키나 값이 없는 줄은 버린다', () => {
        expect(parseToggleSyntax('a\n=b\nc=\n')).toStrictEqual([])
    })
})
