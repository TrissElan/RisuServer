import { describe, expect, it } from 'vitest'
import {
    PROMPT_ITEM_TYPES,
    RISU_PROMPT_DRAG_TYPE,
    applyChatPromptChange,
    applyPromptTypeChange,
    dragOverIndexFor,
    hasPromptBlockRole,
    isPromptDrag,
    isPromptRole,
    toggleOpenedIndices,
} from './promptDataItemModel'

// 기대값은 원본 reference/src/lib/UI/PromptDataItem.svelte 의 해당 줄을 읽어 구했다.
describe('promptDataItemModel', () => {
    it('끌기 종류 이름은 원본 dragTypes.ts:32 와 같다', () => {
        expect(RISU_PROMPT_DRAG_TYPE).toBe('application/x-risu-prompt-drag')
        expect(isPromptDrag(['text/plain', RISU_PROMPT_DRAG_TYPE])).toBe(true)
        expect(isPromptDrag(['Files'])).toBe(false)
        expect(isPromptDrag([])).toBe(false)
    })

    it('종류 목록은 원본 종류 칸의 순서이다(56-58, 272-285행)', () => {
        expect([...PROMPT_ITEM_TYPES]).toEqual(['plain', 'jailbreak', 'chat', 'persona', 'description', 'authornote', 'lorebook', 'memory', 'postEverything', 'chatML', 'cache', 'cot'])
    })

    it('hasPromptBlockRole: persona, description, authornote, memory 만(56-58행)', () => {
        for (const type of PROMPT_ITEM_TYPES) {
            expect(hasPromptBlockRole({ type })).toBe(['persona', 'description', 'authornote', 'memory'].includes(type))
        }
    })

    it('isPromptRole: user, bot, system, assistant 만(60-62행)', () => {
        for (const role of ['user', 'bot', 'system', 'assistant']) {
            expect(isPromptRole(role)).toBe(true)
        }
        for (const role of ['all', 'char', '', undefined, null, 3]) {
            expect(isPromptRole(role)).toBe(false)
        }
    })

    describe('applyPromptTypeChange(252-271행)', () => {
        it('plain, jailbreak, cot: 글을 비우고 역할을 system 으로', () => {
            for (const type of ['plain', 'jailbreak', 'cot']) {
                const item: Record<string, unknown> = { type, text: 'x', role: 'user', type2: 'main' }
                applyPromptTypeChange(item as never)
                expect(item).toEqual({ type, text: '', role: 'system', type2: 'main' })
            }
        })
        it('cache: depth 1, role all', () => {
            const item: Record<string, unknown> = { type: 'cache', name: 'n', depth: 5, role: 'user' }
            applyPromptTypeChange(item as never)
            expect(item).toEqual({ type: 'cache', name: 'n', depth: 1, role: 'all' })
        })
        it('chat: rangeStart -1000, rangeEnd end', () => {
            const item: Record<string, unknown> = { type: 'chat', rangeStart: 3, rangeEnd: 4 }
            applyPromptTypeChange(item as never)
            expect(item).toEqual({ type: 'chat', rangeStart: -1000, rangeEnd: 'end' })
        })
        it('역할이 있는 블록: role2 가 올바른 역할이 아니면 system, 올바르면 그대로(assistant 도 올바른 역할로 본다)', () => {
            for (const type of ['persona', 'description', 'authornote', 'memory']) {
                const none: Record<string, unknown> = { type }
                applyPromptTypeChange(none as never)
                expect(none.role2).toBe('system')
                const kept: Record<string, unknown> = { type, role2: 'bot' }
                applyPromptTypeChange(kept as never)
                expect(kept.role2).toBe('bot')
                const assistant: Record<string, unknown> = { type, role2: 'assistant' }
                applyPromptTypeChange(assistant as never)
                expect(assistant.role2).toBe('assistant')
                const bad: Record<string, unknown> = { type, role2: 'all' }
                applyPromptTypeChange(bad as never)
                expect(bad.role2).toBe('system')
            }
        })
        it('lorebook, postEverything, chatML 은 아무것도 바꾸지 않는다', () => {
            for (const type of ['lorebook', 'postEverything', 'chatML']) {
                const item: Record<string, unknown> = { type, text: 'keep' }
                applyPromptTypeChange(item as never)
                expect(item).toEqual({ type, text: 'keep' })
            }
        })
    })

    it('applyChatPromptChange: -1000 이면 0 부터 끝까지, 아니면 -1000(44-54행)', () => {
        const a: Record<string, unknown> = { type: 'chat', rangeStart: -1000, rangeEnd: 'end' }
        applyChatPromptChange(a as never)
        expect(a).toEqual({ type: 'chat', rangeStart: 0, rangeEnd: 'end' })
        const b: Record<string, unknown> = { type: 'chat', rangeStart: 4, rangeEnd: 9 }
        applyChatPromptChange(b as never)
        expect(b).toEqual({ type: 'chat', rangeStart: -1000, rangeEnd: 'end' })
    })

    it('dragOverIndexFor: 요소 가운데보다 위면 이 순번, 같거나 아래면 다음 순번(167-186행)', () => {
        expect(dragOverIndexFor({ currentIndex: 2, clientY: 10, rectTop: 0, rectHeight: 100 })).toBe(2)
        expect(dragOverIndexFor({ currentIndex: 2, clientY: 50, rectTop: 0, rectHeight: 100 })).toBe(3)
        expect(dragOverIndexFor({ currentIndex: 2, clientY: 90, rectTop: 0, rectHeight: 100 })).toBe(3)
        expect(dragOverIndexFor({ currentIndex: 0, clientY: 5, rectTop: 0, rectHeight: 0 })).toBe(1)
        expect(dragOverIndexFor({ currentIndex: 0, clientY: -5, rectTop: 0, rectHeight: 0 })).toBe(0)
    })

    it('toggleOpenedIndices: 열려 있으면 빼고 아니면 맨 뒤에 넣는다(220-229행)', () => {
        expect(toggleOpenedIndices([1, 3], 3, true)).toEqual([1])
        expect(toggleOpenedIndices([1, 3], 2, false)).toEqual([1, 3, 2])
        expect(toggleOpenedIndices([], 0, false)).toEqual([0])
        expect(toggleOpenedIndices([4], 4, false)).toEqual([4])
    })
})
