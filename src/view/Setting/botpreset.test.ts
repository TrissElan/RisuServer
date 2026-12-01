import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { BOTPRESET_ACTION as A, botpresetLocalState } from '../../app/actions/Setting/preset/BotpresetActions'
import { NOT_MOVED_PREFIX, scopeClass } from '../core'
import { createTestView } from '../core/view.testkit'
import { Botpreset } from './botpreset'

// 기대 HTML 은 원본 reference/src/lib/Setting/botpreset.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingPresetLists.test.ts.
const win = createJsdomWindow()

async function render(opts: { edit?: boolean, diff?: boolean, id?: number, count?: number, modal?: boolean } = {}) {
    const presets = Array.from({ length: opts.count ?? 3 }, (_, i) => ({ name: `P${i}<`, image: i === 0 ? 'assets/p0.png' : '' }))
    const t = createTestView({ db: { language: 'en', botPresets: presets, botPresetsId: opts.id ?? 1, showPromptComparison: opts.diff ?? false } as never })
    const s = botpresetLocalState(t.session.local)
    if (opts.edit) {
        s.editMode.set(true)
    }
    if (opts.modal) {
        s.showDiffModal.set(true)
        s.firstPresetId.set(0)
        s.secondPresetId.set(1)
    }
    const got = (await Botpreset({ close: { name: 'test/Parent.svelte#close' } }, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

const rows = (host: Element) => Array.from(host.querySelectorAll('button')).filter((b) => b.className.includes('border-t-1'))

describe('Botpreset', () => {
    it('프리셋 줄: 번호(아홉째까지), 그림, 이름, 고른 줄', async () => {
        const { host, got } = await render({ count: 11, id: 10 })
        const r = rows(host)
        expect(r.length).toBe(11)
        expect(r[0].querySelector('img')?.getAttribute('src')).toBe('assets/p0.png')
        expect(r[0].querySelector('span.w-2')?.textContent).toBe('1')
        expect(r[8].querySelector('span.w-2')?.textContent).toBe('9')
        expect(r[9].querySelector('span.w-2')).toBeNull()
        expect(r.map((b) => b.className.includes('bg-selected')).lastIndexOf(true)).toBe(10)
        expect(got).toContain('P1&lt;')
        expect(r[1].getAttribute('draggable')).toBe('true')
        expect(r[1].className).toContain('draggable-preset')
    })
    it('구분선은 프리셋 수 + 1 개이다', async () => {
        const { host } = await render()
        expect(host.querySelectorAll('div[role="listitem"]').length).toBe(4)
    })
    it('줄과 단추의 동작', async () => {
        const { host } = await render()
        const r = rows(host)
        expect(r[2].getAttribute('data-act')).toBe(A.select)
        expect(JSON.parse(r[2].getAttribute('data-args') ?? 'null')).toEqual({ index: 2, close: { name: 'test/Parent.svelte#close' } })
        const iconButtons = Array.from(r[2].querySelectorAll('div[role="button"]'))
        expect(iconButtons.map((b) => b.getAttribute('data-act'))).toEqual([A.copy, A.exportPreset, A.remove])
        expect(iconButtons.every((b) => b.hasAttribute('data-stop'))).toBe(true)
        expect(iconButtons.every((b) => b.getAttribute('data-act-keydown') === b.getAttribute('data-act'))).toBe(true)
    })
    it('비교 단추는 showPromptComparison 일 때만 있다', async () => {
        const off = await render()
        expect(rows(off.host)[0].querySelectorAll('div[role="button"]').length).toBe(3)
        const on = await render({ diff: true })
        const buttons = Array.from(rows(on.host)[0].querySelectorAll('div[role="button"]'))
        expect(buttons.map((b) => b.getAttribute('data-act'))).toEqual([A.toggleDiff, A.copy, A.exportPreset, A.remove])
    })
    it('고치기 모드: 이름 칸이 나오고 번호와 그림은 사라지며 줄은 끌 수 없다', async () => {
        const { host } = await render({ edit: true })
        const r = rows(host)
        expect(r[0].getAttribute('draggable')).toBe('false')
        expect(r[0].className).not.toContain('draggable-preset')
        expect(r[0].querySelector('img')).toBeNull()
        const input = r[1].querySelector('input')!
        expect(input.getAttribute('value')).toBe('P1<')
        expect(input.getAttribute('data-act-input')).toBe(A.setName)
    })
    it('아래 단추들과 도움말 글', async () => {
        const { host } = await render()
        const bottom = Array.from(host.querySelectorAll('.mt-2.items-center button')).map((b) => b.getAttribute('data-act'))
        expect(bottom).toEqual([A.add, A.importPreset, A.toggleEdit])
        expect(host.textContent).toContain('You can quickly change preset by Ctrl + (Index of Preset)')
    })
    it('범위 class: 안쪽 상자, 구분선, 프리셋 줄에 달고 class: 지시문 앞에 온다', async () => {
        const { host } = await render({ id: 1 })
        const hash = scopeClass('lib/Setting/botpreset.svelte')
        expect(hash).toMatch(/^svelte-/)
        const scoped = Array.from(host.querySelectorAll('.' + hash))
        expect(scoped.length).toBe(1 + 4 + 3)
        expect(host.querySelector('.break-any')?.classList.contains(hash)).toBe(true)
        expect(rows(host)[1].getAttribute('class')).toBe('flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer ' + hash + ' bg-selected draggable-preset')
        expect(host.querySelector('div[role="listitem"]')?.getAttribute('class')).toBe('w-full transition-all duration-200 ' + hash + ' h-0.5 hover:bg-gray-600')
        expect(host.querySelector('h2')?.classList.contains(hash)).toBe(false)
    })
    it('끌기: 줄은 끌기 데이터·위치 재기·놓기를 달고, 고치기 모드에서는 끌기 시작을 막는다', async () => {
        const { host } = await render()
        const row = rows(host)[1]
        expect(row.getAttribute('data-act-dragstart')).toBe(A.dragStart)
        expect(row.getAttribute('data-client-dragstart')).toBe('drag-set-data')
        expect(JSON.parse(row.getAttribute('data-client-arg-dragstart') ?? 'null')).toEqual({ data: { 'text/plain': 'preset', 'application/x-risu-preset-drag': '1' }, effectAllowed: 'move', image: 'self' })
        expect(row.getAttribute('data-act-dragend')).toBe(A.dragEnd)
        expect(row.getAttribute('data-act-dragover')).toBe(A.dragOverItem)
        expect(row.getAttribute('data-dragtype-dragover')).toBe('application/x-risu-preset-drag')
        expect(row.getAttribute('data-measure-dragover')).toBe('self')
        expect(row.getAttribute('data-fields-dragover')).toBe('dataTransferTypes,clientY')
        expect(row.getAttribute('data-client-dragover')).toBe('drop-effect')
        expect(row.getAttribute('data-client-arg-dragover')).toBe('move')
        expect(row.hasAttribute('data-prevent-dragover')).toBe(true)
        expect(row.hasAttribute('data-stop-dragover')).toBe(true)
        expect(row.getAttribute('data-act-drop')).toBe(A.dropItem)
        expect(row.getAttribute('data-fields-drop')).toBe('dataTransferTypes,dragData')
        const edit = await render({ edit: true })
        const editRow = rows(edit.host)[1]
        expect(editRow.hasAttribute('data-act-dragstart')).toBe(false)
        expect(editRow.hasAttribute('data-client-dragstart')).toBe(false)
        expect(editRow.hasAttribute('data-prevent-dragstart')).toBe(true)
    })
    it('끌기: 구분선은 순번을 인자로 달고 dragover·dragleave·drop 을 받는다', async () => {
        const { host } = await render()
        const dividers = Array.from(host.querySelectorAll('div[role="listitem"]'))
        expect(dividers.map((d) => JSON.parse(d.getAttribute('data-args-dragover') ?? 'null'))).toEqual([{ index: 0 }, { index: 1 }, { index: 2 }, { index: 3 }])
        const last = dividers[3]
        expect(last.getAttribute('data-act-dragover')).toBe(A.dragOverDivider)
        expect(last.getAttribute('data-act-dragleave')).toBe(A.dragLeave)
        expect(last.getAttribute('data-act-drop')).toBe(A.dropDivider)
        expect(JSON.parse(last.getAttribute('data-args-drop') ?? 'null')).toEqual({ index: 3 })
        expect(last.getAttribute('data-fields-drop')).toBe('dataTransferTypes,dragData')
        expect(last.getAttribute('data-dragtype-drop')).toBe('application/x-risu-preset-drag')
    })
    it('비교 창(PromptDiffModal)은 제외 대상이라 열려도 오류 없이 그린다', async () => {
        const { got } = await render({ modal: true })
        expect(got).not.toContain(NOT_MOVED_PREFIX)
    })
})
