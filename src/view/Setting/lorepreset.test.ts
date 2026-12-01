import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { LOREPRESET_ACTION as A, lorepresetLocalState } from '../../app/actions/Setting/preset/LorepresetActions'
import { createTestView } from '../core/view.testkit'
import { Lorepreset } from './lorepreset'

// 기대 HTML 은 원본 reference/src/lib/Setting/lorepreset.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingPresetLists.test.ts.
const win = createJsdomWindow()

async function render(editMode = false, page = 1) {
    const t = createTestView({ db: { language: 'en', loreBook: [{ name: 'L1', data: [] }, { name: 'L<2>', data: [] }], loreBookPage: page } as never })
    if (editMode) {
        lorepresetLocalState(t.session.local).editMode.set(true)
    }
    const got = (await Lorepreset({ close: { name: 'test/Parent.svelte#close' } }, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

describe('Lorepreset', () => {
    it('줄마다 이름과 지우기 칸을 그리고 고른 쪽은 bg-selected 이다', async () => {
        const { host, got } = await render()
        expect(host.querySelector('h2')?.textContent).toBe('Lorebook')
        const rows = Array.from(host.querySelectorAll('button')).filter((b) => b.className.includes('border-t-1'))
        expect(rows.map((b) => b.textContent?.trim())).toEqual(['L1', 'L<2>'])
        expect(rows.map((b) => b.className.includes('bg-selected'))).toEqual([false, true])
        expect(got).toContain('L&lt;2&gt;')
        expect(rows[1].getAttribute('data-act')).toBe(A.select)
        expect(JSON.parse(rows[1].getAttribute('data-args') ?? 'null')).toEqual({ index: 1 })
    })
    it('지우기 칸은 클릭과 Enter 키가 같은 동작이고 줄의 동작으로 번지지 않는다', async () => {
        const { host } = await render()
        const trash = host.querySelector('div[role="button"]')!
        expect(trash.getAttribute('data-act')).toBe(A.remove)
        expect(trash.hasAttribute('data-stop')).toBe(true)
        expect(trash.getAttribute('data-act-keydown')).toBe(A.remove)
        expect(trash.getAttribute('data-key-keydown')).toBe('Enter')
    })
    it('고치기 모드에서는 이름 칸이 나온다', async () => {
        const { host } = await render(true)
        const inputs = Array.from(host.querySelectorAll('input'))
        expect(inputs.map((i) => i.getAttribute('value'))).toEqual(['L1', 'L<2>'])
        expect(inputs[0].getAttribute('data-act-input')).toBe(A.setName)
        expect(JSON.parse(inputs[1].getAttribute('data-args-input') ?? 'null')).toEqual({ index: 1 })
    })
    it('단추: 더하기와 고치기 전환, 닫기', async () => {
        const { host } = await render()
        const acts = Array.from(host.querySelectorAll('button')).map((b) => b.getAttribute('data-act'))
        expect(acts[0]).toBe('test/Parent.svelte#close')
        expect(acts.slice(-2)).toEqual([A.add, A.toggleEdit])
    })
    it('DB 나 지역 상태가 바뀌면 다시 그리는 영역이다', async () => {
        const { t } = await render()
        expect(t.ctx.regions.affected(['DBState.loreBook']).length).toBeGreaterThan(0)
        expect(t.ctx.regions.affected(['local:["lib/Setting/lorepreset.svelte","editMode",null]']).length).toBeGreaterThan(0)
    })
})
