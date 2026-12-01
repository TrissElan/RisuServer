import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import { yieldTurn } from '../../../app/session/session.testkit'
import { LOREBOOK_DATA_ACTION as A, registerLoreBookDataActions } from '../../../app/actions/SideBars/LoreBook/LoreBookDataActions'
import { LOREBOOK_LIST_ACTION, registerLoreBookListActions } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import type { loreBook } from '../../../domain/lorebook'
import { createTestView } from '../../core/view.testkit'
import { LoreBookData } from './LoreBookData'

// 기대값은 원본 reference/src/lib/SideBars/LoreBook/LoreBookData.svelte 의 마크업과 핸들러를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSideBarLoreBookData.test.ts 가 원본을 mount 해 견준다.

const book = (over: Partial<loreBook> = {}): loreBook => ({
    key: '', secondkey: '', insertorder: 100, comment: '', content: '', mode: 'normal', alwaysActive: false, selective: false, ...over,
})

function setup(books: loreBook[], extra: Record<string, unknown> = {}) {
    const t = createTestView({
        db: { characters: [{ type: 'character', name: 'A', chats: [{ localLore: [] }], chatPage: 0, globalLore: books }], ...extra } as never,
    })
    t.session.stores.selectedCharID.set(0)
    return t
}

function setupActions(books: loreBook[], extra: Record<string, unknown> = {}) {
    const t = setup(books, extra)
    const registry = createActionRegistry({ logger: t.logger })
    let n = 0
    registerLoreBookDataActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => t.ctx.language, ids: { uuid: () => `id-${++n}` } })
    registerLoreBookListActions(registry, { logger: t.logger, getDatabase: () => t.db })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const answer = async (msg: string) => {
        t.session.stores.alertStore.set({ type: 'none', msg })
        for (let i = 0; i < 6; i++) {
            await yieldTurn()
        }
    }
    return { ...t, registry, run, answer, changed }
}

const source = { kind: 'character', submenu: 0 } as const

describe('LoreBookData 화면', () => {
    it('일반 항목(닫힘): 이름·해/링크·X 단추, 범위 class, 끌기 표시', async () => {
        const t = setup([book({ comment: 'Lore <1>', key: 'k' })])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', source }, t.ctx)).html
        expect(got).toContain('data-risu-idx="0"')
        expect(got).toContain('data-risu-idgroup="a"')
        expect(got).toContain('Lore &lt;1&gt;')
        // 범위 class 는 .valuer·.endflex 단추에만 붙는다
        expect(got).toContain('class="endflex valuer border-darkborderc flex items-center svelte-13vm1c4"')
        expect(got).toContain('class="valuer svelte-13vm1c4"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#toggle"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#toggleAlwaysActive"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#remove"')
        // 끌기 손잡이와 놓는 자리
        expect(got).toContain('draggable="true"')
        expect(got).toContain('data-client-dragstart="drag-set-data"')
        expect(got).toContain('data-act-drop="lib/SideBars/LoreBook/LoreBookList.svelte#drop"')
        expect(got).toContain('data-dragtype-drop="application/x-risu-lorebook-drag"')
        // 닫혀 있으면 몸통이 없다
        expect(got).not.toContain('lorebook-a-0-content')
    })

    it('일반 항목(열림): 칸과 토큰 수', async () => {
        const t = setup([book({ comment: 'L', key: 'k', content: 'abcd', activationPercent: 50 })])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', isOpen: true, source }, t.ctx)).html
        expect(got).toContain('4 Tokens')
        expect(got).toContain('data-act-input="lib/SideBars/LoreBook/LoreBookData.svelte#setField"')
        expect(got).toContain('&quot;field&quot;:&quot;comment&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;key&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;content&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;activationPercent&quot;')
        expect(got).toContain('&quot;onChange&quot;:{&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookData.svelte#clampActivationPercent&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;insertorder&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;alwaysActive&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;selective&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;useRegex&quot;')
    })

    it('lorePlus 면 활성키·확률·삽입순서·selective·useRegex 칸이 없다', async () => {
        const t = setup([book({ comment: 'L', key: 'k', content: 'x' })])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', isOpen: true, lorePlus: true, source }, t.ctx)).html
        expect(got).not.toContain('&quot;field&quot;:&quot;key&quot;')
        expect(got).not.toContain('&quot;field&quot;:&quot;insertorder&quot;')
        expect(got).not.toContain('&quot;field&quot;:&quot;selective&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;comment&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;content&quot;')
    })

    it('폴더(열림): 폴더 이름 칸, 자식 목록(folderList), + 단추', async () => {
        const t = setup([book({ mode: 'folder', key: '\uF000folder:x', comment: 'F' })])
        let called: unknown = null
        const folderList = async (props: unknown) => {
            called = props
            return (await import('../../core')).html`<i data-nested="1"></i>`
        }
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', isOpen: true, source, folderList }, t.ctx)).html
        expect(got).toContain('Folder Name')
        expect(got).toContain('data-nested="1"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#addChild"')
        expect(called).toMatchObject({ showFolder: '\uF000folder:x', source })
    })

    it('열린 폴더는 no-sort 이고 끌기 표시가 없다', async () => {
        const t = setup([book({ mode: 'folder', key: '\uF000folder:x', comment: 'F' })])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', openFolders: 1, source }, t.ctx)).html
        expect(got).toContain('no-sort')
        expect(got).not.toContain('draggable="true"')
        expect(got).not.toContain('data-act-drop')
    })

    it('dragDisabled 면 끌기 표시가 없다', async () => {
        const t = setup([book({ comment: 'L' })])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', dragDisabled: true, source }, t.ctx)).html
        expect(got).not.toContain('draggable="true"')
        expect(got).not.toContain('data-act-drop')
    })

    it('자식 항목: 부모 이름과 책 단추, X 단추', async () => {
        const parent = book({ comment: 'Parent', key: 'pk', id: 'pid' })
        const child = book({ mode: 'child', id: 'pid' })
        const t = setup([parent, child])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[1], idx: 1, idgroup: 'a', source }, t.ctx)).html
        expect(got).toContain('Parent')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#childDesc"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#childRemove"')
        expect(got).not.toContain('data-act="lib/SideBars/LoreBook/LoreBookData.svelte#toggleAlwaysActive"')
    })

    it('마지막 항목이면 테두리 class 가 다르다', async () => {
        const t = setup([book({ comment: 'L' })])
        const got = (await LoreBookData({ value: t.db.characters[0].globalLore[0], idx: 0, idgroup: 'a', isLastInContainer: true, source }, t.ctx)).html
        expect(got).toContain('pb-0 mb-0 border-0')
        expect(got).not.toContain('border-b-selected')
    })
})

describe('LoreBookData 동작', () => {
    it('setField: 칸 값을 DB 에 쓰고 바뀜을 알린다', async () => {
        const t = setupActions([book({ comment: 'old' })])
        await t.run(A.setField, { index: 0, source, field: 'comment' }, 'new <1>')
        expect(t.db.characters[0].globalLore[0].comment).toBe('new <1>')
        expect(t.changed).toContain('DBState.characters')
        await t.run(A.setField, { index: 0, source, field: 'alwaysActive' }, true)
        expect(t.db.characters[0].globalLore[0].alwaysActive).toBe(true)
        await t.run(A.setField, { index: 0, source, field: 'insertorder' }, 7)
        expect(t.db.characters[0].globalLore[0].insertorder).toBe(7)
        await t.run(A.setField, { index: 0, source, field: 'activationPercent' }, null)
        expect(t.db.characters[0].globalLore[0].activationPercent).toBeNull()
    })

    it('setField: 목록에 없는 칸은 거절하고, 틀린 입력은 DB 를 고치지 않는다', async () => {
        const t = setupActions([book({ comment: 'keep' })])
        expect((await t.run(A.setField, { index: 0, source, field: 'mode' }, 'x')).status).toBe('rejected')
        await t.run(A.setField, { index: 0, source, field: 'comment' }, 3)
        expect(t.db.characters[0].globalLore[0].comment).toBe('keep')
        await t.run(A.setField, { index: 0, source, field: 'alwaysActive' }, 'x')
        expect(t.db.characters[0].globalLore[0].alwaysActive).toBe(false)
    })

    it('toggleAlwaysActive: 폴더면 자식도 함께 뒤집는다', async () => {
        const t = setupActions([
            book({ mode: 'folder', key: 'F', alwaysActive: false }),
            book({ folder: 'F', alwaysActive: false }),
            book({ folder: 'F', alwaysActive: false }),
            book({ alwaysActive: false }),
        ])
        await t.run(A.toggleAlwaysActive, { index: 0, source })
        expect(t.db.characters[0].globalLore.map((b) => b.alwaysActive)).toEqual([true, true, true, false])
        await t.run(A.toggleAlwaysActive, { index: 0, source })
        expect(t.db.characters[0].globalLore.map((b) => b.alwaysActive)).toEqual([false, false, false, false])
    })

    it('addChild: 폴더에 원본과 같은 기본값의 항목을 넣는다', async () => {
        const t = setupActions([book({ mode: 'folder', key: 'F' })])
        await t.run(A.addChild, { index: 0, source })
        expect(t.db.characters[0].globalLore).toHaveLength(2)
        expect(t.db.characters[0].globalLore[1]).toEqual({
            key: '', comment: '', content: '', mode: 'normal', insertorder: 100, alwaysActive: true, secondkey: '', selective: false, folder: 'F',
        })
    })

    it('clampActivationPercent: 0~100 으로 자른다', async () => {
        const t = setupActions([book({ activationPercent: -5 })])
        await t.run(A.clampActivationPercent, { index: 0, source }, '-5')
        expect(t.db.characters[0].globalLore[0].activationPercent).toBe(0)
        t.db.characters[0].globalLore[0].activationPercent = 150
        await t.run(A.clampActivationPercent, { index: 0, source }, '150')
        expect(t.db.characters[0].globalLore[0].activationPercent).toBe(100)
    })

    it('toggle: secondkey 를 채우고 부모의 onOpen/onClose 를 부른다', async () => {
        const t = setupActions([book({ comment: 'L' })])
        const calls: unknown[] = []
        t.registry.register({ name: 'test/Parent.svelte#open', run: ({ input }) => { calls.push(['open', input]) } })
        t.registry.register({ name: 'test/Parent.svelte#close', run: ({ input }) => { calls.push(['close', input]) } })
        await t.run(A.toggle, { index: 0, source, isOpen: false, onOpen: { name: 'test/Parent.svelte#open' }, onClose: { name: 'test/Parent.svelte#close' } })
        expect(t.db.characters[0].globalLore[0].secondkey).toBe('')
        expect(calls).toEqual([['open', true]])
        await t.run(A.toggle, { index: 0, source, isOpen: true, onOpen: { name: 'test/Parent.svelte#open' }, onClose: { name: 'test/Parent.svelte#close' } })
        expect(calls).toEqual([['open', true], ['close', true]])
    })

    it('remove: 확인창에서 아니오면 지우지 않고, 예면 지운다', async () => {
        const t = setupActions([book({ comment: 'L' })])
        const args = {
            index: 0, source, isOpen: false,
            onClose: { name: LOREBOOK_LIST_ACTION.close, args: { index: 0, source, showFolder: '' } },
            onRemove: { name: LOREBOOK_LIST_ACTION.remove, args: { index: 0, source, showFolder: '' } },
        }
        const pending = t.run(A.remove, args)
        await t.answer('no')
        await pending
        expect(t.db.characters[0].globalLore).toHaveLength(1)
        const pending2 = t.run(A.remove, args)
        await t.answer('yes')
        await pending2
        expect(t.db.characters[0].globalLore).toHaveLength(0)
    })

    it('remove: 자식이 있는 폴더는 첫 확인창을 한 번 더 묻는다', async () => {
        const t = setupActions([book({ mode: 'folder', key: 'F', comment: 'F' }), book({ folder: 'F' })])
        const calls: unknown[] = []
        t.registry.register({ name: 'test/Parent.svelte#remove', run: () => { calls.push('remove') } })
        t.registry.register({ name: 'test/Parent.svelte#close', run: () => { calls.push('close') } })
        const args = { index: 0, source, isOpen: false, onClose: { name: 'test/Parent.svelte#close' }, onRemove: { name: 'test/Parent.svelte#remove' } }
        const pending = t.run(A.remove, args)
        await t.answer('no')
        await pending
        expect(t.db.characters[0].globalLore).toHaveLength(2)
        expect(calls).toEqual([])
    })

    it('childDesc: childLoreDesc 를 markdown 알림으로 띄운다', async () => {
        const t = setupActions([book({ mode: 'child' })])
        await t.run(A.childDesc, null)
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'markdown', msg: t.ctx.language.childLoreDesc })
    })

    it('toggleLocalActive: 채팅의 localLore 에 넣고 뺀다', async () => {
        const t = setupActions([book({ comment: 'L', id: 'pid' })])
        await t.run(A.toggleLocalActive, { index: 0, source }, true)
        const chat = t.db.characters[0].chats[0]
        expect(chat.localLore).toHaveLength(1)
        expect(chat.localLore[0]).toMatchObject({ mode: 'child', id: 'pid', alwaysActive: true })
        await t.run(A.toggleLocalActive, { index: 0, source }, false)
        expect(chat.localLore).toHaveLength(0)
    })
})
