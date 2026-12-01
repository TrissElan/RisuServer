import { describe, expect, it } from 'vitest'
import { CUSTOM_SIDEBAR_ACTION } from '../../app/actions/SideBars/CustomSidebarActions'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import { CustomSidebar } from './CustomSidebar'

// 기대 HTML 은 원본 reference/src/lib/SideBars/CustomSidebar.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarCustomSidebar.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

function setup(db: Partial<Database> = {}) {
    const t = createTestView({ db })
    t.session.stores.selectedCharID.set(0)
    const render = async () => body((await CustomSidebar({}, t.ctx)).html)
    const raw = async () => (await CustomSidebar({}, t.ctx)).html
    return { t, render, raw }
}

const character = { chatPage: 0, chats: [{ bindedPersona: '' }] }
const persona = { name: 'Persona A', personaPrompt: '', icon: '', id: 'pid', note: 'a note' }

describe('CustomSidebar', () => {
    it('항목이 없으면 바깥 div 만 그린다', async () => {
        const { render } = setup({ customSidebarItems: [] })
        expect(await render()).toBe('<div class="rounded-sm flex flex-col w-full gap-2"></div>')
    })

    it('preset: 프리셋 이름이 있으면 그 이름, 없으면 language.presets', async () => {
        const withName = setup({
            customSidebarItems: [{ id: 'p1', type: 'preset', subType: '', label: '' }],
            botPresets: [{ name: 'My Preset' }] as never,
            botPresetsId: 0,
        })
        const got = await withName.render()
        expect(got).toContain(`data-act="${CUSTOM_SIDEBAR_ACTION.togglePresetList}"`)
        expect(got).toContain('>My Preset</button>')

        const withoutName = setup({
            customSidebarItems: [{ id: 'p1', type: 'preset', subType: '', label: '' }],
            botPresets: [{ name: '' }] as never,
            botPresetsId: 0,
        })
        expect(await withoutName.render()).toContain('>Presets</button>')
    })

    it('loadout: 마지막 로드아웃 이름이 있으면 그 이름, 없으면 language.loadouts', async () => {
        const withName = setup({
            customSidebarItems: [{ id: 'l1', type: 'loadout', subType: '', label: '' }],
            lastLoadedLoadoutName: 'Loadout A',
        })
        const got = await withName.render()
        expect(got).toContain(`data-act="${CUSTOM_SIDEBAR_ACTION.toggleLoadoutModal}"`)
        expect(got).toContain('>Loadout A</button>')

        const withoutName = setup({
            customSidebarItems: [{ id: 'l1', type: 'loadout', subType: '', label: '' }],
            lastLoadedLoadoutName: '',
        })
        expect(await withoutName.render()).toContain('>Loadouts</button>')
    })

    it('persona(묶이지 않음): 사용자 이름, 핀은 text-textcolor2, note 없음', async () => {
        const { render } = setup({
            customSidebarItems: [{ id: 'pe1', type: 'persona', subType: '', label: '' }],
            characters: [character] as never,
            personas: [persona] as never,
            selectedPersona: 0,
            username: 'User',
        })
        const got = await render()
        expect(got).toContain(`data-act="${CUSTOM_SIDEBAR_ACTION.togglePersonaList}"`)
        expect(got).toContain('<span>User</span>')
        expect(got).toContain('class="ml-2 text-textcolor2"')
        expect(got).not.toContain('a note')
    })

    it('persona(묶임): 페르소나 이름과 note, 핀은 text-textcolor', async () => {
        const { render } = setup({
            customSidebarItems: [{ id: 'pe1', type: 'persona', subType: '', label: '' }],
            characters: [{ chatPage: 0, chats: [{ bindedPersona: 'pid' }] }] as never,
            personas: [persona] as never,
            selectedPersona: 0,
            username: 'User',
        })
        const got = await render()
        expect(got).toContain('<span>Persona A</span>')
        expect(got).toContain('<span class="text-xs text-textcolor2">a note</span>')
        expect(got).toContain('class="ml-2 text-textcolor"')
    })

    it('model: ModelList 단추를 그리고 bind 는 setAiModel 이다', async () => {
        const { render } = setup({
            customSidebarItems: [{ id: 'm1', type: 'model', subType: '', label: '' }],
            aiModel: 'reverse_proxy',
        })
        const got = await render()
        expect(got).toContain('>Custom API</button>')
        expect(got).toContain(`data-act="lib/UI/ModelList.svelte#open"`)
    })

    it('setting: SettingRenderer 를 항목 id 로 그린다', async () => {
        const { raw } = setup({
            customSidebarItems: [{ id: 's1', type: 'setting', subType: 'display.zoomsize', label: '' }],
        })
        const got = await raw()
        expect(got).toContain('<!--r:lib/Setting/SettingRenderer.svelte/s1-->')
    })

    it('databaseKey 처럼 다루지 않는 종류는 아무것도 그리지 않는다', async () => {
        const { render } = setup({
            customSidebarItems: [{ id: 'd1', type: 'databaseKey', subType: '', label: '' }],
        })
        expect(await render()).toBe('<div class="rounded-sm flex flex-col w-full gap-2"></div>')
    })
})
