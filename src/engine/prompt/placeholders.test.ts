import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { getAuthorNoteDefaultText } from './authorNote'
import { replacePlaceholders } from './placeholders'

// 기대값은 원본 reference/src/ts/util.ts:101-108,362-376 을 따라 손으로 구했다.

describe('replacePlaceholders', () => {
    it('{{char}} 의 모든 쓰는 법을 대소문자 구분 없이 캐릭터 이름으로 바꾼다', () => {
        expect(replacePlaceholders('{{char}} {{Char}} {{CHAR}} <Char> <char> <CHAR>', 'Ann', 'Bob'))
            .toBe('Ann Ann Ann Ann Ann Ann')
    })
    it('{{user}} 를 사용자 이름으로 바꾼다', () => {
        expect(replacePlaceholders('{{user}} {{User}} <USER> <user>', 'Ann', 'Bob')).toBe('Bob Bob Bob Bob')
    })
    it('setvar, getvar 는 지운다', () => {
        expect(replacePlaceholders('a{{setvar::x::1}}b{{getvar::x}}c', 'Ann', 'Bob')).toBe('abc')
    })
    it('캐릭터 이름 안의 {{user}} 도 이어서 바뀐다(순서가 char, user, var)', () => {
        expect(replacePlaceholders('{{char}}', '{{user}}', 'Bob')).toBe('Bob')
    })
    it('이름에 $& 가 있으면 바꿔치기 규칙이 적용된다', () => {
        expect(replacePlaceholders('x{{char}}y', 'a$&b', 'Bob')).toBe('xa{{char}}by')
    })
    it('해당 없는 글은 그대로', () => {
        expect(replacePlaceholders('{{random}} hi', 'A', 'B')).toBe('{{random}} hi')
    })
})

describe('getAuthorNoteDefaultText', () => {
    it('프롬프트 틀이 없으면 빈 문자열', () => {
        expect(getAuthorNoteDefaultText({})).toBe('')
        expect(getAuthorNoteDefaultText({ promptTemplate: [] })).toBe('')
    })
    it('첫 authornote 항목의 기본 글', () => {
        const db: Pick<Database, 'promptTemplate'> = {
            promptTemplate: [
                { type: 'plain', type2: 'main', text: 't', role: 'system' },
                { type: 'authornote', defaultText: 'DEF1' },
                { type: 'authornote', defaultText: 'DEF2' },
            ],
        }
        expect(getAuthorNoteDefaultText(db)).toBe('DEF1')
    })
    it('기본 글이 없으면 빈 문자열', () => {
        expect(getAuthorNoteDefaultText({ promptTemplate: [{ type: 'authornote' }] })).toBe('')
    })
})
