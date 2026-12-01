import { describe, expect, it } from 'vitest'
import { NOT_MOVED_PREFIX, dep, html } from '../core'
import { createTestView } from '../core/view.testkit'
import { mainMenuLocalState } from '../../app/actions/UI/MainMenuActions'
import { Accordion } from './Accordion'
import { ThreeDLoader } from './3DLoader'
import { BaseRoundedButton } from './BaseRoundedButton'
import { MainMenu } from './MainMenu'
import { NewGuiButton } from './NewGUI/Button'
import { PopupButton } from './PopupButton'
import { PopupList, hasPopupContent } from './PopupList'
import type { PopupContentTable } from './PopupList'
import { Title } from './Title'

// 기대 HTML 은 원본 reference/src/lib/UI 의 해당 .svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiMainSmall.test.ts, viewUiMainTitle.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

describe('Accordion', () => {
    it('닫힘(기본): 머리 단추만, 단추에 toggle 동작이 달린다', async () => {
        const t = createTestView()
        const got = body((await Accordion({ name: 'Adv', children: html`<b>kid</b>` }, t.ctx)).html)
        expect(got).toBe('<div class="flex flex-col"><button data-act="lib/UI/Accordion.svelte#toggle" data-args="{&quot;instance&quot;:&quot;Adv&quot;}" class="hover:bg-selected px-6 py-2 text-lg">Adv</button></div>')
    })

    it('열린 뒤: bg-selected 와 children 칸', async () => {
        const t = createTestView()
        await Accordion({ name: 'Adv', children: html`<b>kid</b>` }, t.ctx)
        t.session.local.store('lib/UI/Accordion.svelte', 'open', () => false, 'Adv').set(true)
        const got = body((await Accordion({ name: 'Adv', children: html`<b>kid</b>` }, t.ctx)).html)
        expect(got).toContain('class="hover:bg-selected px-6 py-2 text-lg bg-selected"')
        expect(got).toContain('<div class="flex flex-col bg-darkbg"><b>kid</b></div>')
    })

    it('styled: 닫히면 rounded-b-md, 열리면 bg-selected 와 className 이 붙은 칸', async () => {
        const t = createTestView()
        const props = { name: 'Adv', styled: true, className: 'extra', children: html`<i>x</i>` }
        expect(body((await Accordion(props, t.ctx)).html)).toContain('class="hover:bg-selected px-6 py-2 text-lg rounded-t-md border-selected border rounded-b-md"><span class="mr-2">Adv</span> </button></div>')
        t.session.local.store('lib/UI/Accordion.svelte', 'open', () => false, 'Adv').set(true)
        const open = body((await Accordion(props, t.ctx)).html)
        expect(open).toContain('border-selected border bg-selected"')
        expect(open).toContain('<div class="flex flex-col border border-selected p-2 rounded-b-md extra"><i>x</i></div>')
    })

    it('styled + help: 도움말 단추가 이름 뒤에 온다', async () => {
        const t = createTestView()
        const got = body((await Accordion({ name: 'Adv', styled: true, help: 'experimental' }, t.ctx)).html)
        expect(got).toContain('<span class="mr-2">Adv</span> <button')
        expect(got).toContain('data-act="lib/Others/Help.svelte#showHelp"')
    })

    it('disabled 이면 children 만(영역 없음), children 도 없으면 빈 글', async () => {
        const t = createTestView()
        expect((await Accordion({ disabled: true, children: html`<b>kid</b>` }, t.ctx)).html).toBe('<b>kid</b>')
        expect((await Accordion({ disabled: true }, t.ctx)).html).toBe('')
    })

    it('instance 를 주지 않으면 name 으로 칸을 가르고, 특수 문자가 있어도 영역 id 가 만들어진다', async () => {
        const t = createTestView()
        const html1 = (await Accordion({ name: "Adv (x) *'!~" }, t.ctx)).html
        expect(html1).toContain('<!--r:lib/UI/Accordion.svelte/')
        expect(html1).toContain('data-args="{&quot;instance&quot;:&quot;Adv%20%28x%29%20%2A%27%21%7E')
    })

    it('영역은 이 컴포넌트의 지역 상태가 바뀔 때 다시 그려진다', async () => {
        const t = createTestView()
        await Accordion({ name: 'A' }, t.ctx)
        expect(t.ctx.regions.affected(['local:["lib/UI/Accordion.svelte","open","A"]'])).toHaveLength(1)
        expect(t.ctx.regions.affected(['alertStore'])).toEqual([])
    })
})

describe('BaseRoundedButton', () => {
    it('기본과 비활성', async () => {
        const t = createTestView()
        const on = (await BaseRoundedButton({ onClick: { name: 'test/P.svelte#go' }, children: html`<i>x</i>` }, t.ctx)).html
        expect(on).toBe('<button data-act="test/P.svelte#go" class="flex h-[56px] w-[56px] cursor-pointer select-none items-center justify-center transition-colors rounded-full border border-textcolor2 text-gray-300 hover:border-gray-300 "><i>x</i></button>')
        const off = (await BaseRoundedButton({ isDisabled: true, onClick: { name: 'test/P.svelte#go' } }, t.ctx)).html
        expect(off).toContain('<button disabled="" data-act="test/P.svelte#go"')
        expect(off).toContain('hover:border-gray-300 cursor-not-allowed!"')
    })
})

describe('NewGUI/Button', () => {
    it('primary 와 danger 는 크기마다 다른 class 를 쓴다', async () => {
        const t = createTestView()
        expect((await NewGuiButton({ color: 'primary', size: 'xs', children: html`go` }, t.ctx)).html).toBe('<button type="button" class="rounded-xs bg-primary-600 px-2 py-1 text-xs font-semibold text-neutral-0 shadow-2xs hover:bg-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">go</button>')
        expect((await NewGuiButton({ color: 'danger', size: 'xl' }, t.ctx)).html).toContain('rounded-md bg-danger-600 px-3.5 py-2.5 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-danger-500')
        // 크기 기본값은 md
        expect((await NewGuiButton({ color: 'primary' }, t.ctx)).html).toContain('px-2.5 py-1.5')
    })

    it('secondary 이거나 색이 없으면 아무것도 그리지 않는다', async () => {
        const t = createTestView()
        expect((await NewGuiButton({ color: 'secondary' }, t.ctx)).html).toBe('')
        expect((await NewGuiButton({}, t.ctx)).html).toBe('')
    })
})

describe('3DLoader', () => {
    it('껍데기: div 안의 canvas 에 너비와 높이 style(기본 800x600)', async () => {
        const t = createTestView()
        expect((await ThreeDLoader({}, t.ctx)).html).toBe('<div><canvas style="width: 800px; height: 600px;"></canvas></div>')
        expect((await ThreeDLoader({ width: 10, height: 20 }, t.ctx)).html).toBe('<div><canvas style="width: 10px; height: 20px;"></canvas></div>')
    })
})

describe('PopupList', () => {
    // 창 내용을 그리는 함수의 표(시험용). 내용은 세션의 MobileSearch 글을 읽는다.
    const table: PopupContentTable = {
        menu: { deps: [dep.session('MobileSearch')], render: async (args, c) => html`<i>${String(args.label)}:${c.stores.MobileSearch.get()}</i>` },
    }
    const open = (t: ReturnType<typeof createTestView>, name = 'menu', args: Record<string, unknown> = { label: 'kid' }) => {
        const encoded = JSON.stringify({ name, args })
        t.session.stores.popupStore.children = () => encoded
    }

    it('children 이 없으면 비운다', async () => {
        const t = createTestView()
        expect((await PopupList({ contents: table }, t.ctx)).html).toBe('')
    })

    it('마우스가 화면 왼쪽 위에 있으면 left/top, 오른쪽 아래에 있으면 right/bottom 으로 둔다(창 1280x800)', async () => {
        const t = createTestView()
        const popup = t.session.stores.popupStore
        open(t)
        popup.mouseX = 100
        popup.mouseY = 50
        expect((await PopupList({ contents: table }, t.ctx)).html).toContain('style="left: 100px;top: 50px;"')
        popup.mouseX = 1000
        popup.mouseY = 700
        expect((await PopupList({ contents: table }, t.ctx)).html).toContain('style="right: 280px;bottom: 100px;"')
        // 정확히 가운데이면 오른쪽, 아래쪽(< 가 아니라서)
        popup.mouseX = 640
        popup.mouseY = 400
        expect((await PopupList({ contents: table }, t.ctx)).html).toContain('style="right: 640px;bottom: 400px;"')
    })

    it('안쪽에 이름으로 찾은 그리기 함수의 내용이 들어가고, 문서 어디를 눌러도 close 동작이 간다', async () => {
        const t = createTestView()
        open(t)
        const got = (await PopupList({ contents: table }, t.ctx)).html
        expect(got).toContain('class="bg-darkbg border-darkborderc border rounded-md p-4 gap-2 flex flex-col fixed z-50 items-start"')
        expect(got).toContain('data-act-docclick="lib/UI/PopupList.svelte#close"')
        expect(got).not.toContain(' data-act="')
        expect(got.replace(/<!--\/?r:[^>]*-->/g, '')).toContain('><i>kid:</i></div>')
    })

    it('인자의 글은 그리는 함수가 이스케이프한 대로만 들어가고, 영역 표시 모양 주석도 무해하다', async () => {
        const t = createTestView()
        const escaping: PopupContentTable = { menu: { deps: [], render: async (args) => html`<i>${String(args.label)}</i>` } }
        open(t, 'menu', { label: '<script>x</script><!--r:evil-->' })
        const got = (await PopupList({ contents: escaping }, t.ctx)).html
        expect(got).not.toContain('<script>')
        expect(got).not.toContain('<!--r:evil-->')
    })

    it('등록되지 않은 이름이면 던진다(표에 없는 이름은 화면에 들어가지 않는다)', async () => {
        const t = createTestView()
        open(t, 'unknown')
        await expect(PopupList({ contents: table }, t.ctx)).rejects.toThrow('등록되지 않은 창 내용이다')
        // 기본 표(POPUP_CONTENTS)에는 아직 등록된 이름이 없다
        open(t)
        await expect(PopupList({}, t.ctx)).rejects.toThrow('등록되지 않은 창 내용이다')
        expect(hasPopupContent('constructor', table)).toBe(false)
    })

    it('창이 열린 채 스토어가 바뀌면 내용이 다시 그려지고, 바뀐 영역은 창 내용 영역이다', async () => {
        const t = createTestView()
        open(t)
        const first = (await PopupList({ contents: table }, t.ctx)).html
        expect(first).toContain('<i>kid:</i>')
        t.session.stores.MobileSearch.set('abc')
        expect((await PopupList({ contents: table }, t.ctx)).html).toContain('<i>kid:abc</i>')
        const ids = t.ctx.regions.affected(['MobileSearch'])
        expect(ids).toEqual(['lib/UI/PopupList.svelte/content'])
        expect((await t.ctx.regions.render(ids[0]))?.html).toBe('<i>kid:abc</i>')
    })
})

describe('PopupButton', () => {
    it('단추에 창 내용의 이름·인자와 id 를 인자로, 마우스 위치를 필드로 싣는다. HTML 글은 싣지 않는다', async () => {
        const t = createTestView()
        const got = (await PopupButton({ content: { name: 'menu', args: { n: 1 } }, instance: 3 }, t.ctx)).html
        expect(got).toContain('data-act="lib/UI/PopupButton.svelte#toggle"')
        expect(got).toContain('data-args="{&quot;id&quot;:3,&quot;name&quot;:&quot;menu&quot;,&quot;args&quot;:{&quot;n&quot;:1}}"')
        expect(got).toContain('data-fields="clientX,clientY"')
        expect(got).toContain('class="hover:text-blue-500 transition-colors button-icon-menu"')
        expect(got).toContain('lucide-menu')
        expect(got).toContain('width="20"')
    })
})

describe('Title', () => {
    // 이 프로세스가 아니라 시험이 정한 시간대(Asia/Seoul)와 시각으로 계산한다.
    const seoul = (month: number, day: number, hour = 12) => Date.UTC(2026, month - 1, day, hour - 9)
    async function render(ms: number, language = 'en', timeZone = 'Asia/Seoul') {
        const t = createTestView({ db: { language }, client: { screenWidth: 1280, screenHeight: 800, language: 'en', timeZone } })
        t.clock.value = ms
        return { t, html: body((await Title({}, t.ctx)).html) }
    }

    it('보통 날', async () => {
        const { html: got } = await render(seoul(3, 5))
        expect(got).toBe('<h2 class="text-4xl text-textcolor mb-0 mt-6 font-black relative">Risuai</h2>')
    })

    it('시간대로 날짜를 가른다: 한국 시각으로 12월 20일 새벽은 UTC 로는 19일이다', async () => {
        const early = Date.UTC(2026, 11, 19, 16)
        expect((await render(early, 'en', 'Asia/Seoul')).html).toContain('santa.png')
        expect((await render(early, 'en', 'UTC')).html).toContain('santa.png')
        const edge = Date.UTC(2026, 11, 18, 16)
        expect((await render(edge, 'en', 'Asia/Seoul')).html).toContain('santa.png')
        expect((await render(edge, 'en', 'UTC')).html).not.toContain('santa.png')
    })

    it('크리스마스: 산타 그림(위치 -20+iconAnimation, right -30px)과 누르면 santaClick', async () => {
        const { html: got } = await render(seoul(12, 20))
        expect(got).toContain('<img src="./santa.png" alt="santa" class="absolute logo-top" style="top: -20px; right: -30px;" data-act="lib/UI/Title.svelte#santaClick">')
    })

    it('새해: text-bordered 와 해 그림', async () => {
        const { html: got } = await render(seoul(1, 3))
        expect(got).toContain('class="text-4xl text-textcolor mb-0 mt-6 font-black relative text-bordered"')
        expect(got).toContain('<img src="./sun.webp" alt="sun" class="absolute -z-10" style="top: -50px; right: 0px;">')
        expect((await render(seoul(1, 4))).html).not.toContain('sun.webp')
    })

    it('4월 13일: 생일 그림과 기념 글(2026년은 3rd)과 사이트 열기', async () => {
        const { html: got } = await render(seoul(4, 13))
        expect(got).toContain('<img src="./birthday.png" alt="birthday" class="absolute logo-top" style="top: -28px; right: -30px;">')
        expect(got).toContain('Happy 3rd Anniversary!')
        expect(got).toContain('data-client="open-url" data-client-arg="https://risuai.net"')
    })

    it('추석(ko)과 중추절(zh, zh-Hant)은 9월 16일에만', async () => {
        expect((await render(seoul(9, 16), 'ko')).html).toContain('<span class="text-blue-500">R</span><span class="text-red-500">i</span>')
        expect((await render(seoul(9, 16), 'zh')).html).toContain('🐉Risuai🐉')
        expect((await render(seoul(9, 16), 'zh-Hant')).html).toContain('🐉Risuai🐉')
        expect((await render(seoul(9, 16), 'en')).html).toBe('<h2 class="text-4xl text-textcolor mb-0 mt-6 font-black relative">Risuai</h2>')
        expect((await render(seoul(9, 17), 'ko')).html).toContain('>Risuai</h2>')
    })

    it('산타를 다섯 번 누른 뒤에는 산타 그림이 없고 미니게임 칸이 나온다', async () => {
        const { t } = await render(seoul(12, 20))
        const s = t.session.local.store('lib/UI/Title.svelte', 'clicks', () => 0)
        s.set(5)
        t.session.local.store('lib/UI/Title.svelte', 'score', () => 0).set(4)
        const got = body((await Title({}, t.ctx)).html)
        expect(got).not.toContain('logo-top')
        expect(got).toContain('id="minigame-div"')
        expect(got).toContain('Score: 4')
        expect(got).toContain('Time: 20')
        expect(got).toContain('class="grayscale"')
        expect(got).toContain('data-act="lib/UI/Title.svelte#miniGameClick"')
    })

    it('영역은 지역 상태와 DB 언어가 바뀔 때 다시 그려진다', async () => {
        const { t } = await render(seoul(3, 5))
        expect(t.ctx.regions.affected(['local:["lib/UI/Title.svelte","clicks",null]'])).toEqual(['lib/UI/Title.svelte'])
        expect(t.ctx.regions.affected(['DBState.language'])).toEqual(['lib/UI/Title.svelte'])
    })
})

describe('MainMenu', () => {
    async function render(db: Record<string, unknown> = { hideRealm: true }) {
        const t = createTestView({ db })
        return { t, html: body((await MainMenu({}, t.ctx)).html) }
    }

    it('첫 화면은 캐릭터 목록·정렬·가져오기·RisuRealm·설정 링크를 그린다', async () => {
        const { html: got } = await render({
            characters: [
                { type: 'character', chaId: 'c1', name: 'Alice', desc: 'Hello', image: '', chats: [{ message: [] }], lastInteraction: 100 },
                { type: 'character', chaId: 'c2', name: 'Bob', desc: 'World', image: '', chats: [{ message: [] }], lastInteraction: 200 },
            ],
        })
        expect(got).toContain('캐릭터 목록')
        expect(got).toContain('href="/chat/c1"')
        expect(got).toContain('href="/chat/c2"')
        expect(got).toContain('href="/realm"')
        expect(got).toContain('href="/settings"')
        expect(got).toContain('data-act="lib/UI/MainMenu.svelte#importCharacter"')
        expect(got).toContain('data-act="lib/UI/MainMenu.svelte#createCharacter"')
    })

    it('캐릭터가 없으면 가져오기와 RisuRealm 안내를 그린다', async () => {
        const { html: got } = await render({ characters: [] })
        expect(got).toContain('가져온 캐릭터가 아직 없습니다.')
        expect(got).toContain('href="/realm"')
    })

    it('OpenRealmStore 가 켜지면 RisuRealm 검색·자동 로드(visible) 화면을 그린다', async () => {
        const t = createTestView({ db: { hideRealm: false } })
        t.session.stores.OpenRealmStore.set(true)
        const got = body((await MainMenu({}, t.ctx)).html)
        expect(got).toContain('RisuRealm')
        expect(got).toContain('data-act-visible="lib/UI/MainMenu.svelte#loadRealm"')
        expect(got).toContain('href="/"')
    })

    // RisuRealm 화면에 카드 목록을 넣어 그린다.
    async function renderRealm(db: Record<string, unknown>, prepare: (st: ReturnType<typeof mainMenuLocalState>) => void = () => {}) {
        const t = createTestView({ db: { hideRealm: false, ...db } })
        t.session.stores.OpenRealmStore.set(true)
        const st = mainMenuLocalState(t.session.local)
        st.realmLoaded.set(true)
        st.realmCards.set([
            { id: 'a', name: 'Alpha', img: 'img-a', desc: 'desc a', tags: ['t1'] },
            { id: 'b', name: 'Beta', img: 'img-b', desc: 'desc b' },
        ] as never)
        prepare(st)
        return { t, st, html: body((await MainMenu({}, t.ctx)).html) }
    }

    it('RisuRealm 카드: 여는 단추와 가져오기 단추가 형제이고 단추 안에 단추가 없다', async () => {
        const { html: got } = await renderRealm({})
        const buttons = got.match(/<button\b[\s\S]*?<\/button>/g) ?? []
        for (const b of buttons) {
            expect(b.slice(1)).not.toContain('<button')
        }
        const open = buttons.filter((b) => b.includes('data-act="lib/UI/MainMenu.svelte#openRealmDetail"'))
        expect(open).toHaveLength(2)
        expect(open[0]).toContain('data-args="{&quot;id&quot;:&quot;a&quot;}"')
        expect(open[0]).toContain('Alpha')
        expect(open[0]).not.toContain('downloadRealmCard')
        expect(buttons.filter((b) => b.includes('data-act="lib/UI/MainMenu.svelte#downloadRealmCard"'))).toHaveLength(2)
        expect(got).not.toContain('role="button"')
    })

    it('RisuRealm 목록 썸네일은 hideAllImages 를 따른다', async () => {
        expect((await renderRealm({})).html).toContain('resource/img-a')
        const hidden = (await renderRealm({ hideAllImages: true })).html
        expect(hidden).not.toContain('resource/img-a')
        expect(hidden).not.toContain('<img')
    })

    it('RisuRealm 상세 창: 열린 카드 id 를 목록에서 찾아 그리고, Esc(dockeydown)·X·바깥 누르기로 닫는다. 목록에 없는 id 면 그리지 않는다', async () => {
        expect((await renderRealm({})).html).not.toContain('role="dialog"')
        const { html: got } = await renderRealm({}, (st) => st.realmOpenedCardId.set('b'))
        const dialog = got.slice(got.indexOf('role="dialog"'))
        expect(dialog).toContain('aria-label="Beta"')
        expect(dialog).toContain('data-act-dockeydown="lib/UI/MainMenu.svelte#closeRealmDetail"')
        expect(dialog).toContain('data-key-dockeydown="Escape"')
        expect(dialog.match(/data-act="lib\/UI\/MainMenu\.svelte#closeRealmDetail"/g)).toHaveLength(2)
        expect(dialog).toContain('&quot;instance&quot;:&quot;realm-popup&quot;')
        expect((await renderRealm({}, (st) => st.realmOpenedCardId.set('gone'))).html).not.toContain('role="dialog"')
    })

    it('RisuRealm 빈 목록의 다시 불러오기는 reloadRealm 을 부른다(정렬을 바꾸는 searchRealm 이 아니다)', async () => {
        const { html: got } = await renderRealm({}, (st) => st.realmCards.set([]))
        const reload = got.match(/<button[^>]*>다시 불러오기<\/button>/)?.[0] ?? ''
        expect(reload).toContain('data-act="lib/UI/MainMenu.svelte#reloadRealm"')
    })

    it('영역은 OpenRealmStore 와 hideRealm 이 바뀔 때 다시 그려진다', async () => {
        const { t } = await render()
        expect(t.ctx.regions.affected(['OpenRealmStore'])).toEqual(['lib/UI/MainMenu.svelte'])
        expect(t.ctx.regions.affected(['DBState.hideRealm'])).toEqual(['lib/UI/MainMenu.svelte'])
    })
})
