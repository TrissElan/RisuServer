import { describe, expect, it } from 'vitest'
import type { OpenAIChat } from '../../domain/chat'
import type { NAISettings } from '../../domain/modelparams'
import { NovelAIBadWordIds, stringlizeNAIChat } from './nai'
import type { NAIStringlizeContext } from './nai'

function naiSettings(over: Partial<NAISettings> = {}): NAISettings {
    return {
        topK: 0, topP: 0, topA: 0, tailFreeSampling: 0, repetitionPenalty: 0, repetitionPenaltyRange: 0,
        repetitionPenaltySlope: 0, repostitionPenaltyPresence: 0, seperator: '', frequencyPenalty: 0,
        presencePenalty: 0, typicalp: 0, starter: '',
        ...over,
    }
}

function ctx(over: { naiSettings?: Partial<NAISettings>, appendName?: boolean, adventure?: boolean, userName?: string } = {}): NAIStringlizeContext {
    return {
        userName: over.userName ?? 'Bob',
        db: {
            NAIsettings: naiSettings(over.naiSettings),
            NAIappendName: over.appendName,
            NAIadventure: over.adventure,
        },
    }
}

const msg = (role: OpenAIChat['role'], content: string, extra: Partial<OpenAIChat> = {}): OpenAIChat => ({ role, content, ...extra })

describe('stringlizeNAIChat', () => {
    const list = [msg('system', '[Start a new chat]'), msg('user', 'hello'), msg('assistant', 'hi'), msg('system', 'sys')]

    it('이름과 모험 표시를 모두 켠 경우', () => {
        expect(stringlizeNAIChat(ctx({ appendName: true, adventure: true }), list, 'Alice', false))
            .toBe('⁂\n> Bob: hello\nAlice: hi\nsys\nAlice:')
    })

    it('이름과 모험 표시를 끈 경우: 내용만, 끝에 구분자 + 캐릭터 이름', () => {
        expect(stringlizeNAIChat(ctx(), list, 'Alice', false)).toBe('⁂\nhello\nhi\nsys\nAlice:')
    })

    it('모험 표시만 켜면 사용자 메시지에 "> " 만 붙는다', () => {
        expect(stringlizeNAIChat(ctx({ adventure: true }), [msg('user', 'go')], 'A', true)).toBe('> go')
    })

    it('이름만 켜면 사용자 메시지에 "이름: " 만 붙는다', () => {
        expect(stringlizeNAIChat(ctx({ appendName: true }), [msg('user', 'go')], 'A', true)).toBe('Bob: go')
    })

    it('continued 이면 끝 항목이 없다', () => {
        expect(stringlizeNAIChat(ctx(), [msg('assistant', 'a'), msg('assistant', 'b')], 'A', true)).toBe('a\nb')
    })

    it('빈 목록은 구분자 + 이름', () => {
        expect(stringlizeNAIChat(ctx(), [], 'Alice', false)).toBe('\nAlice:')
        expect(stringlizeNAIChat(ctx(), [], 'Alice', true)).toBe('')
    })

    it('설정의 구분자와 시작 표지에서 글자 그대로의 \\n 은 줄바꿈으로 바꾼다. 비어 있으면 기본값', () => {
        const c = ctx({ naiSettings: { seperator: '\\n\\n', starter: '***\\n' } })
        expect(stringlizeNAIChat(c, [msg('system', '[Start a new chat]'), msg('assistant', 'x')], 'A', false))
            .toBe('***\n\n\nx\n\nA:')
        const d = ctx({ naiSettings: { seperator: ' | ', starter: '' } })
        expect(stringlizeNAIChat(d, [msg('system', '[Start a new chat]'), msg('assistant', 'x')], 'A', false))
            .toBe('⁂ | x | A:')
    })

    it('system 의 새 채팅 표시는 memo NewChatExample, NewChat 또는 내용 [Start a new chat]', () => {
        const out = stringlizeNAIChat(ctx(), [
            msg('system', 'a', { memo: 'NewChatExample' }),
            msg('system', 'b', { memo: 'NewChat' }),
            msg('system', 'c', { memo: 'newChat' }),
            msg('user', '[Start a new chat]'),
        ], 'A', true)
        expect(out).toBe('⁂\n⁂\nc\n[Start a new chat]')
    })

    it('이름이 있는 메시지는 역할과 무관하게 캐릭터 쪽 분기를 탄다 (user 도 "> " 없이)', () => {
        const named = msg('user', 'x', { name: 'N' })
        expect(stringlizeNAIChat(ctx({ appendName: true, adventure: true }), [named], 'A', true)).toBe('N: x')
        expect(stringlizeNAIChat(ctx({ adventure: true }), [named], 'A', true)).toBe('x')
    })

    it('assistant 이름이 없으면 캐릭터 이름을 쓴다', () => {
        expect(stringlizeNAIChat(ctx({ appendName: true }), [msg('assistant', 'x')], 'Alice', true)).toBe('Alice: x')
    })

    it('system, user, assistant 가 아니고 이름도 없는 메시지는 내용만', () => {
        expect(stringlizeNAIChat(ctx({ appendName: true }), [msg('function', 'out')], 'A', true)).toBe('out')
    })
})

describe('NovelAIBadWordIds', () => {
    it('원본 목록: 317개, 한 원소짜리 배열, 처음과 끝', () => {
        expect(NovelAIBadWordIds.length).toBe(317)
        expect(NovelAIBadWordIds.every(a => a.length === 1)).toBe(true)
        expect(NovelAIBadWordIds[0]).toEqual([60])
        expect(NovelAIBadWordIds[1]).toEqual([62])
        expect(NovelAIBadWordIds[NovelAIBadWordIds.length - 1]).toEqual([23])
        // 원본 목록에서 [50256] 다음에 [0], [1], [3] 이 이어진다
        const i = NovelAIBadWordIds.findIndex(a => a[0] === 50256)
        expect(NovelAIBadWordIds.slice(i, i + 4)).toEqual([[50256], [0], [1], [3]])
    })
})
