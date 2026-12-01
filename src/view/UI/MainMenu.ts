// 첫 화면(/)과 RisuRealm(/realm) 화면.
// AGENTS.md 바꾸는 기능 > 첫 화면(/), RisuRealm(/realm):
//   - 첫 화면(/): 가져온 캐릭터 목록(검색·정렬), 카드 파일 가져오기, 새 캐릭터 만들기, RisuRealm(/realm) 이동, 설정(/settings) 이동.
//   - 각 캐릭터 카드는 /chat/<chaId> 링크로 진입(뒤로가기 지원).
//   - RisuRealm(/realm): 검색·정렬·NSFW·페이지네이션 + 클릭 한 번으로 다운로드 및 자동 import.
import { MAIN_MENU, MAIN_MENU_ACTION as A, mainMenuLocalState } from '../../app/actions/UI/MainMenuActions'
import type { HomeSortMode, RealmSortMode } from '../../app/actions/UI/MainMenuActions'
import type { character, groupChat } from '../../domain/character'
import { act, acts, dep, each, EMPTY, html, icon, when } from '../core'
import type { Component, Html, ViewContext } from '../core'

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
        return html`<a href="${href}" data-nav class="group flex flex-col overflow-hidden rounded-xl border border-darkborderc bg-darkbg hover:border-selected hover:bg-selected/25 transition-all"><div class="relative aspect-[4/5] w-full overflow-hidden bg-bgcolor"><img src="${imgSrc}" alt="${char.name}" loading="lazy" class="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.03]" />${
            when(isGroup, () => html`<span class="absolute top-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-medium text-textcolor">Group</span>`)
        }</div><div class="flex flex-1 flex-col gap-1 p-2.5"><div class="truncate text-sm font-semibold text-textcolor">${char.name || 'Unnamed'}</div>${
            preview !== ''
                ? html`<p class="line-clamp-2 text-xs text-textcolor2 leading-snug">${preview}</p>`
                : EMPTY
        }<div class="mt-auto pt-1 text-[11px] text-textcolor2/80">채팅 ${chatCount} · 메시지 ${msgCount}</div></div></a>`
    }))

    const body = cards.length > 0
        ? html`<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">${cards}</div>`
        : html`<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-darkborderc bg-darkbg/40 py-16 px-4 text-center"><p class="text-base text-textcolor2 mb-4">${
            search.trim() !== '' ? '검색 조건에 맞는 캐릭터가 없습니다.' : '가져온 캐릭터가 아직 없습니다.'
        }</p><div class="flex flex-wrap justify-center gap-2"><button type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-selected px-4 py-2 text-sm font-medium text-textcolor hover:brightness-110 transition"${act({ name: A.importCharacter })}>${icon('Upload', { size: 16 })}<span>카드 가져오기</span></button><a href="/realm" data-nav class="inline-flex items-center gap-1.5 rounded-lg border border-darkborderc bg-darkbg px-4 py-2 text-sm font-medium text-textcolor hover:border-selected transition">${icon('GlobeIcon', { size: 16 })}<span>RisuRealm에서 찾기</span></a></div></div>`

    return html`<div class="flex h-full w-full flex-col overflow-hidden bg-bgcolor text-textcolor"><header class="flex flex-wrap items-center justify-between gap-2 border-b border-darkborderc bg-darkbg px-4 py-3"><div class="flex items-center gap-2"><h1 class="text-lg font-bold tracking-tight text-textcolor">캐릭터 목록</h1><span class="rounded-full bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">${sorted.length}</span></div><div class="flex flex-wrap items-center gap-2"><input type="search" value="${search}" placeholder="캐릭터 이름 검색..." class="w-44 sm:w-56 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor placeholder:text-textcolor2 focus:border-selected focus:outline-none"${act({ name: A.setHomeSearch, event: 'input', value: 'self' })} /><select class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setHomeSort, event: 'change', value: 'self' })}><option value="default"${sort === 'default' ? html` selected` : EMPTY}>기본순</option><option value="name"${sort === 'name' ? html` selected` : EMPTY}>이름순</option><option value="recent"${sort === 'recent' ? html` selected` : EMPTY}>최근 채팅순</option></select><button type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-selected px-3 py-1.5 text-sm font-medium text-textcolor hover:brightness-110 transition"${act({ name: A.importCharacter })}>${icon('Upload', { size: 15 })}<span>카드 가져오기</span></button><button type="button" class="inline-flex items-center gap-1.5 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-medium text-textcolor hover:border-selected transition"${act({ name: A.createCharacter })}>${icon('Plus', { size: 15 })}<span>새 캐릭터</span></button><a href="/realm" data-nav class="inline-flex items-center gap-1.5 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-medium text-textcolor hover:border-selected transition">${icon('GlobeIcon', { size: 15 })}<span>RisuRealm</span></a><a href="/settings" data-nav class="inline-flex items-center gap-1.5 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-medium text-textcolor hover:border-selected transition">${icon('Settings', { size: 15 })}<span>설정</span></a></div></header><div class="flex-1 overflow-y-auto p-4">${body}</div></div>`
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

    const autoLoadAttr = !loaded && !loading
        ? act({ name: A.loadRealm, event: 'visible', observe: { threshold: 0 }, detach: true })
        : EMPTY

    const searchInputAttrs = acts(
        { name: A.setRealmSearch, event: 'input', value: 'self', delay: 150 },
        { name: A.searchRealm, event: 'keydown', keys: ['exact+Enter'], prevent: true },
    )

    let content: Html
    if (loading) {
        content = html`<div class="flex items-center justify-center py-20 text-textcolor2"><span>RisuRealm 목록을 불러오는 중...</span></div>`
    } else if (errorMsg !== '') {
        content = html`<div class="rounded-xl border border-draculared/50 bg-darkbg p-6 text-center text-sm text-draculared">${errorMsg}</div>`
    } else if (cards.length === 0) {
        content = html`<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-darkborderc bg-darkbg/40 py-16 text-textcolor2"><p class="mb-3">표시할 카드가 없습니다.</p><button type="button" class="rounded-lg bg-selected px-4 py-2 text-sm text-textcolor"${act({ name: A.searchRealm })}>다시 불러오기</button></div>`
    } else {
        content = html`<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">${each(cards, (card) => {
            const isBusy = downloadingId === card.id
            const disabled = downloadingId !== null
            const tags = (card.tags ?? []).slice(0, 4)
            return html`<div class="flex flex-col overflow-hidden rounded-xl border border-darkborderc bg-darkbg"><div class="relative aspect-[4/3] w-full overflow-hidden bg-bgcolor"><img src="${realmThumbnail(card.img)}" alt="${card.name}" loading="lazy" class="h-full w-full object-cover object-top" /></div><div class="flex flex-1 flex-col gap-1.5 p-3"><div class="truncate text-sm font-semibold text-textcolor" title="${card.name}">${card.name}</div>${
                card.authorname || card.creatorName
                    ? html`<div class="truncate text-xs text-textcolor2">제작: ${card.authorname || card.creatorName}</div>`
                    : EMPTY
            }<p class="line-clamp-3 text-xs text-textcolor2 leading-relaxed">${card.desc || ''}</p>${
                tags.length > 0
                    ? html`<div class="flex flex-wrap gap-1 pt-0.5">${each(tags, (tag) => html`<span class="rounded bg-bgcolor px-1.5 py-0.5 text-[10px] text-textcolor2">#${tag}</span>`)}</div>`
                    : EMPTY
            }<div class="mt-auto pt-2"><button type="button" class="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-selected px-3 py-1.5 text-xs font-semibold text-textcolor hover:brightness-110 disabled:opacity-50 transition"${disabled ? html` disabled` : EMPTY}${act({ name: A.downloadRealmCard, args: { id: card.id, creator: card.creator ?? '' }, detach: true })}>${icon('Download', { size: 14 })}<span>${isBusy ? '가져오는 중...' : '다운로드 및 자동 가져오기'}</span></button></div></div></div>`
        })}</div>`
    }

    return html`<div class="flex h-full w-full flex-col overflow-hidden bg-bgcolor text-textcolor"${autoLoadAttr}><header class="flex flex-wrap items-center justify-between gap-2 border-b border-darkborderc bg-darkbg px-4 py-3"><div class="flex items-center gap-2"><a href="/" data-nav class="inline-flex items-center gap-1 rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-sm text-textcolor2 hover:text-textcolor hover:border-selected transition">${icon('ArrowLeft', { size: 16 })}<span>캐릭터 목록</span></a><h1 class="text-lg font-bold tracking-tight text-textcolor">RisuRealm</h1></div><div class="flex flex-wrap items-center gap-2"><input type="search" value="${search}" placeholder="RisuRealm 캐릭터 검색..." class="w-48 sm:w-64 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor placeholder:text-textcolor2 focus:border-selected focus:outline-none"${searchInputAttrs} /><select class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setRealmSort, event: 'change', value: 'self' })}><option value=""${sort === '' ? html` selected` : EMPTY}>인기순</option><option value="newest"${sort === 'newest' ? html` selected` : EMPTY}>최신순</option><option value="download"${sort === 'download' ? html` selected` : EMPTY}>다운로드순</option></select><label class="inline-flex items-center gap-1.5 rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-xs text-textcolor2 cursor-pointer select-none"><input type="checkbox"${nsfw ? html` checked` : EMPTY}${act({ name: A.setRealmNsfw, event: 'change', value: 'checked' })} /><span>NSFW</span></label><button type="button" class="inline-flex items-center gap-1 rounded-lg bg-selected px-3 py-1.5 text-sm font-medium text-textcolor hover:brightness-110 transition"${act({ name: A.searchRealm })}>${icon('Search', { size: 15 })}<span>검색</span></button></div></header><div class="flex-1 overflow-y-auto p-4">${content}</div><footer class="flex items-center justify-center gap-3 border-t border-darkborderc bg-darkbg px-4 py-2.5 text-sm"><button type="button" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1 text-textcolor disabled:opacity-40 hover:border-selected transition"${page <= 0 ? html` disabled` : EMPTY}${act({ name: A.realmPagePrev })}>이전</button><span class="text-xs text-textcolor2">${page + 1} 페이지</span><button type="button" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1 text-textcolor disabled:opacity-40 hover:border-selected transition"${cards.length === 0 ? html` disabled` : EMPTY}${act({ name: A.realmPageNext })}>다음</button></footer></div>`
}

export const MainMenu: Component = async (_props, ctx) => {
    return ctx.region(MAIN_MENU, [dep.local(MAIN_MENU), dep.session('OpenRealmStore'), dep.dbField('characters'), dep.dbField('hideRealm')], async (c) => {
        if (c.stores.OpenRealmStore.get()) {
            return renderRealm(c)
        }
        return renderHome(c)
    })
}
