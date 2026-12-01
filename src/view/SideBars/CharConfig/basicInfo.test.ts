import { describe, expect, it } from 'vitest'
import { CHAR_CONFIG_ACTION, registerBasicInfoActions } from '../../../app/actions/SideBars/CharConfig/basicInfoActions'
import type { GroupMembersDeps } from '../../../app/characters/groupMembers'
import { createActionRegistry } from '../../../app/session/actions'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../../app/session/session.testkit'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { basicInfo, privateBlock } from './basicInfo'

// 기대 HTML 은 원본 reference/src/lib/SideBars/CharConfig.svelte 280-364행을 읽어 구했다.
function makeCharacter(overrides: Record<string, unknown> = {}): character {
    return {
        type: 'character',
        name: 'Alice',
        firstMessage: 'Hello',
        desc: 'A test character',
        chats: [{ message: [], note: 'note text', name: 'Chat 1', localLore: [] }],
        chatPage: 0,
        chaId: 'char-1',
        ...overrides,
    } as unknown as character
}

function makeGroup(overrides: Record<string, unknown> = {}): groupChat {
    return {
        type: 'group',
        name: 'Group',
        firstMessage: '',
        chats: [{ message: [], note: 'group note', name: 'Chat 1', localLore: [] }],
        chatFolders: [],
        chatPage: 0,
        viewScreen: 'single',
        characters: ['char-1'],
        characterTalks: [4 / 6],
        characterActive: [true],
        globalLore: [],
        autoMode: false,
        useCharacterLore: false,
        emotionImages: [],
        customscript: [],
        chaId: 'group-1',
        realmId: '',
        ...overrides,
    } as unknown as groupChat
}

// Toggles 가 읽는 DB 칸까지 채운다(원본 Toggles.svelte 의 DBState.db 읽기).
function makeDb(characters: (character | groupChat)[]): Database {
    return createFakeDb({
        characters,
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
    })
}

async function render(db: Database, mobile = false): Promise<string> {
    const t = createTestView({
        db,
        services: {
            // 원본 getCharImage('', 'css') 는 빈 글을 돌려준다(reference/src/ts/characters.ts:65-70).
            getCharImage: async (loc) => (loc === '' ? '' : `background: url("${loc}");background-size: cover;`),
        },
    })
    t.session.stores.selectedCharID.set(0)
    t.session.stores.MobileGUI.set(mobile)
    return (await basicInfo(t.ctx)).html
}

function setup(characters: (character | groupChat)[] = [makeCharacter()]) {
    const db = makeDb(characters)
    const t = createTestSession({ db })
    t.session.stores.selectedCharID.set(0)
    const calls: { addGroupChar: GroupMembersDeps[]; rmCharFromGroup: number[] } = { addGroupChar: [], rmCharFromGroup: [] }
    const registry = createActionRegistry({ logger: t.logger })
    registerBasicInfoActions(registry, {
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        ids: { uuid: () => 'new-id' },
        addGroupChar: async (deps) => { calls.addGroupChar.push(deps) },
        rmCharFromGroup: (_deps, index) => { calls.rmCharFromGroup.push(index) },
    })
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { t, db, registry, run, calls }
}

describe('CharConfig SubMenu 0 화면', () => {
    it('캐릭터 분기: 이름·설명·첫메시지와 토큰 수를 그린다(원본 281-289행)', async () => {
        const got = await render(makeDb([makeCharacter()]))
        expect(got).toContain('placeholder="Character Name"')
        expect(got).toContain('Description')
        expect(got).toContain('First Message')
        expect(got).toContain('A test character')
        expect(got).toContain('Hello')
        expect(got).toContain('Author&#39;s Note')
        expect(got).toContain('note text')
        expect(got).toContain('16 Tokens')
        expect(got).toContain('5 Tokens')
        expect(got).toContain('9 Tokens')
        expect(got).toContain(`data-act-input="${CHAR_CONFIG_ACTION.setName}"`)
        expect(got).toContain(CHAR_CONFIG_ACTION.setDesc)
        expect(got).toContain(CHAR_CONFIG_ACTION.setFirstMessage)
        expect(got).toContain(CHAR_CONFIG_ACTION.setNote)
    })

    it('그룹 분기: 그룹 이름·캐릭터 목록·talkness·활성 체크·그룹에 추가를 그린다(원본 290-340행)', async () => {
        const got = await render(makeDb([makeGroup()]))
        expect(got).toContain('placeholder="Group Name"')
        expect(got).toContain('char-grid svelte-e3uo6t')
        expect(got).toContain('Talkativeness')
        expect(got).toContain('Active')
        expect(got).toContain(`data-act="${CHAR_CONFIG_ACTION.removeGroupChar}" data-args="{&quot;index&quot;:0}"`)
        expect(got).toContain(`data-act="${CHAR_CONFIG_ACTION.setTalkness}" data-args="{&quot;index&quot;:0,&quot;barIndex&quot;:1}"`)
        expect(got).toContain(`data-act="${CHAR_CONFIG_ACTION.addGroupChar}"`)
        expect(got).toContain(CHAR_CONFIG_ACTION.setCharacterActive)
        expect(got).toContain(CHAR_CONFIG_ACTION.setOrderByOrder)
    })

    it('그룹에 캐릭터가 없으면 No Character 를 그린다(원본 294-295행)', async () => {
        const got = await render(makeDb([makeGroup({ characters: [], characterTalks: [], characterActive: [] })]))
        expect(got).toContain('<span class="text-textcolor2">No Character</span>')
    })

    it('private 캐릭터는 캐릭터/그룹 분기를 그리지 않고 작가노트만 그린다(원본 281, 290, 360-364행)', async () => {
        const got = await render(makeDb([makeCharacter({ license: 'private' })]))
        expect(got).not.toContain('placeholder="Character Name"')
        expect(got).toContain('Author&#39;s Note')
        expect(privateBlock().html).toBe('<span>You are not allowed</span>')
    })

    it('MobileGUI 이면 Toggles 와 orderByOrder 를 그리지 않는다(원본 351-359행)', async () => {
        const got = await render(makeDb([makeGroup()]), true)
        expect(got).not.toContain(CHAR_CONFIG_ACTION.setOrderByOrder)
    })
})

describe('CharConfig SubMenu 0 동작', () => {
    it('setName: 캐릭터 이름을 고친다(원본 282, 291행)', async () => {
        const { db, run } = setup()
        await run(CHAR_CONFIG_ACTION.setName, null, 'Bob')
        expect(db.characters[0].name).toBe('Bob')
    })

    it('setDesc: 캐릭터 설명을 고친다(원본 284행)', async () => {
        const { db, run } = setup()
        await run(CHAR_CONFIG_ACTION.setDesc, null, 'new desc')
        expect((db.characters[0] as character).desc).toBe('new desc')
    })

    it('setFirstMessage: 첫 메시지를 고친다(원본 287행)', async () => {
        const { db, run } = setup()
        await run(CHAR_CONFIG_ACTION.setFirstMessage, null, 'new first')
        expect(db.characters[0].firstMessage).toBe('new first')
    })

    it('setNote: 지금 채팅의 작가노트를 고친다(원본 342-348행)', async () => {
        const { db, run } = setup()
        await run(CHAR_CONFIG_ACTION.setNote, null, 'new note')
        expect(db.characters[0].chats[0].note).toBe('new note')
    })

    it('setTalkness: 그룹 캐릭터의 talkness 를 1/6*barIndex 로 고친다(원본 314-325행)', async () => {
        const { db, run } = setup([makeGroup()])
        await run(CHAR_CONFIG_ACTION.setTalkness, { index: 0, barIndex: 3 }, null)
        expect((db.characters[0] as groupChat).characterTalks[0]).toBe(0.5)
    })

    it('setCharacterActive: 그룹 캐릭터의 활성 여부를 고친다(원본 329행)', async () => {
        const { db, run } = setup([makeGroup()])
        await run(CHAR_CONFIG_ACTION.setCharacterActive, { index: 0 }, false)
        expect((db.characters[0] as groupChat).characterActive[0]).toBe(false)
    })

    it('removeGroupChar: 그룹에서 캐릭터를 빼는 함수를 부른다(원본 302-310행)', async () => {
        const { run, calls } = setup([makeGroup()])
        await run(CHAR_CONFIG_ACTION.removeGroupChar, { index: 0 }, null)
        expect(calls.rmCharFromGroup).toEqual([0])
    })

    it('addGroupChar: 그룹에 캐릭터를 더하는 함수를 부른다(원본 335행)', async () => {
        const { run, calls } = setup([makeGroup()])
        await run(CHAR_CONFIG_ACTION.addGroupChar)
        expect(calls.addGroupChar.length).toBe(1)
    })

    it('setOrderByOrder: 그룹의 orderByOrder 를 고친다(원본 356행)', async () => {
        const { db, run } = setup([makeGroup()])
        await run(CHAR_CONFIG_ACTION.setOrderByOrder, null, true)
        expect((db.characters[0] as groupChat).orderByOrder).toBe(true)
    })

    it('open: 그룹이고 서브메뉴가 4/5 면 0 으로 되돌린다(원본 178-183행)', async () => {
        const { t, run } = setup([makeGroup()])
        t.session.stores.CharConfigSubMenu.set(4)
        await run(CHAR_CONFIG_ACTION.open)
        expect(t.session.stores.CharConfigSubMenu.get()).toBe(0)
    })

    it('open: 캐릭터면 서브메뉴를 되돌리지 않는다(원본 178-183행)', async () => {
        const { t, run } = setup()
        t.session.stores.CharConfigSubMenu.set(4)
        await run(CHAR_CONFIG_ACTION.open)
        expect(t.session.stores.CharConfigSubMenu.get()).toBe(4)
    })

    it('open: private 이면 서브메뉴를 0 으로 되돌린다(원본 360-364행)', async () => {
        const { t, run } = setup([makeCharacter({ license: 'private' })])
        t.session.stores.CharConfigSubMenu.set(2)
        await run(CHAR_CONFIG_ACTION.open)
        expect(t.session.stores.CharConfigSubMenu.get()).toBe(0)
    })

    it('open: licensed 를 DB 에서 맞춘다(원본 79, 112-114행)', async () => {
        const { t, run } = setup([makeCharacter({ license: 'private' })])
        await run(CHAR_CONFIG_ACTION.open)
        expect(t.session.local.store<string>('lib/SideBars/CharConfig.svelte', 'licensed', () => '').get()).toBe('private')
    })

    it('open 은 touchesDatabase: true 로 선언된다(onOpen 훅이 TTS 기본값을 만들 수 있다)', async () => {
        const db = makeDb([makeGroup()])
        const t = createTestSession({ db })
        t.session.stores.selectedCharID.set(0)
        const registry = createCheckedActionRegistry(t)
        registerBasicInfoActions(registry, {
            getDatabase: () => t.db,
            getLanguage: () => languageFor('en'),
            ids: { uuid: () => 'new-id' },
            addGroupChar: async () => {},
            rmCharFromGroup: () => {},
        })
        const result = registry.start(t.session, CHAR_CONFIG_ACTION.open, null, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            expect(result.touchesDatabase).toBe(true)
            await result.done
        }
    })
})
