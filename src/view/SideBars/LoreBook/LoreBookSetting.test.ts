import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import { registerCheckInputActions } from '../../../app/actions/UI/GUI/CheckInputActions'
import { registerNumberInputActions } from '../../../app/actions/UI/GUI/NumberInputActions'
import {
    LOREBOOK_SETTING, LOREBOOK_SETTING_ACTION as A, loreBookSettingLocalState, registerLoreBookSettingActions,
} from '../../../app/actions/SideBars/LoreBook/LoreBookSettingActions'
import type { loreBook, loreSettings } from '../../../domain/lorebook'
import { createTestView } from '../../core/view.testkit'
import { LoreBookSetting } from './LoreBookSetting'

// 기대값은 원본 reference/src/lib/SideBars/LoreBook/LoreBookSetting.svelte 의 마크업과 핸들러를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSideBarLoreBookSetting.test.ts 가 원본을 mount 해 견준다.

const book = (over: Partial<loreBook> = {}): loreBook => ({
    key: '', secondkey: '', insertorder: 100, comment: '', content: '', mode: 'normal', alwaysActive: false, selective: false, ...over,
})

interface SetupOptions {
    books?: loreBook[]
    localLore?: loreBook[]
    type?: 'character' | 'group'
    loreSettings?: loreSettings
    lorePlus?: boolean
    useExperimental?: boolean
    bulkEnabling?: boolean
    loreBookToken?: number
    loreBookDepth?: number
}

function setup(opts: SetupOptions = {}) {
    const t = createTestView({
        db: {
            characters: [{
                type: opts.type ?? 'character', name: 'A', chats: [{ localLore: opts.localLore ?? [] }], chatPage: 0,
                globalLore: opts.books ?? [], loreSettings: opts.loreSettings, lorePlus: opts.lorePlus,
            }],
            loreBookToken: opts.loreBookToken ?? 800,
            loreBookDepth: opts.loreBookDepth ?? 5,
            useExperimental: opts.useExperimental ?? false,
            bulkEnabling: opts.bulkEnabling ?? false,
        } as never,
    })
    t.session.stores.selectedCharID.set(0)
    return t
}

function setupActions(opts: SetupOptions = {}) {
    const t = setup(opts)
    const registry = createActionRegistry({ logger: t.logger })
    let n = 0
    const files = {
        downloaded: [] as { name: string, data: Uint8Array }[],
        picked: [] as { name: string, data: Uint8Array }[],
        downloadFile: async (file: { name: string, data: Uint8Array }) => { files.downloaded.push(file) },
        pickFiles: async () => files.picked,
    }
    registerCheckInputActions(registry, { logger: t.logger })
    registerNumberInputActions(registry, { logger: t.logger })
    registerLoreBookSettingActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => t.ctx.language,
        ids: { uuid: () => `id-${++n}` },
        getFiles: () => files,
    })
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    return { ...t, registry, run, files, changed }
}

const submenuOf = (t: ReturnType<typeof setup>) => loreBookSettingLocalState(t.session.local).submenu.get()

describe('LoreBookSetting 화면', () => {
    it('탭 셋과 캐릭터 안내 글을 그린다', async () => {
        const t = setup()
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#showCharacter"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#showChat"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#showSettings"')
        expect(got).toContain('Character')
        expect(got).toContain('Chat')
        expect(got).toContain('Settings')
        expect(got).toContain('Character Lorebook applys to all chats in the character.')
        // 원본의 둘째 탭 class 오타(p2)를 그대로 둔다
        expect(got).toContain('class="p2 flex-1 border-r border-l border-selected"')
    })

    it('그룹이면 탭과 안내 글이 group 이다', async () => {
        const t = setup({ type: 'group' })
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('Group')
        expect(got).toContain('Group Lorebook applys to all chats in the group.')
    })

    it('submenu 1 이면 채팅 안내 글과 로컬 목록을 그린다', async () => {
        const t = setup({ localLore: [book({ comment: 'Local' })] })
        loreBookSettingLocalState(t.session.local).submenu.set(1)
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('Chat Lorebook only applies to the current chat.')
        expect(got).toContain('Local')
    })

    it('목록 도구 단추 넷과 동작 인자를 그린다', async () => {
        const t = setup()
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#addLorebook"')
        expect(got).toContain('&quot;type&quot;:0')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#exportLoreBook"')
        expect(got).toContain('&quot;mode&quot;:&quot;global&quot;')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#addLorebookFolder"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#importLoreBook"')
        // 원본의 class 안 빈칸 둘을 그대로 둔다
        expect(got).toContain('class="hover:text-textcolor ml-1  cursor-pointer"')
        expect(got).toContain('class="hover:text-textcolor ml-2  cursor-pointer"')
    })

    it('loreSettings 가 없으면 Use Global Settings 체크 하나만 그린다', async () => {
        const t = setup()
        loreBookSettingLocalState(t.session.local).submenu.set(2)
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#enableLoreSettings&quot;')
        expect(got).not.toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setRecursiveScanning&quot;')
        expect(got).not.toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setScanDepth&quot;')
        // 설정 탭에서는 목록 도구가 없다
        expect(got).not.toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#addLorebook"')
    })

    it('loreSettings 가 있으면 체크·숫자 칸과 Use Global Settings(끄기)를 그린다', async () => {
        const t = setup({ loreSettings: { tokenBudget: 800, scanDepth: 5, recursiveScanning: true, fullWordMatching: false } })
        loreBookSettingLocalState(t.session.local).submenu.set(2)
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#useGlobalSettings&quot;')
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setRecursiveScanning&quot;')
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setFullWordMatching&quot;')
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setScanDepth&quot;')
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setTokenBudget&quot;')
        expect(got).toContain('Lorebook Search Depth')
        expect(got).toContain('Lorebook Max Tokens')
        expect(got).toContain('value="5"')
        expect(got).toContain('value="800"')
    })

    it('useExperimental 이면 lorePlus 체크와 도움말 둘을 그린다', async () => {
        const t = setup({ useExperimental: true, lorePlus: true })
        loreBookSettingLocalState(t.session.local).submenu.set(2)
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/LoreBook/LoreBookSetting.svelte#setLorePlus&quot;')
        expect(got).toContain('LoreBook+')
        // Help 두 개(실험 기능 아이콘 포함)
        expect(got).toContain('lucide-flask-conical')
    })

    it('bulkEnabling 이면 CHAR·CHAT 단추를 그린다', async () => {
        const t = setup({ bulkEnabling: true, books: [book({ alwaysActive: true })] })
        const got = (await LoreBookSetting({}, t.ctx)).html
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#toggleCharacterLoreAlwaysActive"')
        expect(got).toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#toggleChatLoreAlwaysActive"')
        expect(got).toContain('>CHAR<')
        expect(got).toContain('>CHAT<')
    })

    it('globalMode 면 탭·안내 글이 없고 목록은 globalMode 로 그린다', async () => {
        const t = setup()
        const got = (await LoreBookSetting({ globalMode: true }, t.ctx)).html
        expect(got).not.toContain('data-act="lib/SideBars/LoreBook/LoreBookSetting.svelte#showCharacter"')
        expect(got).not.toContain('Character Lorebook applys')
        expect(got).toContain('data-show-folder=""')
        // globalMode 의 목록 도구는 sglobal·-1 을 쓴다
        expect(got).toContain('&quot;type&quot;:-1')
        expect(got).toContain('&quot;mode&quot;:&quot;sglobal&quot;')
    })
})

describe('LoreBookSetting 동작', () => {
    it('탭 동작은 지역 상태 submenu 를 바꾸고 DB 를 고치지 않는다', async () => {
        const t = setupActions()
        const r1 = await t.run(A.showChat)
        expect(r1.status).toBe('started')
        expect(r1.status === 'started' && r1.touchesDatabase).toBe(false)
        expect(submenuOf(t)).toBe(1)
        await t.run(A.showSettings)
        expect(submenuOf(t)).toBe(2)
        await t.run(A.showCharacter)
        expect(submenuOf(t)).toBe(0)
    })

    it('useGlobalSettings 는 loreSettings 를 지운다', async () => {
        const t = setupActions({ loreSettings: { tokenBudget: 800, scanDepth: 5, recursiveScanning: true } })
        await t.run(A.useGlobalSettings, null, true)
        expect(t.db.characters[0].loreSettings).toBeUndefined()
        expect(t.changed).toContain('DBState.characters')
    })

    it('enableLoreSettings 는 전역 값으로 새로 만든다', async () => {
        const t = setupActions({ loreBookToken: 900, loreBookDepth: 7 })
        await t.run(A.enableLoreSettings, null, true)
        expect(t.db.characters[0].loreSettings).toEqual({ tokenBudget: 900, scanDepth: 7, recursiveScanning: false, fullWordMatching: false })
    })

    it('setRecursiveScanning·setFullWordMatching 은 체크 값을 쓴다', async () => {
        const t = setupActions({ loreSettings: { tokenBudget: 800, scanDepth: 5, recursiveScanning: false, fullWordMatching: false } })
        await t.run(A.setRecursiveScanning, null, true)
        await t.run(A.setFullWordMatching, null, true)
        expect(t.db.characters[0].loreSettings?.recursiveScanning).toBe(true)
        expect(t.db.characters[0].loreSettings?.fullWordMatching).toBe(true)
    })

    it('setScanDepth·setTokenBudget 은 숫자와 null 을 쓴다', async () => {
        const t = setupActions({ loreSettings: { tokenBudget: 800, scanDepth: 5, recursiveScanning: false } })
        await t.run(A.setScanDepth, null, 12)
        await t.run(A.setTokenBudget, null, 2048)
        expect(t.db.characters[0].loreSettings?.scanDepth).toBe(12)
        expect(t.db.characters[0].loreSettings?.tokenBudget).toBe(2048)
        await t.run(A.setScanDepth, null, null)
        expect(t.db.characters[0].loreSettings?.scanDepth).toBeNull()
    })

    it('setLorePlus 는 lorePlus 를 쓴다', async () => {
        const t = setupActions({ lorePlus: false })
        await t.run(A.setLorePlus, null, true)
        expect(t.db.characters[0].lorePlus).toBe(true)
    })

    it('addLorebook 은 원본과 같은 기본값의 항목을 넣는다', async () => {
        const t = setupActions({ books: [book()] })
        await t.run(A.addLorebook, { type: 0 })
        expect(t.db.characters[0].globalLore).toHaveLength(2)
        expect(t.db.characters[0].globalLore[1]).toEqual({
            key: '', comment: 'New Lore 2', content: '', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false,
        })
    })

    it('addLorebookFolder 는 원본과 같은 기본값의 폴더를 넣는다', async () => {
        const t = setupActions()
        await t.run(A.addLorebookFolder, { type: 0 })
        expect(t.db.characters[0].globalLore).toHaveLength(1)
        expect(t.db.characters[0].globalLore[0]).toEqual({
            key: '\uF000folder:id-1', comment: 'New Folder', content: '', mode: 'folder', insertorder: 100, alwaysActive: false, secondkey: '', selective: false,
        })
    })

    it('exportLoreBook 은 목록을 JSON 으로 내려받고 성공을 알린다', async () => {
        const t = setupActions({ books: [book({ comment: 'A' })] })
        await t.run(A.exportLoreBook, { mode: 'global' })
        expect(t.files.downloaded).toHaveLength(1)
        expect(t.files.downloaded[0].name).toBe('lorebook_export.json')
        const parsed = JSON.parse(new TextDecoder().decode(t.files.downloaded[0].data))
        expect(parsed).toEqual({ type: 'risu', ver: 1, data: t.db.characters[0].globalLore })
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'normal', msg: t.ctx.language.successExport })
    })

    it('importLoreBook 은 고른 파일의 항목을 목록 뒤에 덧붙인다', async () => {
        const t = setupActions({ books: [book({ comment: 'A' })] })
        const imported = { type: 'risu', ver: 1, data: [book({ comment: 'B' })] }
        t.files.picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify(imported)) })
        await t.run(A.importLoreBook, { mode: 'global' })
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['A', 'B'])
        expect(t.changed).toContain('DBState.characters')
    })

    it('importLoreBook 은 파일을 고르지 않으면 아무것도 하지 않는다', async () => {
        const t = setupActions({ books: [book({ comment: 'A' })] })
        await t.run(A.importLoreBook, { mode: 'global' })
        expect(t.db.characters[0].globalLore.map((b) => b.comment)).toEqual(['A'])
    })

    it('toggleCharacterLoreAlwaysActive 는 전부 뒤집는다', async () => {
        const t = setupActions({ books: [book({ alwaysActive: false }), book({ alwaysActive: false })] })
        await t.run(A.toggleCharacterLoreAlwaysActive)
        expect(t.db.characters[0].globalLore.map((b) => b.alwaysActive)).toEqual([true, true])
        await t.run(A.toggleCharacterLoreAlwaysActive)
        expect(t.db.characters[0].globalLore.map((b) => b.alwaysActive)).toEqual([false, false])
    })

    it('toggleChatLoreAlwaysActive 는 지금 채팅의 로컬 로어북을 뒤집는다', async () => {
        const t = setupActions({ localLore: [book({ alwaysActive: false }), book({ alwaysActive: false })] })
        await t.run(A.toggleChatLoreAlwaysActive)
        expect(t.db.characters[0].chats[0].localLore.map((b) => b.alwaysActive)).toEqual([true, true])
    })

    it('틀린 인자는 거절한다', async () => {
        const t = setupActions()
        expect((await t.run(A.addLorebook, { type: 'x' })).status).toBe('rejected')
        expect((await t.run(A.exportLoreBook, { mode: 'nope' })).status).toBe('rejected')
        expect((await t.run(A.setScanDepth, null, 'x')).status).toBe('rejected')
    })
})
