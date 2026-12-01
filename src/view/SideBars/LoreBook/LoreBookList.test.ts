import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import { LOREBOOK_DRAG_TYPE, LOREBOOK_LIST_ACTION as A, applyLoreBookMove, loreBookListInstance, loreBookListLocalState, registerLoreBookListActions } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import type { loreBook } from '../../../domain/lorebook'
import { createTestView } from '../../core/view.testkit'
import { LoreBookList } from './LoreBookList'

// 기대값은 원본 reference/src/lib/SideBars/LoreBook/LoreBookList.svelte 의 마크업과 핸들러를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSideBarLoreBookList.test.ts 가 원본을 mount 해 견준다.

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
    registerLoreBookListActions(registry, { logger: t.logger, getDatabase: () => t.db })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, run }
}

const source = { kind: 'character', submenu: 0 } as const
const measure = (top: number, height: number) => ({
    self: {
        clientWidth: 100, clientHeight: height, scrollWidth: 100, scrollHeight: height, scrollTop: 0, scrollLeft: 0,
        offsetWidth: 100, offsetHeight: height, offsetTop: top, offsetLeft: 0, left: 0, top, right: 100, bottom: top + height, width: 100, height,
    },
})
const dropInput = (idx: number, clientY: number, top: number, height: number) => ({
    value: null,
    fields: { dataTransferTypes: [LOREBOOK_DRAG_TYPE], dragData: JSON.stringify({ idx, idgroup: 'a' }), clientY },
    measures: measure(top, height),
})

describe('LoreBookList 화면', () => {
    it('빈 배열이면 No Lorebook', async () => {
        const t = setup([])
        const got = (await LoreBookList({ source }, t.ctx)).html
        expect(got).toContain('No Lorebook')
        expect(got).toContain('data-show-folder=""')
    })

    it('항목과 숨은 표시(필터된 항목)를 원본처럼 그린다', async () => {
        const t = setup([book({ comment: 'A' }), book({ comment: 'B', folder: 'F' }), book({ comment: 'C' })])
        const got = (await LoreBookList({ source }, t.ctx)).html
        expect(got).toContain('data-risu-idx="0"')
        expect(got).toContain('data-risu-idx="2"')
        // 폴더에 든 항목은 숨은 표시로 남는다
        expect(got).toContain('data-risu-idx="1"')
        expect(got).toContain('style="display: none;"')
        expect(got).toContain('data-act-drop="lib/SideBars/LoreBook/LoreBookList.svelte#drop"')
        expect(got).toContain('data-act-drop="lib/SideBars/LoreBook/LoreBookList.svelte#dropContainer"')
    })

    it('showFolder 면 그 폴더의 항목만 보이고 나머지는 숨은 표시', async () => {
        const t = setup([book({ comment: 'A' }), book({ comment: 'B', folder: 'F' }), book({ comment: 'C', folder: 'F' })])
        const got = (await LoreBookList({ source, showFolder: 'F' }, t.ctx)).html
        expect(got).toContain('data-show-folder="F"')
        expect(got).toContain('B')
        expect(got).toContain('C')
        expect(got).not.toContain('>A<')
    })

    it('globalMode 면 아무것도 그리지 않는다', async () => {
        const t = setup([book({ comment: 'A' })])
        const got = (await LoreBookList({ globalMode: true, source: { kind: 'global' } }, t.ctx)).html
        expect(got).not.toContain('A')
        expect(got).not.toContain('No Lorebook')
    })

    it('externalLoreBooks 를 주면 그 배열을 그린다', async () => {
        const t = setup([])
        const got = (await LoreBookList({ externalLoreBooks: [book({ comment: 'M' })], source: { kind: 'module', id: 'm1' } }, t.ctx)).html
        expect(got).toContain('M')
    })
})

describe('LoreBookList 동작', () => {
    it('open·close 는 열린 순번을 넣고 뺀다', async () => {
        const t = setupActions([book(), book()])
        const instance = loreBookListInstance(source, '')
        await t.run(A.open, { index: 1, source, showFolder: '' }, true)
        expect(loreBookListLocalState(t.session.local, instance).openedIndices.get()).toEqual([1])
        await t.run(A.close, { index: 1, source, showFolder: '' }, true)
        expect(loreBookListLocalState(t.session.local, instance).openedIndices.get()).toEqual([])
    })

    it('remove: 폴더면 자식까지 지우고 열린 순번을 옮긴다', async () => {
        const t = setupActions([
            book({ mode: 'folder', key: 'F', comment: 'F' }),
            book({ folder: 'F' }),
            book({ folder: 'F' }),
            book({ comment: 'other' }),
        ])
        const instance = loreBookListInstance(source, '')
        loreBookListLocalState(t.session.local, instance).openedIndices.set([0, 1, 3])
        await t.run(A.remove, { index: 0, source, showFolder: '' })
        expect(t.db.characters[0].globalLore).toHaveLength(1)
        expect(t.db.characters[0].globalLore[0].comment).toBe('other')
        expect(loreBookListLocalState(t.session.local, instance).openedIndices.get()).toEqual([0])
    })

    it('remove: 일반 항목은 하나만 지운다', async () => {
        const t = setupActions([book({ comment: 'A' }), book({ comment: 'B' }), book({ comment: 'C' })])
        const instance = loreBookListInstance(source, '')
        loreBookListLocalState(t.session.local, instance).openedIndices.set([2])
        await t.run(A.remove, { index: 1, source, showFolder: '' })
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['A', 'C'])
        expect(loreBookListLocalState(t.session.local, instance).openedIndices.get()).toEqual([1])
    })

    it('drop: 같은 목록 안에서 앞으로 옮긴다', async () => {
        const t = setupActions([book({ comment: 'A' }), book({ comment: 'B' }), book({ comment: 'C' })])
        // A(0)를 B(1) 아래쪽 절반에 놓는다 → [B, A, C]
        await t.run(A.drop, { index: 1, source, showFolder: '' }, dropInput(0, 90, 0, 100))
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['B', 'A', 'C'])
    })

    it('drop: 같은 목록 안에서 뒤로 옮긴다', async () => {
        const t = setupActions([book({ comment: 'A' }), book({ comment: 'B' }), book({ comment: 'C' })])
        // C(2)를 A(0) 위쪽 절반에 놓는다 → [C, A, B]
        await t.run(A.drop, { index: 0, source, showFolder: '' }, dropInput(2, 10, 0, 100))
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['C', 'A', 'B'])
    })

    it('drop: 자기 자신 위에 놓으면 아무것도 하지 않는다', async () => {
        const t = setupActions([book({ comment: 'A' }), book({ comment: 'B' })])
        await t.run(A.drop, { index: 0, source, showFolder: '' }, dropInput(0, 90, 0, 100))
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['A', 'B'])
    })

    it('drop: 폴더 사이를 옮기면 folder 를 바꾸고 폴더 바로 뒤에 모은다', async () => {
        const t = setupActions([
            book({ mode: 'folder', key: 'F1', comment: 'F1' }),
            book({ comment: 'a', folder: 'F1' }),
            book({ mode: 'folder', key: 'F2', comment: 'F2' }),
            book({ comment: 'b', folder: 'F2' }),
            book({ comment: 'c', folder: 'F2' }),
        ])
        // a(1)를 F2 의 b(3) 아래쪽 절반에 놓는다 → F2 의 b 뒤로
        await t.run(A.drop, { index: 3, source, showFolder: 'F2' }, dropInput(1, 90, 0, 100))
        const lore = t.db.characters[0].globalLore
        expect(lore.map((b) => b.comment)).toEqual(['F1', 'F2', 'b', 'a', 'c'])
        expect(lore[3].folder).toBe('F2')
    })

    it('dropContainer: 목록의 빈 자리에 놓으면 끝에 넣는다', async () => {
        const t = setupActions([book({ comment: 'A' }), book({ comment: 'B' }), book({ comment: 'C' })])
        await t.run(A.dropContainer, { source, showFolder: '' }, { value: null, fields: { dataTransferTypes: [LOREBOOK_DRAG_TYPE], dragData: JSON.stringify({ idx: 0, idgroup: 'a' }) } })
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['B', 'C', 'A'])
    })

    it('drop: 다른 끌기 종류면 무시한다', async () => {
        const t = setupActions([book({ comment: 'A' }), book({ comment: 'B' })])
        await t.run(A.drop, { index: 1, source, showFolder: '' }, { value: null, fields: { dataTransferTypes: ['text/plain'], dragData: null, clientY: 90 }, measures: measure(0, 100) })
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['A', 'B'])
    })
})

describe('applyLoreBookMove', () => {
    it('폴더 바로 뒤에 그 폴더의 항목을 모은다', () => {
        const f = book({ mode: 'folder', key: 'F' })
        const a = book({ comment: 'a', folder: 'F' })
        const b = book({ comment: 'b' })
        const c = book({ comment: 'c', folder: 'F' })
        const result = applyLoreBookMove([f, b, a, c], '', '', 1, 0)
        expect(result?.map((x) => x.comment)).toEqual(['b', '', 'a', 'c'])
    })
})
