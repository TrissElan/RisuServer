import { describe, expect, it } from 'vitest'
import { PROMPT_DATA_ITEM_ACTION as A } from './PromptDataItemActions'
import { RISU_PROMPT_DRAG_TYPE } from './promptDataItemModel'
import { setupUiMainActions } from './uiMain.testkit'

// 기대값은 원본 reference/src/lib/UI/PromptDataItem.svelte 의 핸들러를 읽어 구했다(동작 파일 머리의 대응표).
function setup(items: Record<string, unknown>[], settings: Record<string, unknown> = {}) {
    return setupUiMainActions({ db: { promptTemplate: items, promptSettings: settings } as never })
}

const dbItem = (t: ReturnType<typeof setup>, i = 0) => (t.db.promptTemplate as unknown as Record<string, unknown>[])[i]

describe('PromptDataItem 동작: 항목 값 고치기', () => {
    it('setName: 이름을 적고 DB 바뀜을 알린다(250행)', async () => {
        const t = setup([{ type: 'plain', type2: 'normal', text: '', role: 'system' }])
        await t.run(A.setName, { index: 0 }, 'My name')
        expect(dbItem(t).name).toBe('My name')
        expect(t.changed).toContain('DBState.promptTemplate')
        await t.run(A.setName, { index: 0 }, '')
        expect(dbItem(t).name).toBe('')
    })

    it('setType: 종류를 바꾼 뒤 종류별로 다른 값을 맞춘다(252-271행)', async () => {
        const t = setup([{ type: 'chat', rangeStart: 2, rangeEnd: 5, text: 'old' }])
        await t.run(A.setType, { index: 0 }, 'plain')
        expect(dbItem(t)).toEqual({ type: 'plain', rangeStart: 2, rangeEnd: 5, text: '', role: 'system' })
        await t.run(A.setType, { index: 0 }, 'cache')
        expect(dbItem(t)).toMatchObject({ type: 'cache', depth: 1, role: 'all' })
        await t.run(A.setType, { index: 0 }, 'chat')
        expect(dbItem(t)).toMatchObject({ type: 'chat', rangeStart: -1000, rangeEnd: 'end' })
        await t.run(A.setType, { index: 0 }, 'persona')
        expect(dbItem(t)).toMatchObject({ type: 'persona', role2: 'system' })
    })

    it('setType: 모르는 종류는 거절한다', async () => {
        const t = setup([{ type: 'plain', type2: 'normal', text: '', role: 'system' }])
        expect((await t.run(A.setType, { index: 0 }, 'nothing')).status).toBe('rejected')
        expect((await t.run(A.setType, { index: 0 }, 3)).status).toBe('rejected')
        expect(dbItem(t).type).toBe('plain')
    })

    it('setType2, setText, setRole 은 plain 계열에만 닿는다(288-296행)', async () => {
        const t = setup([{ type: 'jailbreak', type2: 'normal', text: '', role: 'system' }, { type: 'chat', rangeStart: 0, rangeEnd: 'end' }])
        await t.run(A.setType2, { index: 0 }, 'globalNote')
        await t.run(A.setText, { index: 0 }, 'hello')
        await t.run(A.setRole, { index: 0 }, 'bot')
        expect(dbItem(t)).toMatchObject({ type2: 'globalNote', text: 'hello', role: 'bot' })
        // 다른 종류 항목은 그대로
        await t.run(A.setType2, { index: 1 }, 'main')
        await t.run(A.setText, { index: 1 }, 'x')
        await t.run(A.setRole, { index: 1 }, 'user')
        expect(dbItem(t, 1)).toEqual({ type: 'chat', rangeStart: 0, rangeEnd: 'end' })
        // plain 계열 역할에 cache 역할은 닿지 않는다
        await t.run(A.setRole, { index: 0 }, 'all')
        expect(dbItem(t).role).toBe('bot')
        // 특별 종류 값 검사
        expect((await t.run(A.setType2, { index: 0 }, 'weird')).status).toBe('rejected')
    })

    it('setText 는 chatML 에도 닿는다(304행)', async () => {
        const t = setup([{ type: 'chatML', text: '' }])
        await t.run(A.setText, { index: 0 }, 'ml')
        expect(dbItem(t).text).toBe('ml')
    })

    it('cache 의 깊이와 역할(308-310행). 칸을 비우면 null 이 들어간다', async () => {
        const t = setup([{ type: 'cache', name: 'c', depth: 1, role: 'all' }])
        await t.run(A.setDepth, { index: 0 }, 7)
        await t.run(A.setRole, { index: 0 }, 'assistant')
        expect(dbItem(t)).toMatchObject({ depth: 7, role: 'assistant' })
        await t.run(A.setDepth, { index: 0 }, null)
        expect(dbItem(t).depth).toBeNull()
        // cache 의 역할에 bot 은 없다
        await t.run(A.setRole, { index: 0 }, 'bot')
        expect(dbItem(t).role).toBe('assistant')
        expect((await t.run(A.setDepth, { index: 0 }, 'x')).status).toBe('rejected')
    })

    it('chat 의 범위(320-336행)', async () => {
        const t = setup([{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }])
        await t.run(A.setRangeStart, { index: 0 }, 3)
        await t.run(A.setRangeEnd, { index: 0 }, 9)
        expect(dbItem(t)).toMatchObject({ rangeStart: 3, rangeEnd: 9 })
        await t.run(A.setUntilChatEnd, { index: 0, untilEnd: true }, true)
        expect(dbItem(t).rangeEnd).toBe('end')
        await t.run(A.setUntilChatEnd, { index: 0, untilEnd: false }, false)
        expect(dbItem(t).rangeEnd).toBe(0)
        await t.run(A.setChatAsOriginalOnSystem, { index: 0 }, true)
        expect(dbItem(t).chatAsOriginalOnSystem).toBe(true)
        // chat 이 아니면 닿지 않는다
        const other = setup([{ type: 'plain', type2: 'normal', text: '', role: 'system' }])
        await other.run(A.setRangeStart, { index: 0 }, 3)
        await other.run(A.setUntilChatEnd, { index: 0, untilEnd: true }, true)
        expect(dbItem(other)).toEqual({ type: 'plain', type2: 'normal', text: '', role: 'system' })
    })

    it('chatPromptChange: 고급 칸을 누를 때마다 -1000 과 0 을 오간다(341행)', async () => {
        const t = setup([{ type: 'chat', rangeStart: 5, rangeEnd: 8 }])
        await t.run(A.chatPromptChange, { index: 0 }, false)
        expect(dbItem(t)).toMatchObject({ rangeStart: -1000, rangeEnd: 'end' })
        await t.run(A.chatPromptChange, { index: 0 }, true)
        expect(dbItem(t)).toMatchObject({ rangeStart: 0, rangeEnd: 'end' })
    })

    it('authornote 의 기본 글(345행)', async () => {
        const t = setup([{ type: 'authornote' }, { type: 'persona' }])
        await t.run(A.setDefaultText, { index: 0 }, 'dflt')
        expect(dbItem(t).defaultText).toBe('dflt')
        await t.run(A.setDefaultText, { index: 1 }, 'x')
        expect(dbItem(t, 1)).toEqual({ type: 'persona' })
    })

    it('안쪽 형식(349-361행): 켜면 {{slot}}, 글을 적고, 끄면 null', async () => {
        const t = setup([{ type: 'description' }, { type: 'lorebook' }])
        await t.run(A.enableInnerFormat, { index: 0 }, false)
        expect(dbItem(t).innerFormat).toBe('{{slot}}')
        await t.run(A.setInnerFormat, { index: 0 }, '<{{slot}}>')
        expect(dbItem(t).innerFormat).toBe('<{{slot}}>')
        await t.run(A.disableInnerFormat, { index: 0 }, true)
        expect(dbItem(t).innerFormat).toBeNull()
        // 역할 블록이 아닌 종류에는 닿지 않는다
        await t.run(A.enableInnerFormat, { index: 1 }, false)
        expect(dbItem(t, 1)).toEqual({ type: 'lorebook' })
    })

    it('setRole2: 블록 역할(366-370행)', async () => {
        const t = setup([{ type: 'memory' }])
        await t.run(A.setRole2, { index: 0 }, 'user')
        expect(dbItem(t).role2).toBe('user')
        expect((await t.run(A.setRole2, { index: 0 }, 'assistant')).status).toBe('rejected')
    })

    it('순번의 항목이 없으면 아무것도 하지 않고 알리지도 않는다', async () => {
        const t = setup([{ type: 'plain', type2: 'normal', text: '', role: 'system' }])
        await t.run(A.setName, { index: 4 }, 'x')
        expect(t.changed).toEqual([])
        expect(dbItem(t)).toEqual({ type: 'plain', type2: 'normal', text: '', role: 'system' })
    })

    it('순번이 음수이거나 정수가 아니면 거절한다', async () => {
        const t = setup([{ type: 'plain', type2: 'normal', text: '', role: 'system' }])
        expect((await t.run(A.setName, { index: -1 }, 'x')).status).toBe('rejected')
        expect((await t.run(A.setName, { index: 0.5 }, 'x')).status).toBe('rejected')
        expect((await t.run(A.setName, null, 'x')).status).toBe('rejected')
        expect((await t.run(A.setName, { index: 0 }, 3)).status).toBe('rejected')
    })
})

describe('PromptDataItem 동작: 헤더와 끌기', () => {
    it('toggleOpen: 닫혀 있으면 순번을 더하고 열려 있으면 뺀 목록을 부모에 준다(220-229행)', async () => {
        const t = setup([])
        await t.run(A.toggleOpen, { index: 2, isOpened: false, openedItemIndices: [0, 1], bindOpenedItemIndices: t.ref('bindOpened') })
        await t.run(A.toggleOpen, { index: 1, isOpened: true, openedItemIndices: [0, 1], bindOpenedItemIndices: t.ref('bindOpened') })
        expect(t.events).toEqual([{ name: 'bindOpened', input: [0, 1, 2] }, { name: 'bindOpened', input: [0] }])
    })

    it('toggleOpen: 부모 참조가 없으면 아무 일도 없다', async () => {
        const t = setup([])
        expect((await t.run(A.toggleOpen, { index: 0, isOpened: false, openedItemIndices: [], bindOpenedItemIndices: null })).status).toBe('started')
        expect(t.events).toEqual([])
    })

    it('dragStart 는 draggedIndex 를 이 순번으로, dragEnd 는 둘 다 -1 로(202-219행)', async () => {
        const t = setup([])
        await t.run(A.dragStart, { index: 3, bindDraggedIndex: t.ref('bindDragged') })
        await t.run(A.dragEnd, { bindDraggedIndex: t.ref('bindDragged'), bindDragOverIndex: t.ref('bindDragOver') })
        expect(t.events).toEqual([
            { name: 'bindDragged', input: 3 },
            { name: 'bindDragged', input: -1 },
            { name: 'bindDragOver', input: -1 },
        ])
    })

    const fields = (types: string[], extra: Record<string, unknown> = {}) => ({ value: null, fields: { dataTransferTypes: types, ...extra } })
    // dragover 의 입력: 브라우저가 data-fields="dataTransferTypes,clientY", data-measure="self" 로 보내는 모양
    const over = (types: string[], clientY: unknown, rect: { top: number, height: number } | null = { top: 0, height: 10 }) => ({
        value: null,
        fields: { dataTransferTypes: types, clientY },
        measures: rect === null ? {} : {
            self: {
                clientWidth: 100, clientHeight: rect.height, scrollWidth: 100, scrollHeight: rect.height, scrollTop: 0, scrollLeft: 0,
                offsetWidth: 100, offsetHeight: rect.height, offsetTop: rect.top, offsetLeft: 0,
                left: 0, top: rect.top, right: 100, bottom: rect.top + rect.height, width: 100, height: rect.height,
            },
        },
    })

    it('dragOver: 항목 끌기가 아니면 무시한다(167-186행)', async () => {
        const t = setup([])
        await t.run(A.dragOver, { index: 1, draggedIndex: 0, bindDragOverIndex: t.ref('bindDragOver') }, over(['Files'], 5))
        expect(t.events).toEqual([])
    })

    it('dragOver: 끄는 항목이 없거나 자기 자신이면 순번을 바꾸지 않는다', async () => {
        const t = setup([])
        for (const draggedIndex of [-1, 1]) {
            await t.run(A.dragOver, { index: 1, draggedIndex, bindDragOverIndex: t.ref('bindDragOver') }, over([RISU_PROMPT_DRAG_TYPE], 5))
        }
        expect(t.events).toEqual([])
    })

    it('dragOver: 위쪽 절반이면 이 순번, 아래쪽 절반이면 다음 순번', async () => {
        const t = setup([])
        await t.run(A.dragOver, { index: 1, draggedIndex: 0, bindDragOverIndex: t.ref('bindDragOver') }, over([RISU_PROMPT_DRAG_TYPE], 4))
        await t.run(A.dragOver, { index: 1, draggedIndex: 0, bindDragOverIndex: t.ref('bindDragOver') }, over([RISU_PROMPT_DRAG_TYPE], 6))
        expect(t.events).toEqual([{ name: 'bindDragOver', input: 1 }, { name: 'bindDragOver', input: 2 }])
    })

    it('dragOver: 요소의 위치와 높이(measures.self)나 clientY 가 없으면 거절한다', async () => {
        const t = setup([])
        const a = { index: 1, draggedIndex: 0, bindDragOverIndex: t.ref('bindDragOver') }
        expect((await t.run(A.dragOver, a, over([RISU_PROMPT_DRAG_TYPE], 6, null))).status).toBe('rejected')
        expect((await t.run(A.dragOver, a, over([RISU_PROMPT_DRAG_TYPE], '6'))).status).toBe('rejected')
        expect(t.events).toEqual([])
    })

    it('drop: 항목 끌기일 때만 부모의 onDrop 을 부른다(139-146, 188-196행)', async () => {
        const t = setup([])
        await t.run(A.drop, { onDrop: t.ref('onDrop') }, fields(['Files']))
        expect(t.events).toEqual([])
        await t.run(A.drop, { onDrop: t.ref('onDrop') }, fields(['text/plain', RISU_PROMPT_DRAG_TYPE]))
        expect(t.events).toEqual([{ name: 'onDrop', input: null }])
        await t.run(A.drop, { onDrop: null }, fields([RISU_PROMPT_DRAG_TYPE]))
        expect(t.events).toHaveLength(1)
    })

    it('끌기 입력이 틀리면 거절한다', async () => {
        const t = setup([])
        expect((await t.run(A.drop, { onDrop: null }, null)).status).toBe('rejected')
        expect((await t.run(A.drop, { onDrop: null }, { value: null, fields: { dataTransferTypes: 'x' } })).status).toBe('rejected')
    })
})
