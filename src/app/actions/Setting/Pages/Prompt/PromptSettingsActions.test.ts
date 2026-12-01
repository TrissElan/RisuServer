import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../../../session/session.testkit'
import { createRunner } from '../../../core/parentActions.testkit'
import { PROMPT_SETTINGS_ACTION as A, promptSettingsLocalState, registerPromptSettingsActions } from './PromptSettingsActions'
import { FALLBACK_KINDS, PROMPT_FIELDS, dropResult, getReorderedTemplate, openedAfterRemove, openedAfterSwap, promptFieldAction } from './promptSettingsModel'
import type { PromptFieldKey } from './promptSettingsModel'

// 기대값은 원본 reference/src/lib/Setting/Pages/PromptSettings.svelte 의 핸들러를 읽어 구했다(동작 파일 머리의 대응표).
const item = (text: string) => ({ type: 'plain', type2: 'normal', text, role: 'system' })

function setup(template: Record<string, unknown>[] = [item('a'), item('b'), item('c')]) {
    const db = createFakeDb({
        promptTemplate: template,
        promptSettings: { postEndInnerFormat: '', sendChatAsSystem: false, maxThoughtTagDepth: 3 },
        fallbackModels: { model: ['m1'], memory: [], translate: [], emotion: [], otherAx: [] },
    } as unknown as Partial<Database>)
    const t = createTestSession({ db })
    // touchesDatabase 깃발이 맞는지(거짓인 동작이 DB 를 고치면 시험이 실패한다)도 함께 본다.
    const registry = createCheckedActionRegistry({ logger: t.logger, db })
    registerPromptSettingsActions(registry, { logger: t.logger, getDatabase: () => db })
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    const local = (instance = 'i') => promptSettingsLocalState(t.session.local, instance)
    return { t, db: db as unknown as Record<string, any>, run, changed, local }
}

describe('model: 순서와 열린 순번 계산(원본 50-110, 177-240행)', () => {
    it('getReorderedTemplate: 끌기가 없으면 그대로', () => {
        const items = getReorderedTemplate([item('a'), item('b')] as never, -1, 1)
        expect(items.map((x) => [x.originalIndex, x.displayIndex])).toEqual([[0, 0], [1, 1]])
        expect(getReorderedTemplate([item('a'), item('b')] as never, 1, 1).map((x) => x.originalIndex)).toEqual([0, 1])
    })
    it('getReorderedTemplate: 앞에서 뒤로 끌면 놓을 자리 앞에 끼운다', () => {
        const items = getReorderedTemplate([item('a'), item('b'), item('c')] as never, 0, 3)
        expect(items.map((x) => [x.originalIndex, x.displayIndex])).toEqual([[1, 0], [2, 1], [0, 2]])
        const back = getReorderedTemplate([item('a'), item('b'), item('c')] as never, 2, 0)
        expect(back.map((x) => x.originalIndex)).toEqual([2, 0, 1])
    })
    it('dropResult: 목록과 열린 순번이 함께 바뀐다', () => {
        const r = dropResult([item('a'), item('b'), item('c'), item('d')] as never, [0, 1, 3], 0, 3)
        expect((r!.template as unknown as { text: string }[]).map((x) => x.text)).toEqual(['b', 'c', 'a', 'd'])
        expect(r!.opened.sort()).toEqual([0, 2, 3])
        const up = dropResult([item('a'), item('b'), item('c'), item('d')] as never, [1, 3], 3, 1)
        expect((up!.template as unknown as { text: string }[]).map((x) => x.text)).toEqual(['a', 'd', 'b', 'c'])
        expect(up!.opened.sort()).toEqual([1, 2])
        expect(dropResult([item('a')] as never, [], -1, 0)).toBeNull()
        expect(dropResult([item('a')] as never, [], 0, 0)).toBeNull()
    })
    it('openedAfterRemove, openedAfterSwap', () => {
        expect(openedAfterRemove([0, 1, 2, 3], 1).sort()).toEqual([0, 1, 2])
        expect(openedAfterSwap([0, 2, 5], 2, 3).sort()).toEqual([0, 3, 5])
    })
    it('설정 칸 동작 이름은 키마다 하나이고 원본의 bind 칸 수와 같다', () => {
        expect(Object.keys(PROMPT_FIELDS).length).toBe(22)
        expect(promptFieldAction('OAIPrediction')).toBe('lib/Setting/Pages/PromptSettings.svelte#setOAIPrediction')
        expect(FALLBACK_KINDS).toEqual(['model', 'memory', 'translate', 'emotion', 'otherAx'])
    })
})

describe('PromptSettings 동작: 쪽 번호와 화면 상태', () => {
    it('setSubMenu 는 지역 상태를 바꾸고 DB 를 건드리지 않는다', async () => {
        const t = setup()
        await t.run(A.setSubMenu, { instance: 'x', value: 1 })
        expect(t.local('x').subMenu.get()).toBe(1)
        expect(t.local('y').subMenu.get()).toBe(0)
        expect((await t.run(A.setSubMenu, { instance: 'x', value: 2 })).status).toBe('rejected')
        expect((await t.run(A.setSubMenu, { value: 1 })).status).toBe('rejected')
    })
    it('bind 동작은 입력의 모양을 검사한다', async () => {
        const t = setup()
        await t.run(A.bindDraggedIndex, { instance: 'i' }, 2)
        await t.run(A.bindDragOverIndex, { instance: 'i' }, 1)
        await t.run(A.bindOpenedItemIndices, { instance: 'i' }, [0, 2])
        expect([t.local().draggedIndex.get(), t.local().dragOverIndex.get(), t.local().openedItemIndices.get()]).toEqual([2, 1, [0, 2]])
        expect((await t.run(A.bindDraggedIndex, { instance: 'i' }, 'x')).status).toBe('rejected')
        expect((await t.run(A.bindOpenedItemIndices, { instance: 'i' }, [0, 'a'])).status).toBe('rejected')
    })
})

describe('PromptSettings 동작: 템플릿 목록', () => {
    it('addItem 은 빈 plain 항목을 더한다(245-254행)', async () => {
        const t = setup([])
        await t.run(A.addItem)
        expect(t.db.promptTemplate).toEqual([{ type: 'plain', text: '', role: 'system', type2: 'normal' }])
        expect(t.changed).toContain('DBState.promptTemplate')
    })
    it('removeItem 은 항목을 지우고 열린 순번과 끌기 값을 정리한다(177-196행)', async () => {
        const t = setup()
        await t.run(A.bindOpenedItemIndices, { instance: 'i' }, [0, 2])
        await t.run(A.bindDraggedIndex, { instance: 'i' }, 1)
        await t.run(A.removeItem, { instance: 'i', index: 1 })
        expect(t.db.promptTemplate.map((x: any) => x.text)).toEqual(['a', 'c'])
        expect(t.local().openedItemIndices.get().sort()).toEqual([0, 1])
        expect([t.local().draggedIndex.get(), t.local().dragOverIndex.get()]).toEqual([-1, -1])
    })
    it('removeItem: 없는 순번은 무시한다', async () => {
        const t = setup()
        await t.run(A.removeItem, { instance: 'i', index: 9 })
        expect(t.db.promptTemplate.length).toBe(3)
    })
    it('moveDown 과 moveUp 은 이웃과 자리를 바꾸고 열린 순번이 따라간다(197-240행)', async () => {
        const t = setup()
        await t.run(A.bindOpenedItemIndices, { instance: 'i' }, [0])
        await t.run(A.moveDown, { instance: 'i', index: 0 })
        expect(t.db.promptTemplate.map((x: any) => x.text)).toEqual(['b', 'a', 'c'])
        expect(t.local().openedItemIndices.get()).toEqual([1])
        await t.run(A.moveUp, { instance: 'i', index: 1 })
        expect(t.db.promptTemplate.map((x: any) => x.text)).toEqual(['a', 'b', 'c'])
        expect(t.local().openedItemIndices.get()).toEqual([0])
    })
    it('맨 아래를 아래로, 맨 위를 위로 옮기면 그대로이고 DB 바뀜도 알리지 않는다', async () => {
        const t = setup()
        t.changed.length = 0
        await t.run(A.moveDown, { instance: 'i', index: 2 })
        await t.run(A.moveUp, { instance: 'i', index: 0 })
        expect(t.db.promptTemplate.map((x: any) => x.text)).toEqual(['a', 'b', 'c'])
        expect(t.changed).not.toContain('DBState.promptTemplate')
    })
    it('drop 은 끌린 항목을 놓은 자리로 옮기고 끌기 값을 되돌린다(75-110행)', async () => {
        const t = setup()
        await t.run(A.bindDraggedIndex, { instance: 'i' }, 0)
        await t.run(A.bindDragOverIndex, { instance: 'i' }, 3)
        await t.run(A.bindOpenedItemIndices, { instance: 'i' }, [0])
        await t.run(A.drop, { instance: 'i' })
        expect(t.db.promptTemplate.map((x: any) => x.text)).toEqual(['b', 'c', 'a'])
        expect(t.local().openedItemIndices.get()).toEqual([2])
        expect([t.local().draggedIndex.get(), t.local().dragOverIndex.get()]).toEqual([-1, -1])
    })
    it('drop: 끌린 것이 없으면 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.run(A.drop, { instance: 'i' })
        expect(t.db.promptTemplate.map((x: any) => x.text)).toEqual(['a', 'b', 'c'])
    })
    it('toggleAllOpened 는 모두 열었다가 모두 닫는다(111-118행)', async () => {
        const t = setup()
        const key = (k: string) => ({ value: null, fields: { key: k } })
        await t.run(A.toggleAllOpened, { instance: 'i' }, key('o'))
        expect(t.local().openedItemIndices.get()).toEqual([0, 1, 2])
        await t.run(A.toggleAllOpened, { instance: 'i' }, key('O'))
        expect(t.local().openedItemIndices.get()).toEqual([0, 1, 2])
        await t.run(A.toggleAllOpened, { instance: 'i' }, key('o'))
        expect(t.local().openedItemIndices.get()).toEqual([])
    })
    it('화면 상태 동작은 touchesDatabase 가 거짓이라 DB 바뀜을 알리지 않는다', async () => {
        const t = setup()
        t.changed.length = 0
        const result = await t.run(A.setSubMenu, { instance: 'i', value: 1 })
        expect(result.status === 'started' && result.touchesDatabase).toBe(false)
        expect(t.changed.some((n) => n.startsWith('DBState'))).toBe(false)
    })
})

describe('PromptSettings 동작: 설정 칸', () => {
    const cases: [PromptFieldKey, unknown, (db: Record<string, any>) => unknown][] = [
        ['postEndInnerFormat', 'END', (db) => db.promptSettings.postEndInnerFormat],
        ['sendChatAsSystem', true, (db) => db.promptSettings.sendChatAsSystem],
        ['jsonSchemaEnabled', true, (db) => db.jsonSchemaEnabled],
        ['maxThoughtTagDepth', 9, (db) => db.promptSettings.maxThoughtTagDepth],
        ['groupOtherBotRole', 'system', (db) => db.groupOtherBotRole],
        ['systemRoleReplacement', 'assistant', (db) => db.systemRoleReplacement],
        ['autoSuggestPrompt', 'suggest', (db) => db.autoSuggestPrompt],
        ['extractJson', 'a.b', (db) => db.extractJson],
        ['fallbackWhenBlankResponse', true, (db) => db.fallbackWhenBlankResponse],
    ]
    for (const [key, value, read] of cases) {
        it(`${key} 에 ${JSON.stringify(value)} 를 쓴다`, async () => {
            const t = setup()
            const result = await t.run(promptFieldAction(key), null, value)
            expect(result.status).toBe('started')
            expect(read(t.db)).toBe(value)
            expect(t.changed).toContain(`DBState.${PROMPT_FIELDS[key].path[0]}`)
        })
    }
    it('깊이 칸이 비면 null 이 들어간다(NumberInput 의 bind)', async () => {
        const t = setup()
        await t.run(promptFieldAction('maxThoughtTagDepth'), null, null)
        expect(t.db.promptSettings.maxThoughtTagDepth).toBeNull()
    })
    it('종류가 틀린 값과 선택지에 없는 값은 거절한다', async () => {
        const t = setup()
        expect((await t.run(promptFieldAction('sendChatAsSystem'), null, 'true')).status).toBe('rejected')
        expect((await t.run(promptFieldAction('postEndInnerFormat'), null, 3)).status).toBe('rejected')
        expect((await t.run(promptFieldAction('maxThoughtTagDepth'), null, 'x')).status).toBe('rejected')
        expect((await t.run(promptFieldAction('groupOtherBotRole'), null, 'bot')).status).toBe('rejected')
        expect((await t.run(promptFieldAction('systemRoleReplacement'), null, 'system')).status).toBe('rejected')
        expect(t.db.groupOtherBotRole).toBeUndefined()
    })
})

describe('PromptSettings 동작: 대체 모델 목록', () => {
    it('addFallbackModel 은 빈 글을, removeFallbackModel 은 마지막을 뺀다(320-329행)', async () => {
        const t = setup()
        await t.run(A.addFallbackModel, { kind: 'model' })
        expect(t.db.fallbackModels.model).toEqual(['m1', ''])
        await t.run(A.removeFallbackModel, { kind: 'model' })
        await t.run(A.removeFallbackModel, { kind: 'model' })
        await t.run(A.removeFallbackModel, { kind: 'model' })
        expect(t.db.fallbackModels.model).toEqual([])
        expect(t.changed).toContain('DBState.fallbackModels')
    })
    it('setFallbackModel 은 그 칸의 모델을 바꾼다(317행)', async () => {
        const t = setup()
        await t.run(A.setFallbackModel, { kind: 'model', index: 0 }, 'gpt4_1')
        expect(t.db.fallbackModels.model).toEqual(['gpt4_1'])
        await t.run(A.setFallbackModel, { kind: 'model', index: 5 }, 'x')
        expect(t.db.fallbackModels.model).toEqual(['gpt4_1'])
    })
    it('모르는 종류는 거절한다', async () => {
        const t = setup()
        expect((await t.run(A.addFallbackModel, { kind: 'other' })).status).toBe('rejected')
        expect((await t.run(A.setFallbackModel, { kind: 'model', index: -1 }, 'x')).status).toBe('rejected')
    })
})
