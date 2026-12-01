import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { LISTED_PERSONA_ACTION } from '../../app/actions/Setting/preset/ListedPersonaActions'
import { createTestView } from '../core/view.testkit'
import { ListedPersona } from './listedPersona'

// 기대 HTML 은 원본 reference/src/lib/Setting/listedPersona.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingPresetLists.test.ts.
const win = createJsdomWindow()

async function render(db: Record<string, unknown>) {
    const t = createTestView({ db: { language: 'en', ...db } as never })
    const got = (await ListedPersona({ close: { name: 'test/Parent.svelte#close' } }, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

const personas = [
    { name: 'A <b>', icon: '', personaPrompt: '', note: '' },
    { name: 'B', icon: '', personaPrompt: '', note: 'note & more' },
]

describe('ListedPersona', () => {
    it('제목과 닫기 단추와 줄들을 그린다(고른 줄은 bg-selected)', async () => {
        const { host } = await render({ personas, selectedPersona: 1 })
        expect(host.querySelector('h2')?.textContent).toBe('Persona')
        const rows = Array.from(host.querySelectorAll('button')).slice(1)
        expect(rows.map((b) => b.className.includes('bg-selected'))).toEqual([false, true])
        expect(rows[0].textContent?.trim()).toBe('A <b>')
        expect(rows[1].querySelector('.opacity-75')?.textContent).toBe(' / note & more')
        expect(rows[0].querySelector('.opacity-75')).toBeNull()
    })
    it('사용자 글은 이스케이프된다', async () => {
        const { got } = await render({ personas, selectedPersona: 0 })
        expect(got).toContain('A &lt;b&gt;')
        expect(got).not.toContain('A <b>')
    })
    it('줄 단추는 select 동작에 순번과 close 참조를 싣고, 닫기 단추는 close 를 바로 단다', async () => {
        const { host } = await render({ personas, selectedPersona: 0 })
        const buttons = Array.from(host.querySelectorAll('button'))
        expect(buttons[0].getAttribute('data-act')).toBe('test/Parent.svelte#close')
        expect(buttons[2].getAttribute('data-act')).toBe(LISTED_PERSONA_ACTION.select)
        expect(JSON.parse(buttons[2].getAttribute('data-args') ?? 'null')).toEqual({ index: 1, close: { name: 'test/Parent.svelte#close' } })
    })
    it('DB 가 바뀌면 다시 그리는 영역이다', async () => {
        const { t } = await render({ personas, selectedPersona: 0 })
        expect(t.ctx.regions.affected(['DBState.personas']).length).toBeGreaterThan(0)
    })
})
