import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../adapters/render/jsdomWindow'
import { PERSONA_SETTINGS_ACTION as A, personaSettingsLocalState } from '../../../app/actions/Setting/Pages/Persona/PersonaSettingsActions'
import { createTestView } from '../../core/view.testkit'
import { PersonaSettings } from './PersonaSettings'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/PersonaSettings.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingPresetPersona.test.ts.
const win = createJsdomWindow()

const personas = [
    { name: 'Alice <i>', icon: '', personaPrompt: 'A prompt', note: 'a' },
    { name: 'Bob', icon: 'assets/bob.png', personaPrompt: 'B prompt', note: 'b', largePortrait: true },
]

async function render(selected = 0, services: Record<string, unknown> = {}) {
    const sel = personas[selected]
    const t = createTestView({
        db: { language: 'en', personas, selectedPersona: selected, username: sel.name, userIcon: sel.icon, personaPrompt: sel.personaPrompt, userNote: sel.note } as never,
        services: services as never,
    })
    const got = (await PersonaSettings({}, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

describe('PersonaSettings', () => {
    it('목록의 칸마다 순번과 select 동작이 달리고 고른 칸에 ring-3 이 있다', async () => {
        const { host } = await render(1)
        const buttons = Array.from(host.querySelectorAll('button[data-risu-idx]'))
        expect(buttons.map((b) => b.getAttribute('data-risu-idx'))).toEqual(['0', '1'])
        expect(buttons.map((b) => b.getAttribute('data-act'))).toEqual([A.select, A.select])
        expect(JSON.parse(buttons[1].getAttribute('data-args') ?? 'null')).toEqual({ index: 1 })
        expect(buttons.map((b) => b.querySelector('div')!.className.includes('ring-3'))).toEqual([false, true])
    })
    it('끌기: 칸마다 draggable 과 dragstart·dragover·dragend 동작이 달리고, 목록 상자는 끌기를 받는다', async () => {
        const { host } = await render(0)
        const b = host.querySelector('button[data-risu-idx="1"]')!
        expect(b.getAttribute('draggable')).toBe('true')
        expect(b.getAttribute('data-act-dragstart')).toBe(A.reorderStart)
        expect(JSON.parse(b.getAttribute('data-args-dragstart') ?? 'null')).toEqual({ index: 1 })
        expect(b.getAttribute('data-client-dragstart')).toBe('drag-set-data')
        expect(b.getAttribute('data-act-dragover')).toBe(A.reorderOver)
        expect(b.getAttribute('data-fields-dragover')).toBe('clientX')
        expect(b.getAttribute('data-measure-dragover')).toBe('self')
        expect(b.getAttribute('data-dragtype-dragover')).toBe('application/x-risu-persona-sort')
        expect(b.getAttribute('data-act-dragend')).toBe(A.reorderEnd)
        const box = b.parentElement!
        expect(box.getAttribute('data-client-dragover')).toBe('drop-effect')
        expect(box.hasAttribute('data-act-dragover')).toBe(false)
    })
    it('끄는 동안에는 지역 상태의 순서로 그리고 data-risu-idx 는 원래 순번이다', async () => {
        const t = createTestView({
            db: { language: 'en', personas, selectedPersona: 0, username: 'Alice <i>', userIcon: '', personaPrompt: 'A prompt', userNote: 'a' } as never,
        })
        personaSettingsLocalState(t.session.local).order.set([1, 0])
        const host = (win.document as unknown as Document).createElement('div')
        host.innerHTML = (await PersonaSettings({}, t.ctx)).html
        const buttons = Array.from(host.querySelectorAll('button[data-risu-idx]'))
        expect(buttons.map((x) => x.getAttribute('data-risu-idx'))).toEqual(['1', '0'])
        expect(buttons.map((x) => x.getAttribute('data-item'))).toEqual(['1', '0'])
    })
    it('그림이 있는 칸은 getCharImage(css)의 글을 style 로 쓴다', async () => {
        const calls: [string, string][] = []
        const { host } = await render(1, { getCharImage: async (loc: string, type: string) => { calls.push([loc, type]); return `background: url("${loc}");` } })
        expect(host.querySelector('button[data-risu-idx="1"] div')?.getAttribute('style')).toBe('background: url("assets/bob.png");')
        expect(host.querySelector('button[data-risu-idx="0"] div')?.hasAttribute('style')).toBe(false)
        // 큰 그림 칸은 고른 페르소나의 largePortrait 에 따라 lgcss 이다
        expect(calls).toContainEqual(['assets/bob.png', 'css'])
        expect(calls).toContainEqual(['assets/bob.png', 'lgcss'])
    })
    it('아래 칸: 이름, 메모, 설명 칸과 단추들', async () => {
        const { host, got } = await render(0)
        const inputs = Array.from(host.querySelectorAll('input[type="text"]'))
        expect(inputs.map((i) => i.getAttribute('value'))).toEqual(['Alice <i>', 'a'])
        expect(inputs[0].getAttribute('placeholder')).toBe('User')
        expect(got).toContain('Alice &lt;i&gt;')
        expect(host.querySelector('textarea, [contenteditable]')).not.toBeNull()
        const texts = Array.from(host.querySelectorAll('.flex.gap-2.mt-4 button')).map((b) => [b.textContent?.trim(), b.getAttribute('data-act')])
        expect(texts).toEqual([['Export', A.exportPersona], ['Import', A.importPersona], ['Remove', A.remove]])
        expect(host.querySelector('.flex.gap-2.mt-4 button.bg-red-700')).not.toBeNull()
    })
    it('큰 그림 체크 칸은 고른 페르소나의 값이다', async () => {
        const a = await render(0)
        const b = await render(1)
        expect(a.host.querySelector('input[type="checkbox"]')?.hasAttribute('checked')).toBe(false)
        expect(b.host.querySelector('input[type="checkbox"]')?.hasAttribute('checked')).toBe(true)
        expect(a.host.querySelector('input[type="checkbox"]')?.getAttribute('data-act-change')).toBeTruthy()
    })
    it('큰 그림 단추와 + 단추', async () => {
        const { host } = await render(0)
        expect(host.querySelector('.flex.flex-col.mt-4.mr-4 > button')?.getAttribute('data-act')).toBe(A.selectImage)
        expect(host.querySelector('button.rounded-full')?.getAttribute('data-act')).toBe(A.add)
    })
    it('DB 가 바뀌면 다시 그리는 영역이다', async () => {
        const { t } = await render(0)
        expect(t.ctx.regions.affected(['DBState.personas']).length).toBeGreaterThan(0)
    })
})
