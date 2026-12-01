import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { NOT_MOVED_PREFIX } from '../core'
import { createTestView } from '../core/view.testkit'
import { MobileBody } from './MobileBody'
import { MobileCharacters } from './MobileCharacters'
import { MobileFooter } from './MobileFooter'
import { MobileHeader } from './MobileHeader'
import type { hubType } from '../../app/realm/hubTypes'
import { LiteCardIcon } from '../LiteUI/LiteCardIcon'
import { DEV_TOOL } from '../../app/actions/SideBars/DevToolActions'
import { CHAR_CONFIG } from '../../app/actions/SideBars/CharConfig/charConfigState'
import { createFakeDb } from '../../app/session/session.testkit'

// 기대 HTML 은 원본 reference/src/lib/Mobile, reference/src/lib/LiteUI 의 .svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewMobile*.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const NOW = 1_700_000_000_000
const chars = [
    { name: 'Alice', image: 'a.png', chats: [{}, {}], lastInteraction: NOW - 5 * 60000 },
    { name: 'Bob', image: '', chats: [{}], lastInteraction: 0 },
    { name: 'Zed', image: 'z.png', chats: [], lastInteraction: NOW - 3 * 86400000, trashTime: 5 },
]

function view(characters: unknown[] = chars) {
    return createTestView({ db: { characters } as Partial<Database>, client: { screenWidth: 400, screenHeight: 800, language: 'en', timeZone: 'UTC' } })
}

describe('MobileHeader', () => {
    it('기본(캐릭터 없음, 스택 0): Risuai 글만', async () => {
        const t = view()
        expect(body((await MobileHeader({}, t.ctx)).html)).toBe('<div class="w-full px-4 h-16 border-b border-b-darkborderc bg-darkbg flex justify-start items-center gap-2"><span class="font-bold text-lg">Risuai</span></div>')
    })

    it('캐릭터를 골랐고 사이드바가 열림: 돌아가는 단추와 메뉴 글', async () => {
        const t = view()
        t.session.stores.selectedCharID.set(0)
        t.session.stores.MobileSideBar.set(2)
        const got = body((await MobileHeader({}, t.ctx)).html)
        expect(got).toContain('data-act="lib/Mobile/MobileHeader.svelte#closeSideBar"')
        expect(got).toContain('<span class="font-bold text-lg w-2/3 truncate">Menu</span>')
        expect(got).not.toContain('openSideBar')
    })

    it('캐릭터를 골랐음: 이름과 메뉴 단추(HTML 은 이스케이프)', async () => {
        const t = view([{ name: 'A<b>', chats: [] }])
        t.session.stores.selectedCharID.set(0)
        const got = body((await MobileHeader({}, t.ctx)).html)
        expect(got).toContain('<span class="font-bold text-lg w-2/3 truncate">A&lt;b&gt;</span>')
        expect(got).toContain('data-act="lib/Mobile/MobileHeader.svelte#closeChar"')
        expect(got).toContain('data-act="lib/Mobile/MobileHeader.svelte#openSideBar"')
    })

    it('설정 화면 + 하위 메뉴: 돌아가는 단추와 Risuai', async () => {
        const t = view()
        t.session.stores.MobileGUIStack.set(2)
        t.session.stores.SettingsMenuIndex.set(0)
        const got = body((await MobileHeader({}, t.ctx)).html)
        expect(got).toContain('closeSettingsMenu')
        expect(got).toContain('<span class="font-bold text-lg">Risuai</span>')
        t.session.stores.SettingsMenuIndex.set(-1)
        expect(body((await MobileHeader({}, t.ctx)).html)).not.toContain('closeSettingsMenu')
    })

    it('캐릭터 목록 화면: 검색 칸(placeholder, 값, input 동작)', async () => {
        const t = view()
        t.session.stores.MobileGUIStack.set(1)
        t.session.stores.MobileSearch.set('a "b"')
        const got = body((await MobileHeader({}, t.ctx)).html)
        expect(got).toContain('placeholder="Search..."')
        expect(got).toContain('value="a &quot;b&quot;"')
        expect(got).toContain('data-act-input="lib/Mobile/MobileHeader.svelte#setSearch"')
        expect(got).toContain('data-val-input="self"')
    })
})

describe('MobileFooter', () => {
    it('캐릭터를 고르지 않음: 세 단추, 현재 스택만 text-textcolor', async () => {
        const t = view()
        t.session.stores.MobileGUIStack.set(1)
        const got = body((await MobileFooter({}, t.ctx)).html)
        expect(got).toContain('<span class="text-xs">RisuRealm</span>')
        expect(got).toContain('<span class="text-xs">Character</span>')
        expect(got.match(/ text-textcolor"/g)).toHaveLength(1)
        expect(got).toContain('class="flex justify-center items-center flex-col gap-2 w-20 text-textcolor" data-act="lib/Mobile/MobileFooter.svelte#setGUIStack" data-args="{&quot;value&quot;:1}"')
    })

    it('캐릭터를 골랐고 MobileSideBar 2: 하위 메뉴 여섯 개(0,1,3,5,4,2 순서)', async () => {
        const t = view()
        t.session.stores.selectedCharID.set(0)
        t.session.stores.MobileSideBar.set(2)
        t.session.stores.CharConfigSubMenu.set(3)
        const got = body((await MobileFooter({}, t.ctx)).html)
        const values = [...got.matchAll(/data-args="\{&quot;value&quot;:(\d)\}"/g)].map((m) => Number(m[1]))
        expect(values).toEqual([0, 1, 3, 5, 4, 2])
        expect(got.match(/ text-textcolor"/g)).toHaveLength(1)
        expect(got).toContain('<span class="text-xs truncate max-w-16">TTS</span>')
        expect(got).not.toContain('RisuRealm')
    })

    it('캐릭터를 골랐지만 MobileSideBar 가 2 가 아니면 아무것도 그리지 않는다', async () => {
        const t = view()
        t.session.stores.selectedCharID.set(0)
        t.session.stores.MobileSideBar.set(1)
        expect(body((await MobileFooter({}, t.ctx)).html)).toBe('')
    })
})

// 옮겨진 사이드바 화면(채팅 목록, 캐릭터 설정, 개발 도구)이 그릴 수 있도록 캐릭터와 DB 의 모양을 채운다.
function richView() {
    const char = {
        type: 'character',
        name: 'Alice',
        firstMessage: 'Hello',
        desc: 'A test character',
        personality: '',
        scenario: '',
        chats: [{ message: [{ role: 'user', data: 'hello' }], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', scriptstate: { hp: 10 } }],
        chatFolders: [],
        chatPage: 0,
        chaId: 'char-1',
        image: '',
        emotionImages: [],
        bias: [],
        alternateGreetings: [],
        customscript: [],
        triggerscript: [],
        globalLore: [],
        additionalData: { creator: '', character_version: '' },
        depth_prompt: { depth: 0, prompt: '' },
        exampleMessage: '',
        creatorNotes: '',
        systemPrompt: '',
        replaceGlobalNote: '',
        additionalText: '',
        defaultVariables: '',
        translatorNote: '',
        customModuleToggle: '',
        nickname: '',
        supaMemory: false,
    }
    const db = createFakeDb({
        characters: [char] as never,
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
        promptTemplate: [],
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
        showUnrecommended: false,
        hideApiKey: false,
        customBackground: '',
    })
    return createTestView({ db, client: { screenWidth: 400, screenHeight: 800, language: 'en', timeZone: 'UTC' } })
}

describe('MobileBody', () => {
    it('탭 줄: 사이드바가 열리면 그리고 isLite 이면 그리지 않는다', async () => {
        const t = richView()
        t.session.stores.selectedCharID.set(0)
        t.session.stores.MobileSideBar.set(3)
        expect((await MobileBody({}, t.ctx)).html).toContain('<!--r:' + DEV_TOOL)
        t.session.stores.MobileSideBar.set(0)
        t.shared.isLite.set(true)
        t.session.stores.MobileSideBar.set(1)
        expect((await t.ctx.regions.render('lib/Mobile/MobileBody.svelte/tabs'))!.html).toBe('')
        expect((await MobileBody({}, t.ctx)).html).toContain('Chat 1')
    })

    it('분기마다 자식은 자기 영역을 그린다', async () => {
        const moved: [number, number, number, string][] = [
            // [selectedCharID, MobileSideBar, MobileGUIStack, 화면에 나와야 하는 글(사이드 채팅 목록은 영역이 없어 채팅 이름을 본다)]
            [0, 1, 0, 'Chat 1'], [0, 2, 0, '<!--r:' + CHAR_CONFIG], [0, 3, 0, '<!--r:' + DEV_TOOL],
            [0, 0, 0, '<!--r:lib/ChatScreens/ChatScreen.svelte'],
            [-1, 0, 0, '<!--r:lib/UI/MainMenu.svelte'],
            [-1, 0, 2, '<!--r:lib/Setting/Settings.svelte'],
        ]
        for (const [char, side, stack, region] of moved) {
            const t = richView()
            Object.assign(t.ctx.services, {
                risuChatParser: async (s: string) => s,
                postTranslationParse: async (s: string) => s,
                trimMarkdown: (s: string) => s,
                addMetadataToElement: async (s: string) => s,
                translateHTML: async (s: string) => s,
                getModuleAssets: () => [],
            })
            t.session.stores.selectedCharID.set(char)
            t.session.stores.MobileSideBar.set(side)
            t.session.stores.MobileGUIStack.set(stack)
            expect((await MobileBody({}, t.ctx)).html).toContain(region)
        }
    })

    it('캐릭터 목록 분기: 바깥 칸 안에 캐릭터 목록, 탭 줄은 없다. 스택이 3 이상이면 칸만 비어 있다', async () => {
        const t = view()
        t.session.stores.MobileGUIStack.set(1)
        const got = body((await MobileBody({}, t.ctx)).html)
        expect(got.startsWith('<div class="w-full flex-1 overflow-y-auto bg-bgcolor relative"><div class="flex flex-col items-center w-full overflow-y-auto h-full">')).toBe(true)
        t.session.stores.MobileGUIStack.set(100)
        expect(body((await MobileBody({}, t.ctx)).html)).toBe('<div class="w-full flex-1 overflow-y-auto bg-bgcolor relative"></div>')
    })

    it('탭 줄: 사이드바가 열렸을 때 단추 세 개, 현재 탭만 text-textcolor. isLite 이면 그리지 않는다', async () => {
        const t = richView()
        t.session.stores.selectedCharID.set(0)
        t.session.stores.MobileSideBar.set(2)
        expect((await MobileBody({}, t.ctx)).html).toContain('<!--r:' + CHAR_CONFIG)
        const tabs = (await t.ctx.regions.render('lib/Mobile/MobileBody.svelte/tabs'))!.html
        expect(tabs).toContain('<button class="flex-1 border-r border-r-darkborderc text-textcolor" data-act="lib/Mobile/MobileBody.svelte#setSideBar" data-args="{&quot;value&quot;:2}">Character</button>')
        expect(tabs).toContain('<button class="flex-1 border-r border-r-darkborderc" data-act="lib/Mobile/MobileBody.svelte#setSideBar" data-args="{&quot;value&quot;:1}">Chat</button>')
        expect(tabs.match(/text-textcolor"/g)).toHaveLength(1)
        t.shared.isLite.set(true)
        expect((await t.ctx.regions.render('lib/Mobile/MobileBody.svelte/tabs'))!.html).toBe('')
    })
})

describe('MobileCharacters', () => {
    it('캐릭터 0개: 빈 목록과 더하기 단추만', async () => {
        const t = view([])
        const got = body((await MobileCharacters({}, t.ctx)).html)
        expect(got).toMatch(/^<div class="flex flex-col items-center w-full overflow-y-auto h-full"><\/div><button class="p-4 rounded-full absolute bottom-2 right-2 bg-borderc" data-act="lib\/Mobile\/MobileCharacters.svelte#addCharacter"><svg/)
    })

    it('여러 개: 최근 상호작용 순, 같으면 이름 순. 이름이 없으면 Unnamed, 시각 0 이면 Unknown', async () => {
        const t = view([
            { name: 'Bob', image: '', chats: [{}], lastInteraction: 0 },
            { name: '', image: '', chats: [], lastInteraction: 0 },
            { name: 'Alice', image: 'a.png', chats: [{}, {}], lastInteraction: NOW - 5 * 60000 },
        ])
        const got = body((await MobileCharacters({}, t.ctx)).html)
        const names = [...got.matchAll(/<span>([^<]*)<\/span><div class="text-sm/g)].map((m) => m[1])
        expect(names).toEqual(['Alice', 'Bob', 'Unnamed'])
        expect(got).toContain('<span>5 min. ago</span>')
        expect(got.match(/<span>Unknown<\/span>/g)).toHaveLength(2)
        // 첫 줄에는 border-t 가 없고 나머지에는 있다
        const buttons = [...got.matchAll(/<button class="([^"]*)"[^>]*data-act="lib\/Mobile\/MobileCharacters.svelte#changeChar"/g)].map((m) => m[1])
        expect(buttons).toEqual(['flex p-2 border-t-darkborderc gap-2 w-full', 'flex p-2 border-t-darkborderc gap-2 w-full border-t', 'flex p-2 border-t-darkborderc gap-2 w-full border-t'])
    })

    it('그림은 getCharImage 의 css 글이 BarIcon style 로 간다', async () => {
        const t = view([{ name: 'Alice', image: 'a.png', chats: [], lastInteraction: 0 }])
        const got = body((await MobileCharacters({}, t.ctx)).html)
        expect(got).toContain('<button class="ico" style="background: url(&quot;a.png&quot;);background-size: cover;">')
    })

    it('검색: 공백을 빼고 소문자로 비교하며 MobileSearch 를 쓴다. search prop 이 있으면 그것을 쓴다', async () => {
        const t = view()
        t.session.stores.MobileSearch.set('a l')
        expect(body((await MobileCharacters({}, t.ctx)).html)).toContain('<span>Alice</span>')
        expect(body((await MobileCharacters({}, t.ctx)).html)).not.toContain('<span>Bob</span>')
        const prop = body((await MobileCharacters({ search: 'BOB' }, t.ctx)).html)
        expect(prop).toContain('<span>Bob</span>')
        expect(prop).not.toContain('<span>Alice</span>')
    })

    it('hideTrash: trashTime 이 있는 캐릭터를 뺀다', async () => {
        const t = view()
        expect(body((await MobileCharacters({}, t.ctx)).html)).toContain('<span>Zed</span>')
        expect(body((await MobileCharacters({ hideTrash: true }, t.ctx)).html)).not.toContain('<span>Zed</span>')
    })

    it('캐릭터 단추의 동작 인자: 번호와 endGrid 참조', async () => {
        const t = view()
        const got = body((await MobileCharacters({ endGrid: { name: 'App.svelte#endGrid' } }, t.ctx)).html)
        expect(got).toContain('data-args="{&quot;index&quot;:0,&quot;endGrid&quot;:{&quot;name&quot;:&quot;App.svelte#endGrid&quot;}}"')
        const without = body((await MobileCharacters({}, t.ctx)).html)
        expect(without).toContain('data-args="{&quot;index&quot;:0,&quot;endGrid&quot;:null}"')
    })

    it('브라우저 언어가 바뀌면(ClientInfo 갱신) 다시 그려야 하는 영역으로 걸린다', async () => {
        const t = view([{ name: 'a', image: '', chats: [], lastInteraction: NOW - 2 * 3600000 }])
        await MobileCharacters({}, t.ctx)
        const changed: string[] = []
        t.session.subscribe((c) => changed.push(...c.names))
        t.session.updateClientInfo({ screenWidth: 400, screenHeight: 800, language: 'ko', timeZone: 'UTC' })
        await Promise.resolve()
        expect(t.ctx.regions.affected(changed)).toContain('lib/Mobile/MobileCharacters.svelte')
    })

    it('시간 구간: 시간·일·주·달·해', async () => {
        const hour = 3600000
        const t = view([
            { name: 'a', image: '', chats: [], lastInteraction: NOW - 2 * hour },
            { name: 'b', image: '', chats: [], lastInteraction: NOW - 2 * 86400000 },
            { name: 'c', image: '', chats: [], lastInteraction: NOW - 2 * 604800000 },
            { name: 'd', image: '', chats: [], lastInteraction: NOW - 2 * 2592000000 },
            { name: 'e', image: '', chats: [], lastInteraction: NOW - 2 * 31536000000 },
        ])
        const got = body((await MobileCharacters({}, t.ctx)).html)
        expect(got).toContain('2 hr. ago')
        expect(got).toContain('2 days ago')
        expect(got).toContain('2 wk. ago')
        expect(got).toContain('2 mo. ago')
        expect(got).toContain('2 yr. ago')
    })
})

describe('LiteCardIcon', () => {
    const card = { name: 'N<', desc: 'D', img: 'x.png', tags: ['t1', '', 't2'], authorname: 'Au', hidden: false, id: '1', download: '', viewScreen: 'none', hasLore: false, hasEmotion: false, hasAsset: false, hot: 0, license: '', type: 'x' } as hubType

    it('그림 주소, 이름, 작성자, 설명, 태그(빈 태그는 뺀다)', async () => {
        const t = view()
        const got = (await LiteCardIcon({ card, onclick: { name: 'test/P.svelte#open' } }, t.ctx)).html
        expect(got).toContain('<img src="https://sv.risuai.xyz/resource/x.png" alt="N&lt;"')
        expect(got).toContain('<h2 class="text-lg font-semibold break-all line-clamp-1">N&lt;</h2>')
        expect(got).toContain('>By Au</span>')
        expect(got).toContain('data-act="test/P.svelte#open"')
        expect(got.match(/rounded-full p-2 mt-2 ml-2/g)).toHaveLength(2)
    })

    it('hidden 이면 Private, 작성자가 없으면 줄이 없다', async () => {
        const t = view()
        const priv = (await LiteCardIcon({ card: { ...card, hidden: true } }, t.ctx)).html
        expect(priv).toContain('>Private</span>')
        expect(priv).not.toContain('By Au')
        expect(priv).not.toContain('data-act')
        const none = (await LiteCardIcon({ card: { ...card, authorname: undefined } }, t.ctx)).html
        expect(none).not.toContain('By ')
        expect(none).not.toContain('Private')
    })
})
