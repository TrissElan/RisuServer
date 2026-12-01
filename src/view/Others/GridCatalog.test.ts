import { describe, expect, it } from 'vitest'
import { GRID_CATALOG_ACTION as A, gridCatalogLocalState } from '../../app/actions/Others/GridCatalogActions'
import { MOBILE_CHARACTERS_ACTION } from '../../app/actions/Mobile/MobileCharactersActions'
import { languageFor } from '../../shared/lang'
import type { Chat } from '../../domain/chat'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import { GridCatalog } from './GridCatalog'

// 기대값은 원본 reference/src/lib/Others/GridCatalog.svelte 의 마크업과 formatChars 를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersGridCatalog.test.ts 가 원본을 mount 해 견준다.

const LANG = languageFor('en')
const PARENT = { name: 'test#parentEnd' }

function chat(over: Partial<Chat> = {}): Chat {
    return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over }
}

function char(over: Record<string, unknown> = {}) {
    return {
        type: 'character',
        name: 'Alice',
        image: '',
        chats: [chat()],
        chatFolders: [],
        chatPage: 0,
        chaId: 'id-1',
        globalLore: [],
        supaMemory: false,
        customModuleToggle: '',
        creatorNotes: 'Notes',
        ...over,
    }
}

function makeDb(characters: Record<string, unknown>[]): Database {
    return {
        usePlainFetch: false,
        language: 'en',
        characters,
        characterOrder: [],
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: [],
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        jailbreak: '',
        jailbreakToggle: false,
        hypaV3: false,
        hypaV3Presets: [],
        hypaV3PresetId: 0,
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
    } as unknown as Database
}

// 그림 주소는 'url(<loc>)' 로 두어 어느 그림이 어느 칸에 들어갔는지 보인다.
function setup(characters: Record<string, unknown>[], opts: { tab?: number, search?: string, selectedChar?: number } = {}) {
    const t = createTestView({
        db: makeDb(characters),
        services: { getCharImage: async (loc: string) => (loc ? `url(${loc})` : null) },
    })
    t.session.stores.selectedCharID.set(opts.selectedChar ?? 0)
    const local = gridCatalogLocalState(t.session.local)
    if (opts.tab !== undefined) {
        local.selected.set(opts.tab)
    }
    if (opts.search !== undefined) {
        local.search.set(opts.search)
    }
    return t
}

async function render(t: ReturnType<typeof setup>): Promise<string> {
    return (await GridCatalog({ endGrid: PARENT }, t.ctx)).html
}

describe('GridCatalog 화면', () => {
    it('기본 갈래(3)는 머리와 캐릭터 목록(MobileCharacters)을 그린다(원본 18-35행, 159-161행)', async () => {
        const got = await render(setup([char(), char({ name: 'Bob', chaId: 'id-2' })]))
        expect(got).toContain('<div class="h-full w-full flex justify-center">')
        expect(got).toContain('<div class="h-full p-6 bg-darkbg max-w-full w-2xl flex flex-col overflow-y-auto">')
        expect(got).toContain('title="Back"')
        expect(got).toContain(`data-act="${A.endGrid}"`)
        expect(got).toContain('placeholder="Search"')
        expect(got).toContain('>2 Character<')
        expect(got).toContain(`data-act="${MOBILE_CHARACTERS_ACTION.addCharacter}"`)
        expect(got).toContain(`data-act="${MOBILE_CHARACTERS_ACTION.changeChar}"`)
    })

    it('갈래 단추는 고른 것만 primary 이고 글은 원본 글이다(원본 72-81행)', async () => {
        const got = await render(setup([char()]))
        expect(got).toContain(`>${LANG.simple}</button>`)
        expect(got).toContain(`>${LANG.grid}</button>`)
        expect(got).toContain(`>${LANG.list}</button>`)
        expect(got).toContain(`>${LANG.trash}</button>`)
        // 기본 갈래 3(간단히)만 primary
        expect(got.match(/bg-darkbutton hover:bg-selected/g)?.length ?? 0).toBe(1)
    })

    it('격자(0): 그림이 있는 캐릭터는 그림 주소를 쓰고, 없는 캐릭터는 사람 아이콘을, 그룹은 여러 사람 아이콘을 쓴다(원본 90-108행)', async () => {
        const got = await render(setup([
            char({ name: 'Pic', chaId: 'p', image: 'assets/a.png' }),
            char({ name: 'Plain', chaId: 'q', image: '' }),
            char({ type: 'group', name: 'Team', chaId: 'g', image: '', characters: [], chats: [chat()] }),
        ], { tab: 0, selectedChar: 1 }))
        expect(got).toContain('url(assets/a.png)')
        expect(got).toContain('lucide-users')
        expect(got).toContain('lucide-user"')
        expect(got).toContain('background:var(--risu-theme-selected)')
        expect(got).toContain('>3 Character<')
    })

    it('목록(1): 이름이 비면 Unnamed, 설명이 없으면 No description, 여러 언어 글이면 en 을 쓴다(원본 110-131행)', async () => {
        const got = await render(setup([
            char({ name: '', chaId: 'a', creatorNotes: undefined }),
            char({ name: 'Bob', chaId: 'b', creatorNotes: '# `en`\nHello there\n# `ko`\n안녕' }),
            char({ name: 'Cy', chaId: 'c', creatorNotes: '' }),
        ], { tab: 1 }))
        expect(got).toContain('>Unnamed</h4>')
        expect(got).toContain('>Hello there</span>')
        expect(got.match(/>No description<\/span>/g)?.length ?? 0).toBe(2)
        expect(got).toContain(`data-act="${A.changeChar}"`)
        expect(got).toContain(`data-act="${A.removeChar}"`)
        expect(got).not.toContain(`data-act="${A.restoreChar}"`)
    })

    it('휴지통(2): 휴지통에 든 캐릭터만 보이고 되살리기·영구 지우기 단추를 단다(원본 132-157행)', async () => {
        const got = await render(setup([
            char({ name: 'Live', chaId: 'a' }),
            char({ name: 'Gone', chaId: 'b', trashTime: 100 }),
        ], { tab: 2 }))
        expect(got).toContain(LANG.trashDesc)
        expect(got).toContain('>Gone</h4>')
        expect(got).not.toContain('>Live</h4>')
        expect(got).toContain(`data-act="${A.restoreChar}"`)
        expect(got).toContain('data-args="{&quot;chaId&quot;:&quot;b&quot;,&quot;type&quot;:&quot;permanent&quot;}"')
        expect(got).toContain('>1 Character<')
    })

    it('검색어는 공백과 대소문자를 무시하고 이름에서 찾는다(원본 formatChars)', async () => {
        const got = await render(setup([char({ name: 'Alice', chaId: 'a' }), char({ name: 'Bob', chaId: 'b' })], { tab: 1, search: 'AL I' }))
        expect(got).toContain('>Alice</h4>')
        expect(got).not.toContain('>Bob</h4>')
        expect(got).toContain('>1 Character<')
    })
})
