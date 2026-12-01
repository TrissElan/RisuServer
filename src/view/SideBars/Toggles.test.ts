import { describe, expect, it } from 'vitest'
import { TOGGLES_ACTION } from '../../app/actions/SideBars/TogglesActions'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import { Toggles } from './Toggles'

// 기대 HTML 은 원본 reference/src/lib/SideBars/Toggles.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarToggles.test.ts.
function makeDb(overrides: Record<string, unknown> = {}): Database {
    const chat = { bindedPersona: '', useLocallySetGlobalVariables: false, GLGlobalVariables: {}, scriptstate: {} }
    const char = { chats: [chat], chatPage: 0, customModuleToggle: '', supaMemory: false }
    return {
        usePlainFetch: false,
        language: 'en',
        characters: [char],
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: [],
        aiModel: '',
        botPresets: [],
        botPresetsId: 0,
        lastLoadedLoadoutName: '',
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        jailbreak: '',
        jailbreakToggle: false,
        hypaV3: false,
        hypaV3Presets: [],
        hypaV3PresetId: 0,
        promptTemplate: undefined,
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
        ...overrides,
    } as unknown as Database
}

async function render(db: Database, props: Parameters<typeof Toggles>[0] = {}, mobile = false): Promise<string> {
    const t = createTestView({ db })
    t.session.stores.selectedCharID.set(0)
    t.session.stores.MobileGUI.set(mobile)
    return (await Toggles(props, t.ctx)).html
}

describe('Toggles', () => {
    it('토글이 4개 이하면 바깥 상자 없이 CustomSidebar 와 토글을 그린다(원본 198-224행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'a=Alpha\nb=Beta' }))
        expect(got).toContain('<div class="rounded-sm flex flex-col w-full gap-2"></div>')
        expect(got).not.toContain('h-48 border-darkborderc')
        expect(got).toContain('<span>Alpha </span>')
        expect(got).toContain('<span>Beta </span>')
        expect(got).toContain(`&quot;onChange&quot;:{&quot;name&quot;:&quot;${TOGGLES_ACTION.toggleCheck}&quot;,&quot;args&quot;:{&quot;key&quot;:&quot;a&quot;}}`)
    })

    it('토글이 5개를 넘고 noContainer 가 아니면 스크롤 상자 안에 그린다(원본 181-197행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'a=A\nb=B\nc=C\nd=D\ne=E' }))
        expect(got).toContain('<div class="h-48 border-darkborderc p-2 border rounded-sm flex flex-col items-start mt-2 overflow-y-auto">')
        expect(got).toContain('<span>E </span>')
    })

    it('noContainer 이면 토글이 많아도 바깥 상자를 쓰지 않는다(원본 181행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'a=A\nb=B\nc=C\nd=D\ne=E' }), { noContainer: true })
        expect(got).not.toContain('h-48 border-darkborderc')
        expect(got).toContain('<span>E </span>')
    })

    it('MobileGUI 이면 토글 줄을 오른쪽으로 붙인다(원본 126, 137, 144, 170행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'a=Alpha' }), {}, true)
        expect(got).toContain('<div class="w-full flex mt-2 items-center justify-end">')
    })

    it('체크 토글은 전역 변수가 1 이면 체크하고, 누르면 toggleCheck 동작을 key 와 함께 보낸다(원본 169-176행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'a=Alpha', globalChatVariables: { toggle_a: '1' } }))
        expect(got).toContain('checked=""')
        expect(got).toContain(`&quot;onChange&quot;:{&quot;name&quot;:&quot;${TOGGLES_ACTION.toggleCheck}&quot;,&quot;args&quot;:{&quot;key&quot;:&quot;a&quot;}}`)
    })

    it('select 토글은 지금 값의 번호를 고른 option 으로 그리고 setToggle 동작을 단다(원본 125-135행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'b=Beta=select=One,Two', globalChatVariables: { toggle_b: '1' } }))
        expect(got).toContain('<option value="0" class="bg-darkbg appearance-none">One</option>')
        expect(got).toContain('<option value="1" class="bg-darkbg appearance-none" selected="">Two</option>')
        expect(got).toContain(`data-act-change="${TOGGLES_ACTION.setToggle}" data-args-change="{&quot;key&quot;:&quot;b&quot;}"`)
    })

    it('text 토글은 지금 값을 input 에 넣는다(원본 136-142행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'c=Gamma=text', globalChatVariables: { toggle_c: 'hello' } }))
        expect(got).toContain('value="hello"')
        expect(got).toContain(`data-act-change="${TOGGLES_ACTION.setToggle}" data-args-change="{&quot;key&quot;:&quot;c&quot;}"`)
    })

    it('textarea 토글은 지금 값을 textarea 안에 넣고 height 20 을 쓴다(원본 143-154행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'd=Delta=textarea', globalChatVariables: { toggle_d: 'multi' } }))
        expect(got).toContain('>multi</textarea>')
        expect(got).toContain('h-20')
        expect(got).toContain(`&quot;onchange&quot;:{&quot;name&quot;:&quot;${TOGGLES_ACTION.setToggle}&quot;,&quot;args&quot;:{&quot;key&quot;:&quot;d&quot;}}`)
    })

    it('caption 은 글만 그린다(원본 155-158행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'e=Caption=caption' }))
        expect(got).toContain('<div class="w-full mt-1 text-xs text-textcolor2">Caption</div>')
    })

    it('divider 는 값이 같은 것이 이어지면 하나만 그린다(원본 159-168행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'a=A\nf=Div=divider\ng=Div=divider' }))
        expect(got.match(/<hr class="border-t border-darkborderc m-0 grow" \/>/g)?.length).toBe(1)
    })

    it('group 은 Accordion 으로 감싼다(원본 119-124행)', async () => {
        const got = await render(makeDb({ customPromptTemplateToggle: 'g=Group=group\nh=Child\ni==groupEnd' }))
        expect(got).toContain('<div class="w-full">')
        expect(got).toContain('<span class="mr-2">Group</span>')
    })

    it('전역 변수가 채팅에 있으면 핀 단추를 그린다(원본 103-111행)', async () => {
        const db = makeDb({ customPromptTemplateToggle: 'a=Alpha' })
        ;(db.characters[0].chats[0] as { GLGlobalVariables: Record<string, string> }).GLGlobalVariables = { toggle_a: '1' }
        const got = await render(db)
        expect(got).toContain('📌')
        expect(got).toContain(`data-act="${TOGGLES_ACTION.removeLocalToggle}" data-args="{&quot;key&quot;:&quot;a&quot;}"`)
    })

    it('jailbreak 글이 있으면 jailbreakToggle 체크를 그린다(원본 185-189, 201-205행)', async () => {
        const got = await render(makeDb({ jailbreak: 'some jailbreak' }))
        expect(got).toContain('Toggle Jailbreak')
        expect(got).toContain(`&quot;bind&quot;:{&quot;name&quot;:&quot;${TOGGLES_ACTION.setJailbreakToggle}&quot;}`)
    })

    it('promptTemplate 에 jailbreak 항목이 있으면 jailbreakToggle 체크를 그린다(원본 28-54행)', async () => {
        const got = await render(makeDb({ promptTemplate: [{ type: 'jailbreak', type2: 'normal', text: '', role: 'system' }] }))
        expect(got).toContain('Toggle Jailbreak')
    })

    it('chara 와 hypaV3 가 있으면 HypaMemory 체크를 그린다(원본 192-196, 207-211행)', async () => {
        const db = makeDb({ hypaV3: true })
        ;(db.characters[0] as { supaMemory: boolean }).supaMemory = true
        const got = await render(db, { chara: db.characters[0] })
        expect(got).toContain('Toggle HypaMemory')
        expect(got).toContain(`&quot;bind&quot;:{&quot;name&quot;:&quot;${TOGGLES_ACTION.setSupaMemory}&quot;,&quot;args&quot;:{&quot;index&quot;:0}}`)
    })

    it('chara 가 있으면 Local Toggles 체크를 그린다(원본 213-223행)', async () => {
        const db = makeDb()
        ;(db.characters[0].chats[0] as { useLocallySetGlobalVariables: boolean }).useLocallySetGlobalVariables = true
        const got = await render(db, { chara: db.characters[0] })
        expect(got).toContain('Local Toggles')
        expect(got).toContain(`&quot;onChange&quot;:{&quot;name&quot;:&quot;${TOGGLES_ACTION.toggleLocalVariables}&quot;}`)
    })

    it('제외하는 기억 방식(SupaMemory) 라벨은 그리지 않고 항상 HypaMemory 토글을 그린다', async () => {
        const db = makeDb({ supaModelType: 'openai', hypaV3: false })
        const got = await render(db, { chara: db.characters[0] })
        expect(got).not.toContain('Toggle SupaMemory')
        expect(got).toContain('Toggle HypaMemory')
        expect(got).toContain(TOGGLES_ACTION.setSupaMemory)
    })
})
