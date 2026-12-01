import { describe, expect, it } from 'vitest'
import { createActionRegistry, snapshotDatabase } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { POPUP_EDITOR_ACTION as A, popupEditorLocalState, registerPopupEditorActions } from './PopupEditorActions'

// 기대값은 원본 reference/src/lib/Others/PopupEditor.svelte 의 핸들러를 읽어 구했다(행 번호는 PopupEditorActions.ts 머리 표).
// 원본과 같은 모양인지는 parity/viewOthersPopupEditor.test.ts 가 원본을 mount 해 견준다.

function setup(language = 'markdown') {
    const t = createTestSession()
    t.session.stores.popUpEditorStore.open = true
    t.session.stores.popUpEditorStore.value = 'hello {{user}}'
    t.session.stores.popUpEditorStore.language = language
    const violations: string[] = []
    const registry = createActionRegistry({
        logger: t.logger,
        databaseCheck: { snapshot: () => snapshotDatabase(t.db), onViolation: (name) => { violations.push(name) } },
    })
    registerPopupEditorActions(registry)
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    const local = () => popupEditorLocalState(t.session.local, t.session.stores)
    return { ...t, registry, run, violations, local }
}

describe('PopupEditor 동작: 닫기(원본 52행, 84-86행)', () => {
    it('닫기 동작은 popUpEditorStore.open 을 끄고 DB 를 고치지 않는다', async () => {
        const t = setup()
        const result = await t.run(A.close, null, null)
        expect(result.status).toBe('started')
        expect(t.session.stores.popUpEditorStore.open).toBe(false)
        expect(t.violations).toEqual([])
    })

    it('인자가 있으면 거절한다', async () => {
        const t = setup()
        const result = await t.run(A.close, { x: 1 }, null)
        expect(result.status).toBe('rejected')
        expect(t.session.stores.popUpEditorStore.open).toBe(true)
    })
})

describe('PopupEditor 동작: 언어 고르기(원본 67-75행)', () => {
    it('처음 언어는 팝업을 연 쪽이 정한 popUpEditorStore.language 다', () => {
        expect(setup('cbs').local().languageMode.get()).toBe('cbs')
    })

    it('처음 언어가 비어 있으면 markdown 이다', () => {
        expect(setup('').local().languageMode.get()).toBe('markdown')
    })

    it('markdown 을 고르면 지역 상태만 바뀌고 팝업 값과 DB 는 그대로다', async () => {
        const t = setup('json')
        const result = await t.run(A.setLanguage, null, 'markdown')
        expect(result.status).toBe('started')
        expect(t.local().languageMode.get()).toBe('markdown')
        expect(t.session.stores.popUpEditorStore.language).toBe('json')
        expect(t.violations).toEqual([])
    })

    it('CBS 는 고를 수 없어 거절한다(원본 option disabled)', async () => {
        const t = setup('markdown')
        const result = await t.run(A.setLanguage, null, 'cbs')
        expect(result.status).toBe('rejected')
        expect(t.local().languageMode.get()).toBe('markdown')
    })

    it('글이 아니면 거절한다', async () => {
        const t = setup('markdown')
        const result = await t.run(A.setLanguage, null, 3)
        expect(result.status).toBe('rejected')
    })
})

describe('PopupEditor 동작: 미리 보기와 토글 칸 켜고 끄기(원본 79행, 97-99행)', () => {
    it('미리 보기 단추는 켜고 끈다', async () => {
        const t = setup()
        expect(t.local().previewing.get()).toBe(false)
        await t.run(A.togglePreview, null, null)
        expect(t.local().previewing.get()).toBe(true)
        await t.run(A.togglePreview, null, null)
        expect(t.local().previewing.get()).toBe(false)
        expect(t.violations).toEqual([])
    })

    it('토글 단추는 토글 칸을 켜고 끈다', async () => {
        const t = setup()
        expect(t.local().showToggles.get()).toBe(false)
        await t.run(A.toggleToggles, null, null)
        expect(t.local().showToggles.get()).toBe(true)
        await t.run(A.toggleToggles, null, null)
        expect(t.local().showToggles.get()).toBe(false)
        expect(t.violations).toEqual([])
    })
})

describe('PopupEditor 동작: 고치는 칸의 글(MonacoEditor bind:value, 원본 119행)', () => {
    it('setValue 는 팝업 값을 바꾸고 DB 는 고치지 않는다', async () => {
        const t = setup()
        const result = await t.run(A.setValue, null, 'changed')
        expect(result.status).toBe('started')
        expect(t.session.stores.popUpEditorStore.value).toBe('changed')
        expect(t.violations).toEqual([])
    })

    it('글이 아니면 거절하고 값을 그대로 둔다', async () => {
        const t = setup()
        const result = await t.run(A.setValue, null, 5)
        expect(result.status).toBe('rejected')
        expect(t.session.stores.popUpEditorStore.value).toBe('hello {{user}}')
    })
})
