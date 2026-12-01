import { describe, expect, it } from 'vitest'
import type { PromptItem } from '../../domain/prompt'
import { templateCheck } from './templateCheck'

const plain = (type2: 'normal' | 'globalNote' | 'main', type: 'plain' | 'jailbreak' | 'cot' = 'plain'): PromptItem => ({ type, type2, text: '', role: 'system' })
const chat = (rangeStart: number, rangeEnd: number | 'end'): PromptItem => ({ type: 'chat', rangeStart, rangeEnd })
const description: PromptItem = { type: 'description' }
const lorebook: PromptItem = { type: 'lorebook' }

const MSG = {
    noMain: 'No main prompt entry found',
    multiMain: 'Multiple main prompt entries found, this can result in unexpected behavior',
    noNote: 'No global notes entry found',
    multiNote: 'Multiple global notes entries found, this can result in unexpected behavior',
    noDesc: 'No description entry found',
    noLore: 'No lorebook entry found',
    noEnd: 'No chat entry found with range end set to "Until chat end"',
}

describe('templateCheck', () => {
    it('템플릿이 없으면(undefined) 경고 없음', () => {
        expect(templateCheck({ promptTemplate: undefined })).toEqual([])
    })

    it('빈 템플릿은 다섯 가지 경고를 정해진 순서로', () => {
        expect(templateCheck({ promptTemplate: [] })).toEqual([MSG.noMain, MSG.noNote, MSG.noDesc, MSG.noLore, MSG.noEnd])
    })

    it('필요한 항목이 다 있으면 경고 없음', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(0, 'end')]
        expect(templateCheck({ promptTemplate: t })).toEqual([])
    })

    it('jailbreak 도 main/globalNote 로 센다. cot 와 normal 은 세지 않는다', () => {
        const ok = [plain('main', 'jailbreak'), plain('globalNote', 'jailbreak'), description, lorebook, chat(0, 'end')]
        expect(templateCheck({ promptTemplate: ok })).toEqual([])
        const notCounted = [plain('main', 'cot'), plain('normal'), plain('normal', 'jailbreak'), description, lorebook, chat(0, 'end')]
        expect(templateCheck({ promptTemplate: notCounted })).toEqual([MSG.noMain, MSG.noNote])
    })

    it('main 이나 globalNote 가 둘 이상이면 중복 경고', () => {
        const t = [plain('main'), plain('main', 'jailbreak'), plain('globalNote'), plain('globalNote'), plain('globalNote'), description, lorebook, chat(0, 'end')]
        expect(templateCheck({ promptTemplate: t })).toEqual([MSG.multiMain, MSG.multiNote])
    })

    it('채팅 구간이 서로 이어지면 경고 없음 (시작 0 은 계산하지 않는다)', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(0, 5), chat(5, 10), chat(10, 'end')]
        expect(templateCheck({ promptTemplate: t })).toEqual([])
    })

    it('이어지지 않는 구간은 시작 쪽 미해결, 끝 쪽 미해결 순서로 나열한다', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(0, 3), chat(5, 'end')]
        expect(templateCheck({ promptTemplate: t })).toEqual(['Chat are not connected: [5, 3]'])
    })

    it('rangeStart 가 -1000 인 채팅 항목은 무시하므로 끝까지 채팅 경고가 나온다', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(-1000, 'end')]
        expect(templateCheck({ promptTemplate: t })).toEqual([MSG.noEnd])
    })

    it('끝이 end 가 아닌 채팅만 있으면 끝 경고와 연결 경고가 함께 나온다', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(2, 4)]
        expect(templateCheck({ promptTemplate: t })).toEqual([MSG.noEnd, 'Chat are not connected: [2, 4]'])
    })

    it('시작이 0 이 아닌 end 구간은 연결 경고', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(5, 'end')]
        expect(templateCheck({ promptTemplate: t })).toEqual(['Chat are not connected: [5]'])
    })

    it('모든 경고가 한꺼번에 나는 경우의 순서', () => {
        const t = [plain('main'), plain('main'), chat(2, 4)]
        expect(templateCheck({ promptTemplate: t })).toEqual([
            MSG.multiMain, MSG.noNote, MSG.noDesc, MSG.noLore, MSG.noEnd, 'Chat are not connected: [2, 4]',
        ])
    })

    it('다른 종류의 항목(persona, authornote, chatML, cache, memory 등)은 경고에 영향이 없다', () => {
        const t: PromptItem[] = [
            plain('main'), plain('globalNote'), description, lorebook, chat(0, 'end'),
            { type: 'persona' }, { type: 'authornote' }, { type: 'chatML', text: '' },
            { type: 'cache', name: 'c', depth: 1, role: 'all' }, { type: 'memory' }, { type: 'postEverything' },
        ]
        expect(templateCheck({ promptTemplate: t })).toEqual([])
    })

    it('같은 구간 숫자가 중복되어도 includes 로 판단한다', () => {
        const t = [plain('main'), plain('globalNote'), description, lorebook, chat(0, 5), chat(5, 'end'), chat(5, 7)]
        // 시작 [5, 5], 끝 [5, 7] → 시작에만 있는 것 없음, 끝에만 있는 7
        expect(templateCheck({ promptTemplate: t })).toEqual(['Chat are not connected: [7]'])
    })
})
