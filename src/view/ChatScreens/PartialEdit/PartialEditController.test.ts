import { describe, expect, it } from 'vitest'
import { partialEditViewState } from '../../../app/actions/ChatScreens/PartialEdit'
import { createMatchingState, partialEditState } from '../../../app/chat'
import { testChar, userMsg } from '../../../app/chat/chat.testkit'
import { messageOriginOf } from '../../../app/chat/state'
import type { Database } from '../../../domain/database'
import { normalizeDatabase } from '../../../domain/normalize'
import { createPresetTemplate } from '../../../domain/preset'
import { createTestView } from '../../core/view.testkit'
import { PartialEditController } from '../PartialEditController'

const RANGE = { start: 0, end: 6, method: 'exact' as const, confidence: 1, lineNumber: 1, contextBefore: '', contextAfter: '' }

function setup() {
    const db = normalizeDatabase({ characters: [testChar('Alice', [userMsg('source')])], zoomsize: 120, lineHeight: 1.5 } as unknown as Database, createPresetTemplate())
    const t = createTestView({ db })
    t.session.stores.selectedCharID.set(0)
    return t
}

// 부분 수정을 0번 메시지에서 시작한 상태로 만든다(시작 동작이 origin 을 적는 것과 같다)
function startedOnFirst(t: ReturnType<typeof setup>) {
    const state = partialEditState(t.session.local, 0)
    state.origin.set(messageOriginOf(t.ctx.getDatabase()!, 0, 0))
    return state
}

async function render(t: ReturnType<typeof setup>) {
    return (await PartialEditController({ messageData: 'source', chatIndex: 0, translatedView: false }, t.ctx)).html
}

describe('PartialEditController 화면', () => {
    it('닫힌 상태와 body 단추·숨긴 단추를 그린다', async () => {
        const t = setup()
        expect(await render(t)).not.toContain('partial-edit-overlay')
        const view = partialEditViewState(t.session.local, 0)
        view.blockButton.set({ html: '<p>text</p>', innerHTML: 'text', rect: { left: 10, top: 40, right: 110, bottom: 60, width: 100, height: 20 }, visible: true, active: true })
        view.dragButton.set({ text: 'selected', rect: { left: 20, top: 80, right: 120, bottom: 100, width: 100, height: 20 }, visible: true })
        const out = await render(t)
        expect(out).toContain('data-portal="lib_ChatScreens_PartialEditController.svelte:0:block"')
        expect(out).toContain('data-portal="lib_ChatScreens_PartialEditController.svelte:0:drag"')
        expect(out).toContain('top: 4px')
        expect(out).toContain('top: 104px')
        expect(out).toContain('left: 34px')
        expect(out).toContain('title="Edit"')
        expect(out).toContain('title="Delete"')
        view.blockButton.set({ ...view.blockButton.get()!, visible: false, active: false })
        expect(await render(t)).toContain('display: none')
    })

    it('수정 창은 원문 범위·입력값·크기·키 동작을 그린다', async () => {
        const t = setup()
        const state = startedOnFirst(t)
        state.matchingState.set({ ...createMatchingState('source'), selectedRange: RANGE })
        state.isEditing.set(true)
        state.editText.set('<edited>')
        partialEditViewState(t.session.local, 0).editHeight.set('92px')
        const out = await render(t)
        expect(out).toContain('partial-edit-modal svelte-1nvfkpa')
        expect(out).toContain('Match: exact')
        expect(out).toContain('&lt;edited&gt;')
        expect(out).toContain('font-size: 1.05rem')
        expect(out).toContain('line-height: 1.7999999999999998rem')
        expect(out).toContain('height: 92px')
        expect(out).toContain('data-key-keydown="Escape,ctrl+Enter,meta+Enter"')
        expect(out).toContain('data-measure-input="self"')
        expect(out).toContain('data-client-render="focus"')
        expect(out).toContain('data-client-arg-render="{&quot;behavior&quot;:&quot;instant&quot;,&quot;block&quot;:&quot;nearest&quot;}"')
    })

    it('후보 선택 창은 줄·신뢰도·앞뒤 글과 최대 150자를 그린다', async () => {
        const t = setup()
        const state = startedOnFirst(t)
        const source = 'x'.repeat(160)
        state.matchingState.set({
            ...createMatchingState(source),
            mode: 'edit',
            foundMatches: [{ ...RANGE, end: 160, confidence: 0.8, lineNumber: 3, contextBefore: 'before', contextAfter: 'after', method: 'fuzzy' }],
        })
        const out = await render(t)
        expect(out).toContain('Select which block to edit')
        expect(out).toContain('1 matches found')
        expect(out).toContain('Line ~3')
        expect(out).toContain('80%')
        expect(out).toContain('medium-confidence')
        expect(out).toContain('before')
        expect(out).toContain('after')
        expect(out).toContain(`${'x'.repeat(150)}...`)
        expect(out).toContain('#selectMatchAtIndex')
    })

    it('삭제 확인과 찾기 실패 창을 그린다', async () => {
        const t = setup()
        const state = startedOnFirst(t)
        state.matchingState.set({ ...createMatchingState('delete me'), selectedRange: { ...RANGE, end: 9 } })
        state.isConfirmingDelete.set(true)
        state.showMatchFailedModal.set(true)
        const out = await render(t)
        expect(out).toContain('Delete Confirmation')
        expect(out).toContain('Are you sure you want to delete this part?')
        expect(out).toContain('delete me')
        expect(out).toContain('Cannot Partial Edit')
        expect(out).toContain('#handleConfirmDelete')
        expect(out).toContain('#closeMatchFailedModal')
    })

    it('시작한 메시지가 바뀌었으면(채팅·글) 창을 그리지 않는다', async () => {
        const t = setup()
        const state = startedOnFirst(t)
        state.matchingState.set({ ...createMatchingState('source'), selectedRange: RANGE })
        state.isEditing.set(true)
        expect(await render(t)).toContain('partial-edit-modal')
        t.ctx.getDatabase()!.characters[0].chats[0].message[0].data = 'replaced'
        expect(await render(t)).not.toContain('partial-edit-modal')
    })
})
