// 원본: reference/src/lib/Others/GridCatalog.svelte (전체, 163줄)
//
// 캐릭터 목록 격자 화면. 갈래 넷: 0 격자, 1 목록, 2 휴지통, 3 간단히(MobileCharacters 를 쓴다).
// 동작: src/app/actions/Others/GridCatalogActions.ts (핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 영역: 'lib/Others/GridCatalog.svelte'.
//
// 옮긴 방식
// - endGrid 는 부모의 동작 참조(ActRef)이다. 원본의 endGrid() 자리는 endGrid 동작이 그 참조를 부른다.
// - 원본의 $state search·selected 는 ctx.local(gridCatalogLocalState)에 둔다.
// - 원본의 formatChars 는 아래 formatChars 로 옮겼다. 검색은 ClientInfo 의 언어로 소문자로 바꾼다(localeLowerCase).
// - 원본의 getCharImage(loc, 'css') 는 ViewServices.getCharImage 가 준 글(에셋 주소)을 BarIcon 의 style 로 쓴다. 값이 없으면 빈 글.
// - 설명 글은 parseMultilangString 으로 en, 없으면 xx, 없으면 'No description'.
// - 원본의 {#each} 와 {#if} 는 같은 순서의 Html 로 만든다.
import { GRID_CATALOG, GRID_CATALOG_ACTION as A, gridCatalogLocalState } from '../../app/actions/Others/GridCatalogActions'
import type { character } from '../../domain/character'
import { localeLowerCase } from '../../shared/locale'
import { parseMultilangString } from '../../shared/multilang'
import { MobileCharacters } from '../Mobile/MobileCharacters'
import { BarIcon } from '../SideBars/BarIcon'
import { Button } from '../UI/GUI/Button'
import { TextInput } from '../UI/GUI/TextInput'
import { act, classAttr, dep, html, icon, join } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { refArg } from '../core/refArg'

export interface GridCatalogProps {
    // 원본: endGrid?: any. 부모의 동작 참조(ActRef)로 받는다.
    endGrid?: ActRef
}

interface ListChar {
    image: string
    index: number
    type: string
    name: string
    desc: string
    chaId: string
}

// 원본 formatChars (reference/src/lib/Others/GridCatalog.svelte:20-50). trash 가 참이면 휴지통에 든 캐릭터만 본다.
function formatChars(characters: character[], search: string, language: string, trash: boolean): ListChar[] {
    const out: ListChar[] = []
    const needle = localeLowerCase(search.replace(/ /g, ''), language)
    for (let i = 0; i < characters.length; i++) {
        const c = characters[i]
        if (Boolean(c.trashTime) !== trash) {
            continue
        }
        if (localeLowerCase(c.name.replace(/ /g, ''), language).includes(needle)) {
            out.push({
                image: c.image ?? '',
                index: i,
                type: c.type ?? '',
                name: c.name,
                desc: c.creatorNotes ?? 'No description',
                chaId: c.chaId,
            })
        }
    }
    return out
}

// 원본 목록의 설명 글: parseMultilangString(desc).en || .xx || 'No description'
function descriptionText(desc: string): string {
    const parsed = parseMultilangString(desc)
    return parsed['en'] || parsed['xx'] || 'No description'
}

export const GridCatalog: Component<GridCatalogProps> = async (props, ctx) => {
    const { endGrid } = props
    return ctx.region(GRID_CATALOG, [dep.db, dep.session('selectedCharID'), dep.clientInfo, dep.local(GRID_CATALOG)], async (c) => {
        const language = c.language
        const lang = c.clientInfo.language
        const characters = c.getDatabase()!.characters as unknown as character[]
        const state = gridCatalogLocalState(c.local)
        const search = state.search.get()
        const selected = state.selected.get()
        const selectedCharID = c.stores.selectedCharID.get()

        // 원본 상단: 뒤로 단추 (62행)
        const back = html`<button class="flex items-center justify-center p-2 rounded-lg hover:bg-selected transition-colors shrink-0"${act({ name: A.endGrid, args: { endGrid: refArg(endGrid) } })} title="Back">${icon('ArrowLeft', { size: 20 })}</button>`

        // 원본 검색 칸 (68행)
        const searchInput = await TextInput({ placeholder: 'Search', value: search, size: 'lg', autocomplete: 'off', fullwidth: true, bind: { name: A.setSearch } }, c)

        // 원본 갈래 단추 (72-81행)
        const tabs: [number, string][] = [[3, language.simple], [0, language.grid], [1, language.list], [2, language.trash]]
        const tabButtons: Html[] = []
        for (const [tab, label] of tabs) {
            tabButtons.push(await Button({ styled: selected === tab ? 'primary' : 'outlined', size: 'sm', onclick: { name: A.selectTab, args: { tab } }, children: html`${label}` }, c))
        }
        const count = formatChars(characters, search, lang, false).length

        // 원본 본문 갈래
        let body: Html
        if (selected === 0) {
            // 원본 90-108행 (격자)
            const cells: Html[] = []
            for (const char of formatChars(characters, search, lang, false)) {
                const changeArgs = { name: A.changeChar, args: { index: char.index } }
                let bar: Html
                if (char.image) {
                    const style = (await c.services.getCharImage(char.image, 'css')) ?? ''
                    bar = await BarIcon({ onClick: changeArgs, additionalStyle: style }, c)
                } else {
                    const style = char.index === selectedCharID ? 'background:var(--risu-theme-selected)' : ''
                    bar = await BarIcon({ onClick: changeArgs, additionalStyle: style, children: icon(char.type === 'group' ? 'Users' : 'User') }, c)
                }
                cells.push(html`<div class="flex items-center text-textcolor">${bar}</div>`)
            }
            body = html`<div class="w-full flex justify-center"><div class="flex flex-wrap gap-2 w-full justify-center">${join(cells)}</div></div>`
        } else if (selected === 1) {
            // 원본 110-131행 (목록)
            const rows: Html[] = []
            for (const char of formatChars(characters, search, lang, false)) {
                rows.push(await listRow(c, char, [
                    html`<button class="hover:text-textcolor text-textcolor2"${act({ name: A.changeChar, args: { index: char.index } })}>${icon('SquareMousePointer')}</button>`,
                    html`<button class="hover:text-textcolor text-textcolor2"${act({ name: A.removeChar, args: { chaId: char.chaId, type: 'normal' } })}>${icon('TrashIcon')}</button>`,
                ]))
            }
            body = join(rows)
        } else if (selected === 2) {
            // 원본 132-157행 (휴지통)
            const rows: Html[] = []
            for (const char of formatChars(characters, search, lang, true)) {
                rows.push(await listRow(c, char, [
                    html`<button class="hover:text-textcolor text-textcolor2"${act({ name: A.restoreChar, args: { chaId: char.chaId } })}>${icon('Undo2Icon')}</button>`,
                    html`<button class="hover:text-textcolor text-textcolor2"${act({ name: A.removeChar, args: { chaId: char.chaId, type: 'permanent' } })}>${icon('TrashIcon')}</button>`,
                ]))
            }
            body = html`<span class="text-textcolor2 text-sm mb-2">${language.trashDesc}</span>${join(rows)}`
        } else {
            // 원본 159-161행 (간단히). 캐릭터 목록은 MobileCharacters 가 그린다.
            body = await MobileCharacters({ endGrid, search, hideTrash: true }, c)
        }

        // 원본 상단 줄 전체와 본문 (18-165행 가운데 마크업)
        return html`<div class="h-full w-full flex justify-center"><div class="h-full p-6 bg-darkbg max-w-full w-2xl flex flex-col overflow-y-auto"><div class="mx-4 mb-6 flex flex-col"><div class="flex items-center gap-3 mb-2">${back}<div class="flex-1">${searchInput}</div></div><div class="flex flex-wrap gap-2 mt-2">${join(tabButtons)}<div class="grow"></div><span class="text-textcolor2 text-sm">${count} ${language.character}</span></div></div>${body}</div></div>`
    })
}

// 목록과 휴지통의 캐릭터 한 줄 (원본 112-130행, 135-156행의 구조)
async function listRow(c: ViewContext, char: ListChar, buttons: Html[]): Promise<Html> {
    const style = (await c.services.getCharImage(char.image, 'css')) ?? ''
    const bar = await BarIcon({ onClick: { name: A.changeChar, args: { index: char.index } }, additionalStyle: style }, c)
    return html`<div class="flex p-2 border border-darkborderc rounded-md mb-2">${bar}<div class="flex-1 flex flex-col ml-2"><h4 class="text-textcolor font-bold text-lg mb-1">${char.name || 'Unnamed'}</h4><span class="text-textcolor2">${descriptionText(char.desc)}</span><div class="flex gap-2 justify-end">${join(buttons)}</div></div></div>`
}
