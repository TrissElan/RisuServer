// 첫 화면(/)과 RisuRealm(/realm) 화면.
// AGENTS.md 바꾸는 기능 > 첫 화면(/), RisuRealm(/realm):
//   - 첫 화면(/): 가져온 캐릭터 목록(검색·정렬), 카드 파일 가져오기, 새 캐릭터 만들기, RisuRealm(/realm) 이동, 설정(/settings) 이동.
//   - 각 캐릭터 카드는 /chat/<chaId> 링크로 진입(뒤로가기 지원).
//   - RisuRealm(/realm): 검색·정렬·NSFW·페이지네이션. 카드의 '가져오기' 단추는 바로 다운로드해 자동 import 한다.
//     카드의 나머지 영역을 누르면(키보드는 Enter·Space) 상세 창이 뜬다. 상세 창은 우상단 X, 바깥 누르기, Esc 로 닫히고,
//     목록을 다시 받거나 RisuRealm 화면을 떠나면 닫힌다(app/actions/UI/MainMenuActions.ts 의 runRealmFetch, closeRealmScreen).
//     db.hideAllImages 가 켜져 있으면 목록과 상세 창의 그림을 그리지 않는다.
import { MAIN_MENU, MAIN_MENU_ACTION as A, mainMenuLocalState, REALM_DETAIL_LANG_INSTANCE } from '../../app/actions/UI/MainMenuActions'
import type { HomeSortMode, RealmSortMode } from '../../app/actions/UI/MainMenuActions'
import type { hubType } from '../../app/realm/hubTypes'
import type { character, groupChat } from '../../domain/character'
import { act, acts, dep, each, EMPTY, html, icon, when } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { BTN_OUTLINED, BTN_PRIMARY, ICON_BTN_CLASS, INPUT_CLASS, OPT_CLASS, SELECT_CLASS } from '../core/uiStyles'
import { MultiLangDisplay } from './GUI/MultiLangDisplay'

function lastActivityTime(c: character | groupChat): number {
    let best = 0
    for (const chat of c.chats ?? []) {
        const last = chat.message?.[chat.message.length - 1]
        if (last && typeof last.time === 'number' && last.time > best) {
            best = last.time
        }
    }
    return best
}

function previewText(c: character | groupChat): string {
    const chat = c.chats?.[c.chatPage ?? 0]
    const last = chat?.message?.[chat.message.length - 1]?.data ?? (c.type === 'character' ? c.firstMessage : '')
    const cleaned = (last ?? '')
        .replace(/<Thoughts>[\s\S]*?<\/Thoughts>/gi, '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
    return cleaned.length > 70 ? cleaned.slice(0, 70) + '…' : cleaned
}

function sortCharacters(
    list: { char: character | groupChat, index: number }[],
    mode: HomeSortMode,
    query: string,
): { char: character | groupChat, index: number }[] {
    const q = query.trim().toLowerCase()
    const filtered = q === ''
        ? [...list]
        : list.filter(({ char }) => (char.name ?? '').toLowerCase().includes(q))
    if (mode === 'name') {
        filtered.sort((a, b) => (a.char.name ?? '').localeCompare(b.char.name ?? ''))
    } else if (mode === 'recent') {
        filtered.sort((a, b) => lastActivityTime(b.char) - lastActivityTime(a.char))
    }
    return filtered
}

const CHECK_SVG = html`<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="white" class="w-3 h-3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`

async function renderHome(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()
    const st = mainMenuLocalState(ctx.local)
    const search = st.homeSearch.get()
    const sort = st.homeSort.get()
    const rawChars = (db?.characters ?? []).map((char, index) => ({ char, index }))
    const sorted = sortCharacters(rawChars, sort, search)

    const cards = await Promise.all(sorted.map(async ({ char }) => {
        const href = `/chat/${encodeURIComponent(char.chaId)}`
        const imgSrc = char.image ? (await ctx.services.getCharImage(char.image, 'plain')) || '/none.webp' : '/none.webp'
        const chatCount = char.chats?.length ?? 0
        const msgCount = char.chats?.[char.chatPage ?? 0]?.message?.length ?? 0
        const preview = previewText(char)
        const isGroup = char.type === 'group'
        return html`<a href="${href}" data-nav class="group flex flex-col overflow-hidden rounded-md border border-darkborderc bg-darkbg hover:border-borderc transition-colors duration-200"><div class="relative aspect-[4/5] w-full overflow-hidden bg-bgcolor"><img src="${imgSrc}" alt="${char.name}" loading="lazy" class="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]" />${
            when(isGroup, () => html`<span class="absolute top-2 right-2 rounded-md border border-darkborderc bg-darkbg/90 px-2 py-0.5 text-xs text-textcolor">Group</span>`)
        }</div><div class="flex flex-1 flex-col gap-1 p-2.5"><div class="truncate text-sm font-semibold text-textcolor">${char.name || 'Unnamed'}</div>${
            preview !== ''
                ? html`<p class="line-clamp-2 text-xs text-textcolor2 leading-snug">${preview}</p>`
                : EMPTY
        }<div class="mt-auto pt-1 text-xs text-textcolor2">채팅 ${chatCount} · 메시지 ${msgCount}</div></div></a>`
    }))

    const body = cards.length > 0
        ? html`<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">${cards}</div>`
        : html`<div class="flex flex-col items-center justify-center rounded-md border border-dashed border-darkborderc py-16 px-4 text-center"><p class="text-base text-textcolor2 mb-4">${
            search.trim() !== '' ? '검색 조건에 맞는 캐릭터가 없습니다.' : '가져온 캐릭터가 아직 없습니다.'
        }</p><div class="flex flex-wrap justify-center gap-2"><button type="button" class="${BTN_PRIMARY}"${act({ name: A.importCharacter })}>${icon('Upload', { size: 16 })}<span>카드 가져오기</span></button><a href="/realm" data-nav class="${BTN_OUTLINED}">${icon('GlobeIcon', { size: 16 })}<span>RisuRealm에서 찾기</span></a></div></div>`

    return html`<div class="flex h-full w-full flex-col overflow-hidden bg-bgcolor text-textcolor"><header class="flex flex-wrap items-center justify-between gap-2 border-b border-darkborderc bg-darkbg px-4 py-3"><div class="flex items-center gap-2"><h1 class="text-lg font-bold text-textcolor">캐릭터 목록</h1><span class="rounded-md border border-darkborderc bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">${sorted.length}</span></div><div class="flex flex-wrap items-center gap-2"><input type="search" value="${search}" placeholder="캐릭터 이름 검색..." class="w-44 sm:w-56 ${INPUT_CLASS}"${act({ name: A.setHomeSearch, event: 'input', value: 'self' })} /><select class="${SELECT_CLASS}"${act({ name: A.setHomeSort, event: 'change', value: 'self' })}><option class="${OPT_CLASS}" value="default"${sort === 'default' ? html` selected` : EMPTY}>기본순</option><option class="${OPT_CLASS}" value="name"${sort === 'name' ? html` selected` : EMPTY}>이름순</option><option class="${OPT_CLASS}" value="recent"${sort === 'recent' ? html` selected` : EMPTY}>최근 채팅순</option></select><button type="button" class="${BTN_PRIMARY}"${act({ name: A.importCharacter })}>${icon('Upload', { size: 15 })}<span>카드 가져오기</span></button><button type="button" class="${BTN_OUTLINED}"${act({ name: A.createCharacter })}>${icon('Plus', { size: 15 })}<span>새 캐릭터</span></button><a href="/realm" data-nav class="${BTN_OUTLINED}">${icon('GlobeIcon', { size: 15 })}<span>RisuRealm</span></a><a href="/settings" data-nav class="${BTN_OUTLINED}">${icon('Settings', { size: 15 })}<span>설정</span></a></div></header><div class="flex-1 overflow-y-auto p-4">${body}</div></div>`
}

function realmThumbnail(img: string): string {
    if (!img) {
        return '/none.webp'
    }
    if (img.startsWith('http://') || img.startsWith('https://')) {
        return img
    }
    return `https://sv.risuai.xyz/resource/${encodeURIComponent(img)}`
}

async function renderRealmDetailModal(
    ctx: ViewContext,
    card: hubType,
    downloadingId: string | null,
): Promise<Html> {
    const db = ctx.getDatabase()
    const isBusy = downloadingId === card.id
    const disabled = downloadingId !== null
    const author = card.authorname || card.creatorName || ''
    const tags = card.tags ?? []
    // 창은 한 번에 하나라 instance 는 고정 키다. 카드가 바뀔 때 고른 언어를 버리는 일은 동작 쪽(setRealmOpenedCard)이 한다.
    const descHtml = await MultiLangDisplay({
        value: card.desc || '',
        markdown: true,
        instance: REALM_DETAIL_LANG_INSTANCE,
    }, ctx)

    const thumb = db?.hideAllImages
        ? html`<div class="h-36 w-36 shrink-0 rounded-md border border-darkborderc bg-darkbutton flex items-center justify-center text-textcolor2"><span class="text-4xl">?</span></div>`
        : html`<img src="${realmThumbnail(card.img)}" alt="${card.name}" class="h-36 w-36 shrink-0 rounded-md border border-darkborderc object-cover object-top bg-bgcolor" />`

    const features: Html[] = []
    if (card.hasEmotion) features.push(html`<span class="inline-flex items-center gap-1 rounded-md border border-darkborderc bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">${icon('SmileIcon', { size: 13 })}<span>감정 이미지</span></span>`)
    if (card.hasAsset) features.push(html`<span class="inline-flex items-center gap-1 rounded-md border border-darkborderc bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">${icon('ImageIcon', { size: 13 })}<span>추가 에셋</span></span>`)
    if (card.hasLore) features.push(html`<span class="inline-flex items-center gap-1 rounded-md border border-darkborderc bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">${icon('BookIcon', { size: 13 })}<span>로어북</span></span>`)

    const realmUrl = `https://realm.risuai.net/character/${encodeURIComponent(card.id)}`

    return html`<div class="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="${card.name}"${act({ name: A.closeRealmDetail, event: 'dockeydown', keys: ['Escape'] })}><div class="absolute inset-0 bg-black/60"${act({ name: A.closeRealmDetail })}></div><div class="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md border border-darkborderc bg-darkbg p-6 flex flex-col gap-4 text-textcolor shadow-lg"><button type="button" title="닫기" aria-label="닫기" class="absolute top-4 right-4 ${ICON_BTN_CLASS}"${act({ name: A.closeRealmDetail })}>${icon('XIcon', { size: 18 })}</button><div class="pr-10 flex flex-col gap-1"><h2 class="text-2xl font-bold text-textcolor break-words">${card.name}</h2>${
        author !== '' ? html`<span class="text-sm text-textcolor2">제작: ${author}</span>` : EMPTY
    }</div><div class="flex flex-col sm:flex-row items-start gap-4">${thumb}<div class="min-w-0 flex-1 w-full text-sm leading-relaxed">${descHtml}</div></div>${
        card.license ? html`<div class="text-xs text-textcolor2">라이선스: <span class="text-textcolor">${card.license}</span></div>` : EMPTY
    }${
        tags.length > 0
            ? html`<div class="flex flex-wrap gap-1.5">${each(tags, (tag) => html`<span class="rounded-md border border-darkborderc bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">#${tag}</span>`)}</div>`
            : EMPTY
    }<div class="flex flex-wrap items-center gap-2 text-xs text-textcolor2">${
        card.download !== undefined && card.download !== ''
            ? html`<span>인기도 / 다운로드: <strong class="text-textcolor">${card.download}</strong></span>`
            : EMPTY
    }${features}</div><div class="flex flex-wrap items-center gap-2 pt-3 border-t border-darkborderc"><button type="button" class="flex-1 ${BTN_PRIMARY}"${disabled ? html` disabled` : EMPTY}${act({ name: A.downloadRealmCard, args: { id: card.id, creator: card.creator ?? '' }, detach: true })}>${icon('Download', { size: 15 })}<span>${isBusy ? '가져오는 중...' : '다운로드 및 자동 가져오기'}</span></button><a href="${realmUrl}" target="_blank" rel="noopener noreferrer" class="${BTN_OUTLINED}">${icon('ExternalLink', { size: 14 })}<span>RisuRealm 원문</span></a></div></div></div>`
}

async function renderRealm(ctx: ViewContext): Promise<Html> {
    const st = mainMenuLocalState(ctx.local)
    const search = st.realmSearch.get()
    const sort: RealmSortMode = st.realmSort.get()
    const nsfw = st.realmNsfw.get()
    const page = st.realmPage.get()
    const cards = st.realmCards.get()
    const loaded = st.realmLoaded.get()
    const loading = st.realmLoading.get()
    const errorMsg = st.realmError.get()
    const downloadingId = st.realmDownloadingId.get()
    const openedCardId = st.realmOpenedCardId.get()
    const openedCard = openedCardId === null ? undefined : cards.find((c) => c.id === openedCardId)
    const hideImages = ctx.getDatabase()?.hideAllImages ?? false

    const autoLoadAttr = !loaded && !loading
        ? act({ name: A.loadRealm, event: 'visible', observe: { threshold: 0 }, detach: true })
        : EMPTY

    const searchInputAttrs = acts(
        { name: A.setRealmSearch, event: 'input', value: 'self', delay: 150 },
        { name: A.searchRealm, event: 'keydown', keys: ['exact+Enter'], prevent: true },
    )

    let content: Html
    if (loading) {
        content = html`<div class="flex items-center justify-center py-20 text-sm text-textcolor2"><span>RisuRealm 목록을 불러오는 중...</span></div>`
    } else if (errorMsg !== '') {
        content = html`<div class="rounded-md border border-draculared/50 p-6 text-center text-sm text-draculared">${errorMsg}</div>`
    } else if (cards.length === 0) {
        content = html`<div class="flex flex-col items-center justify-center rounded-md border border-dashed border-darkborderc py-16 text-sm text-textcolor2"><p class="mb-3">표시할 카드가 없습니다.</p><button type="button" class="${BTN_PRIMARY}"${act({ name: A.reloadRealm })}>다시 불러오기</button></div>`
    } else {
        content = html`<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">${each(cards, (card) => {
            const isBusy = downloadingId === card.id
            const disabled = downloadingId !== null
            const tags = (card.tags ?? []).slice(0, 4)
            // 카드 하나는 형제 단추 둘이다: 상세 창을 여는 단추(그림과 글 영역)와 가져오기 단추. 단추 안에 단추를 넣지 않는다.
            // 여는 쪽이 진짜 <button> 이라 Enter·Space 로도 열린다. 단추 안에는 글 흐름 요소(span, img)만 둔다.
            const thumb = hideImages
                ? html`<span class="flex h-full w-full items-center justify-center text-4xl text-textcolor2">?</span>`
                : html`<img src="${realmThumbnail(card.img)}" alt="${card.name}" loading="lazy" class="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]" />`
            return html`<div class="group flex flex-col overflow-hidden rounded-md border border-darkborderc bg-darkbg hover:border-borderc transition-colors duration-200"><button type="button" class="flex flex-1 flex-col text-left cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-selected"${act({ name: A.openRealmDetail, args: { id: card.id } })}><span class="relative block aspect-[4/3] w-full overflow-hidden bg-bgcolor">${thumb}</span><span class="flex flex-1 flex-col gap-1.5 p-3 w-full min-w-0"><span class="block truncate text-sm font-semibold text-textcolor" title="${card.name}">${card.name}</span>${
                card.authorname || card.creatorName
                    ? html`<span class="block truncate text-xs text-textcolor2">제작: ${card.authorname || card.creatorName}</span>`
                    : EMPTY
            }<span class="line-clamp-3 text-xs text-textcolor2 leading-relaxed">${card.desc || ''}</span>${
                tags.length > 0
                    ? html`<span class="flex flex-wrap gap-1 pt-0.5">${each(tags, (tag) => html`<span class="rounded-md border border-darkborderc px-1.5 py-0.5 text-xs text-textcolor2">#${tag}</span>`)}</span>`
                    : EMPTY
            }</span></button><div class="px-3 pb-3 flex items-center gap-1.5"><button type="button" class="flex-1 ${BTN_PRIMARY}"${disabled ? html` disabled` : EMPTY}${act({ name: A.downloadRealmCard, args: { id: card.id, creator: card.creator ?? '' }, detach: true })}>${icon('Download', { size: 14 })}<span>${isBusy ? '가져오는 중...' : '가져오기'}</span></button></div></div>`
        })}</div>`
    }

    const modal = openedCard ? await renderRealmDetailModal(ctx, openedCard, downloadingId) : EMPTY
    const showPagination = sort !== 'recommended' && sort !== 'random'
    const footer = showPagination
        ? html`<footer class="flex items-center justify-center gap-3 border-t border-darkborderc bg-darkbg px-4 py-2.5 text-sm"><button type="button" class="${BTN_OUTLINED}"${page <= 0 ? html` disabled` : EMPTY}${act({ name: A.realmPagePrev })}>이전</button><span class="text-sm text-textcolor2">${page + 1} 페이지</span><button type="button" class="${BTN_OUTLINED}"${cards.length === 0 ? html` disabled` : EMPTY}${act({ name: A.realmPageNext })}>다음</button></footer>`
        : EMPTY

    return html`<div class="flex h-full w-full flex-col overflow-hidden bg-bgcolor text-textcolor"${autoLoadAttr}><header class="flex flex-wrap items-center justify-between gap-2 border-b border-darkborderc bg-darkbg px-4 py-3"><div class="flex items-center gap-2"><a href="/" data-nav class="${BTN_OUTLINED}">${icon('ArrowLeft', { size: 16 })}<span>캐릭터 목록</span></a><h1 class="text-lg font-bold text-textcolor">RisuRealm</h1></div><div class="flex flex-wrap items-center gap-2"><input type="search" value="${search}" placeholder="RisuRealm 캐릭터 검색..." class="w-48 sm:w-64 ${INPUT_CLASS}"${searchInputAttrs} /><select class="${SELECT_CLASS}"${act({ name: A.setRealmSort, event: 'change', value: 'self' })}><option class="${OPT_CLASS}" value="recommended"${sort === 'recommended' ? html` selected` : EMPTY}>추천순</option><option class="${OPT_CLASS}" value="trending"${sort === 'trending' ? html` selected` : EMPTY}>인기순</option><option class="${OPT_CLASS}" value="downloads"${sort === 'downloads' ? html` selected` : EMPTY}>다운로드순</option><option class="${OPT_CLASS}" value=""${sort === '' ? html` selected` : EMPTY}>최신순</option><option class="${OPT_CLASS}" value="random"${sort === 'random' ? html` selected` : EMPTY}>무작위</option></select><label class="inline-flex items-center gap-2 rounded-md border border-darkborderc px-2.5 py-1.5 text-sm text-textcolor2 hover:text-textcolor cursor-pointer select-none transition-colors"><input class="hidden" type="checkbox"${nsfw ? html` checked` : EMPTY}${act({ name: A.setRealmNsfw, event: 'change', value: 'checked' })} /><span class="w-4 h-4 min-w-4 min-h-4 rounded-md border-2 border-darkborderc flex justify-center items-center ${nsfw ? 'bg-darkborderc' : 'bg-darkbutton'} transition-colors duration-200" aria-hidden="true">${nsfw ? CHECK_SVG : EMPTY}</span><span>NSFW</span></label><button type="button" class="${BTN_PRIMARY}"${act({ name: A.searchRealm })}>${icon('Search', { size: 15 })}<span>검색</span></button></div></header><div class="flex-1 overflow-y-auto p-4">${content}</div>${footer}${modal}</div>`
}

export const MainMenu: Component = async (_props, ctx) => {
    return ctx.region(MAIN_MENU, [dep.local(MAIN_MENU), dep.session('OpenRealmStore'), dep.dbField('characters'), dep.dbField('hideRealm'), dep.dbField('hideAllImages')], async (c) => {
        if (c.stores.OpenRealmStore.get()) {
            return renderRealm(c)
        }
        return renderHome(c)
    })
}
