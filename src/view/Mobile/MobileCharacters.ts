// 원본: reference/src/lib/Mobile/MobileCharacters.svelte (99줄 전체)
//
// 캐릭터 목록(검색 포함)과 더하기 단추. 부르는 곳: MobileBody(props 없음), GridCatalog(endGrid, search, hideTrash).
// 동작: src/app/actions/Mobile/MobileCharactersActions.ts (changeChar, addCharacter). 원본의 endGrid 콜백은 부모의 동작 참조(ActRef)로 받아 changeChar 동작의 인자로 싣는다.
// 영역: 'lib/Mobile/MobileCharacters.svelte'. 한 화면에 하나만 둔다.
//
// 서버판에서 다른 것
// - 원본의 Date.now() 는 ctx.clock.now(), navigator.languages 는 ClientInfo 의 언어, 검색어 소문자 바꾸기(toLocaleLowerCase)와 이름 정렬(localeCompare)은 ClientInfo 의 언어로 한다(AGENTS.md 구조 > 규칙).
// - 캐릭터 그림은 ViewServices.getCharImage 가 주는 css 글(에셋 주소)로 그린다.
// - 원본의 "몇 분 전" 글은 목록을 그릴 때 한 번 정해진다(시간이 흘러도 스스로 다시 그리지 않는다. 원본은 목록을 다시 그릴 때만 다시 계산한다).
import { MOBILE_CHARACTERS, MOBILE_CHARACTERS_ACTION } from '../../app/actions/Mobile/MobileCharactersActions'
import type { character } from '../../domain/character'
import { localeLowerCase } from '../../shared/locale'
import { BarIcon } from '../SideBars/BarIcon'
import { act, classAttr, dep, each, html, icon, item } from '../core'
import type { ActRef, Component } from '../core'
import { refArg } from '../core/refArg'

export interface MobileCharactersProps {
    endGrid?: ActRef
    search?: string
    hideTrash?: boolean
}

// 잘못된 언어 이름이면 브라우저 기본값 대신 서버 기본값을 쓴다(Intl 이 던지지 않게).
function safeLocale(language: string): string | undefined {
    try {
        Intl.getCanonicalLocales(language)
        return language
    } catch {
        return undefined
    }
}

interface SortedChar {
    name: string
    image: string
    chats: number
    i: number
    interaction: number
    agoText: string
}

export const MobileCharacters: Component<MobileCharactersProps> = async (props, ctx) => {
    const { endGrid, search, hideTrash = false } = props
    return ctx.region(MOBILE_CHARACTERS, [
        dep.session('MobileSearch'),
        // 브라우저 언어가 바뀌면 다시 그린다(ClientInfo 의 언어로 정렬·소문자 바꾸기를 한다).
        dep.clientInfo,
        dep.dbField('characters'),
        dep.dbField('hideAllImages'),
    ], async (c) => {
        const language = c.clientInfo.language
        const locale = safeLocale(language)
        const agoFormatter = new Intl.RelativeTimeFormat(locale === undefined ? undefined : [locale], { style: 'short' })
        const normalizeSearch = (value: string) => localeLowerCase(value.replace(/ /g, ''), language)
        const normalizedSearch = normalizeSearch(search ?? c.stores.MobileSearch.get())
        const now = c.clock.now()

        // 원본 makeAgoText (22-50행)
        const makeAgoText = (time: number): string => {
            if (time === 0) {
                return 'Unknown'
            }
            const diff = now - time
            if (diff < 3600000) {
                return agoFormatter.format(-Math.floor(diff / 60000), 'minute')
            }
            if (diff < 86400000) {
                return agoFormatter.format(-Math.floor(diff / 3600000), 'hour')
            }
            if (diff < 604800000) {
                return agoFormatter.format(-Math.floor(diff / 86400000), 'day')
            }
            if (diff < 2592000000) {
                return agoFormatter.format(-Math.floor(diff / 604800000), 'week')
            }
            if (diff < 31536000000) {
                return agoFormatter.format(-Math.floor(diff / 2592000000), 'month')
            }
            return agoFormatter.format(-Math.floor(diff / 31536000000), 'year')
        }

        // 원본 sortChar (52-72행)
        const characters = c.getDatabase()!.characters as unknown as (character & { trashTime?: number, lastInteraction?: number })[]
        const sorted: SortedChar[] = characters
            .map((ch, i) => ({ c: ch, i }))
            .filter(({ c: ch }) => !hideTrash || !ch.trashTime)
            .map(({ c: ch, i }) => ({
                name: ch.name || 'Unnamed',
                image: ch.image as string,
                chats: ch.chats.length,
                i,
                interaction: ch.lastInteraction || 0,
                agoText: makeAgoText(ch.lastInteraction || 0),
            }))
            .sort((a, b) => {
                if (a.interaction === b.interaction) {
                    return a.name.localeCompare(b.name, locale)
                }
                return b.interaction - a.interaction
            })

        const rows = await Promise.all(sorted.map(async (ch, i) => {
            if (!normalizeSearch(ch.name).includes(normalizedSearch)) {
                return html``
            }
            const style = (await c.services.getCharImage(ch.image, 'css')) ?? ''
            const icon_ = await BarIcon({ additionalStyle: style }, c)
            return html`<button${classAttr('flex p-2 border-t-darkborderc gap-2 w-full', { 'border-t': i !== 0 })}${item(ch.i)}${act({ name: MOBILE_CHARACTERS_ACTION.changeChar, args: { index: ch.i, endGrid: refArg(endGrid) } })}>${icon_}<div class="flex flex-1 w-full flex-col justify-start items-start text-start"><span>${ch.name}</span><div class="text-sm text-textcolor2 flex items-center w-full flex-wrap"><span class="mr-1">${ch.chats}</span>${icon('MessageSquareIcon', { size: 14 })}<span class="mr-1 ml-1">|</span><span>${ch.agoText}</span></div></div></button>`
        }))

        return html`<div class="flex flex-col items-center w-full overflow-y-auto h-full">${each(rows, (row) => row)}</div><button class="p-4 rounded-full absolute bottom-2 right-2 bg-borderc"${act({ name: MOBILE_CHARACTERS_ACTION.addCharacter })}>${icon('PlusIcon', { size: 24 })}</button>`
    })
}
