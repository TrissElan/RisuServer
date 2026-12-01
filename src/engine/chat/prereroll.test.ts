import { describe, expect, test } from 'vitest'
import { createPrereroller } from './prereroll'

describe('prereroll', () => {
    test('등록 전에는 null', () => {
        const p = createPrereroller()
        expect(p.Prereroll('g')).toBeNull()
        expect(p.PreUnreroll('g')).toBeNull()
    })

    test('Prereroll 은 index 를 하나 올려 다음 값을 주고, 끝나면 null', () => {
        const p = createPrereroller()
        p.addRerolls('g', ['a', 'b', 'c'])
        expect(p.Prereroll('g')).toBe('b')
        expect(p.Prereroll('g')).toBe('c')
        expect(p.Prereroll('g')).toBeNull()
        // 끝을 넘긴 뒤에도 index 는 계속 올라간다(원본 그대로). 3 에서 2 로 내려가 'c'
        expect(p.PreUnreroll('g')).toBe('c')
    })

    test('PreUnreroll 은 index 를 내리고, 0 아래면 null 이며 index 를 바꾸지 않는다', () => {
        const p = createPrereroller()
        p.addRerolls('g', ['a', 'b', 'c'])
        expect(p.PreUnreroll('g')).toBeNull()
        expect(p.Prereroll('g')).toBe('b')
        expect(p.PreUnreroll('g')).toBe('a')
        expect(p.PreUnreroll('g')).toBeNull()
        expect(p.Prereroll('g')).toBe('b')
    })

    test('addRerolls 를 다시 부르면 index 가 0 으로 돌아간다', () => {
        const p = createPrereroller()
        p.addRerolls('g', ['a', 'b'])
        p.Prereroll('g')
        p.addRerolls('g', ['x', 'y'])
        expect(p.Prereroll('g')).toBe('y')
    })

    test('만든 객체마다 상태가 따로다', () => {
        const p1 = createPrereroller()
        const p2 = createPrereroller()
        p1.addRerolls('g', ['a', 'b'])
        expect(p2.Prereroll('g')).toBeNull()
    })
})
