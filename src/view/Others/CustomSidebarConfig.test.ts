import { describe, expect, it } from 'vitest'
import { CUSTOM_SIDEBAR_CONFIG_ACTION as A, customSidebarConfigLocalState } from '../../app/actions/Others/CustomSidebarConfigActions'
import { createSettingCatalog } from '../../app/setting/catalog'
import type { Database } from '../../domain/database'
import { languageFor } from '../../shared/lang'
import { createTestView } from '../core/view.testkit'
import { CustomSidebarConfig } from './CustomSidebarConfig'

// 기대값은 원본 reference/src/lib/Others/CustomSidebarConfig.svelte 의 마크업을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersCustomSidebarConfig.test.ts 가 원본을 mount 해 견준다.

const EN = languageFor('en')

function makeDb(items: Record<string, unknown>[] = []): Database {
    return {
        usePlainFetch: false,
        language: 'en',
        characters: [],
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: items,
    } as unknown as Database
}

function setup(items: Record<string, unknown>[] = []) {
    const t = createTestView({ db: makeDb(items) })
    const state = customSidebarConfigLocalState(t.session.local)
    return { ...t, state }
}

async function render(items: Record<string, unknown>[] = []): Promise<string> {
    const t = setup(items)
    return (await CustomSidebarConfig({}, t.ctx)).html
}

const CLOSE = `${A.close}`

describe('CustomSidebarConfig 화면: 목록 쪽', () => {
    it('항목이 없으면 안내 글과 추가·닫기 단추를 그린다', async () => {
        const html = await render()
        expect(html).toContain('No custom sidebar items configured')
        expect(html).toContain('Add Item')
        expect(html).toContain('Close')
        expect(html).not.toContain('Delete')
    })

    it('배경은 닫기 동작을 달고, 안쪽 상자는 전달을 막는다', async () => {
        const html = await render()
        expect(html).toContain(`data-act="${CLOSE}"`)
        expect(html).toContain('data-stop')
    })

    it('항목마다 글과 Delete 단추를 그리고, 지우기 동작에 id 를 싣는다', async () => {
        const html = await render([{ id: 'abc', type: 'persona', subType: 'none', label: 'Persona' }])
        expect(html).not.toContain('No custom sidebar items configured')
        expect(html).toContain('>Persona<')
        expect(html).toContain('Delete')
        expect(html).toContain(`data-act="${A.deleteItem}"`)
        expect(html).toContain('data-args="{&quot;id&quot;:&quot;abc&quot;}"')
    })
})

describe('CustomSidebarConfig 화면: 추가 쪽', () => {
    it('네 가지 항목 단추와 설정·목록 단추를 그린다', async () => {
        const t = setup()
        t.state.configPage.set('add')
        const html = (await CustomSidebarConfig({}, t.ctx)).html
        expect(html).toContain(`>${EN.model}<`)
        expect(html).toContain(`>${EN.presets}<`)
        expect(html).toContain(`>${EN.loadouts}<`)
        expect(html).toContain(`>${EN.persona}<`)
        expect(html).toContain(`>${EN.settings}<`)
        expect(html).toContain('Back to List')
        expect(html).not.toContain('Add Item')
    })
})

describe('CustomSidebarConfig 화면: 설정 항목 쪽', () => {
    it('검색 글이 빈 때는 설정 항목 전부를 그린다', async () => {
        const t = setup()
        t.state.configPage.set('addSettingsSubmenu')
        const html = (await CustomSidebarConfig({}, t.ctx)).html
        expect(html).toContain('placeholder="Search..."')
        expect(html).toContain('Back')
        for (const item of createSettingCatalog(EN).getFullSettingsData('')) {
            expect(html).toContain(`data-args="{&quot;subType&quot;:&quot;${item.id}&quot;}"`)
        }
        expect(html).toContain(`>${EN.theme}<`)
    })

    it('검색 글이 있으면 글이 맞는 설정 항목만 그린다', async () => {
        const t = setup()
        t.state.configPage.set('addSettingsSubmenu')
        t.state.search.set('theme')
        const html = (await CustomSidebarConfig({}, t.ctx)).html
        const shown = createSettingCatalog(EN).getFullSettingsData('theme')
        expect(shown.length).toBeGreaterThan(0)
        for (const item of shown) {
            expect(html).toContain(`data-args="{&quot;subType&quot;:&quot;${item.id}&quot;}"`)
        }
        const hidden = createSettingCatalog(EN).getFullSettingsData('').filter((i) => !shown.includes(i))
        expect(hidden.length).toBeGreaterThan(0)
        for (const item of hidden.slice(0, 5)) {
            expect(html).not.toContain(`data-args="{&quot;subType&quot;:&quot;${item.id}&quot;}"`)
        }
    })
})
