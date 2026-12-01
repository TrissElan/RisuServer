// 원본: reference/src/lib/SideBars/CharConfig.svelte (SubMenu 0, 280-364행)
//
// 옮긴 방식
// - 원본의 tokens·lasttokens·loadTokenize(43-74행)는 토큰 수 표시용 캐시이다. 서버판은 그릴 때마다
//   ctx.services.tokenizeAccurate 로 세어 같은 수를 그린다(원본도 값이 바뀌면 다시 센다. 결과가 같다).
// - licensed(79, 112-114행)는 DB 의 license 를 비추는 값이다. 지역 상태(charConfigLocalState)에서 읽고,
//   open 동작이 맞춘다. 처음 읽을 때의 기본값은 DB 에서 계산한다.
// - 원본의 <style> 은 .tabler 와 .char-grid 뿐이다. 이 서브메뉴에서 범위 class(svelte-e3uo6t)가 붙는 요소는
//   char-grid div 하나이다(tools/gen-component-css.mjs --show 로 확인).
// - 원본의 {#await getCharImage(...)} 는 서버가 기다렸다가 then 쪽(BarIcon additionalStyle)을 그린다.
// - 원본의 <Toggles bind:chara={...} noContainer /> 는 이미 옮겨진 Toggles 를 부른다.
// - 원본의 <Help key=... /> 는 이미 옮겨진 Help 를 부른다.
// - private 차단 분기(360-364행)는 privateBlock 이 그린다. 원본의 IIFE($CharConfigSubMenu = 0)는 open 동작이 한다.
// - 원본의 use:tooltip 은 이 서브메뉴에 없다.
import { CHAR_CONFIG_ACTION, charConfigLocalState } from '../../../app/actions/SideBars/CharConfig/basicInfoActions'
import type { character, groupChat } from '../../../domain/character'
import { findCharacterbyId } from '../../../domain/characterLookup'
import type { Database } from '../../../domain/database'
import { getAuthorNoteDefaultText } from '../../../engine/prompt/authorNote'
import { act, classAttr, EMPTY, html, icon, scopeClass } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import type { HelpProps } from '../../Others/Help'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'
import { BarIcon } from '../BarIcon'
import { Toggles } from '../Toggles'
import type { TogglesProps } from '../Toggles'

const SCOPE = scopeClass('lib/SideBars/CharConfig.svelte')

export interface BasicInfoDeps {
    // 원본의 <Toggles bind:chara={...} noContainer />. 기본값은 이미 옮겨진 Toggles.
    toggles?: Component<TogglesProps>
    // 원본의 <Help key=... />. 기본값은 이미 옮겨진 Help.
    help?: Component<HelpProps>
    // 원본 getAuthorNoteDefaultText()
    getAuthorNoteDefaultText?: (db: Database) => string
    // 원본 findCharacterbyId() 의 newId. 못 찾으면 빈 캐릭터를 만드는 데만 쓴다(그림은 없다).
    newId?: () => string
    // 원본 tokenizeAccurate()
    tokenizeAccurate?: (data: string, consistantChar?: boolean) => Promise<number>
    // 원본 getCharImage()
    getCharImage?: (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => Promise<string | null>
}

// 원본 280-359행
export async function basicInfo(ctx: ViewContext, deps: BasicInfoDeps = {}): Promise<Html> {
    const db = ctx.getDatabase()
    if (!db) {
        return EMPTY
    }
    const selectedCharID = ctx.stores.selectedCharID.get()
    const char = db.characters[selectedCharID]
    if (!char) {
        return EMPTY
    }
    const language = ctx.language
    const licensed = charConfigLocalState(ctx.local, db, selectedCharID).licensed.get()
    const tokenizeAccurate = deps.tokenizeAccurate ?? ((data, consistantChar) => ctx.services.tokenizeAccurate(data, consistantChar))
    const getCharImage = deps.getCharImage ?? ((loc, type) => ctx.services.getCharImage(loc, type))
    const authorNoteDefault = deps.getAuthorNoteDefaultText ?? getAuthorNoteDefaultText
    const newId = deps.newId ?? (() => '')
    const TogglesComponent = deps.toggles ?? Toggles
    const HelpComponent = deps.help ?? Help

    const chat = char.chats[char.chatPage]
    const note = chat?.note ?? ''
    const desc = char.type !== 'group' ? (char as character).desc : null
    const firstMsg = char.type !== 'group' ? char.firstMessage : null
    const tokens = {
        desc: desc !== null ? await tokenizeAccurate(desc) : 0,
        firstMsg: firstMsg !== null ? await tokenizeAccurate(firstMsg) : 0,
        localNote: await tokenizeAccurate(note),
    }

    const help = (key: HelpProps['key']) => HelpComponent({ key }, ctx)

    let head: Html = EMPTY
    if (char.type !== 'group' && licensed !== 'private') {
        head = html`${await TextInput({ size: 'xl', marginBottom: true, placeholder: 'Character Name', value: char.name, bind: { name: CHAR_CONFIG_ACTION.setName } }, ctx)} <span class="text-textcolor">${language.description} ${await help('charDesc')}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: (char as character).desc, bind: { name: CHAR_CONFIG_ACTION.setDesc }, instance: 'CharConfig/desc' }, ctx)} <span class="text-textcolor2 mb-6 text-sm">${tokens.desc} ${language.tokens}</span> <span class="text-textcolor">${language.firstMessage} ${await help('charFirstMessage')}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: char.firstMessage, bind: { name: CHAR_CONFIG_ACTION.setFirstMessage }, instance: 'CharConfig/firstMessage' }, ctx)} <span class="text-textcolor2 mb-6 text-sm">${tokens.firstMsg} ${language.tokens}</span>`
    } else if (licensed !== 'private' && char.type === 'group') {
        head = await groupBranch(ctx, db, char, getCharImage, newId)
    }

    const authorNote = html`<span class="text-textcolor">${language.authorNote} ${await help('chatNote')}</span> ${await TextAreaInput({ margin: 'both', autocomplete: 'off', value: note, bind: { name: CHAR_CONFIG_ACTION.setNote }, highlight: true, placeholder: authorNoteDefault(db), instance: 'CharConfig/note' }, ctx)} <span class="text-textcolor2 mb-6 text-sm">${tokens.localNote} ${language.tokens}</span>`

    const mobile = ctx.stores.MobileGUI.get()
    let toggles: Html = EMPTY
    if (!mobile) {
        const orderByOrder = char.type === 'group'
            ? html`<div class="flex mt-2 items-center">${await CheckInput({ check: (char as groupChat).orderByOrder, bind: { name: CHAR_CONFIG_ACTION.setOrderByOrder }, name: language.orderByOrder }, ctx)}</div>`
            : EMPTY
        toggles = html`${await TogglesComponent({ chara: char, noContainer: true }, ctx)} ${orderByOrder}`
    }

    return html`${head} ${authorNote} ${toggles}`
}

// 원본 290-340행
async function groupBranch(
    ctx: ViewContext,
    db: Database,
    char: groupChat,
    getCharImage: (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => Promise<string | null>,
    newId: () => string,
): Promise<Html> {
    const language = ctx.language
    const rows: (Html | string)[] = []
    if (char.characters.length === 0) {
        rows.push(html`<span class="text-textcolor2">No Character</span>`)
    } else {
        rows.push(html`<div></div> <div class="text-center">${language.talkness}</div> <div class="text-center">${language.active}</div>`)
        for (let i = 0; i < char.characters.length; i++) {
            const image = await getCharImage(findCharacterbyId(db, char.characters[i], newId).image ?? '', 'css')
            rows.push(await BarIcon({ onClick: { name: CHAR_CONFIG_ACTION.removeGroupChar, args: { index: i } }, additionalStyle: image ?? '' }, ctx))
            rows.push(' ')
            const talks = char.characterTalks[i]
            const bars: Html[] = []
            for (const barIndex of [1, 2, 3, 4, 5, 6]) {
                bars.push(html`<button${classAttr('bg-selected h-full flex-1 border-r-bgcolor border-r', {
                    'bg-green-500': talks >= (1 / 6) * barIndex,
                    'bg-selected': talks < (1 / 6) * barIndex,
                    'rounded-l-lg': barIndex === 1,
                    'rounded-r-lg': barIndex === 6,
                })} aria-labelledby="loading"${act({ name: CHAR_CONFIG_ACTION.setTalkness, args: { index: i, barIndex } })}></button>`)
            }
            rows.push(html`<div class="flex items-center px-2 py-3">${bars}</div>`)
            rows.push(' ')
            rows.push(html`<div class="flex items-center justify-center">${await CheckInput({ check: char.characterActive[i], bind: { name: CHAR_CONFIG_ACTION.setCharacterActive, args: { index: i } }, margin: false }, ctx)}</div>`)
            rows.push(' ')
        }
    }
    return html`${await TextInput({ size: 'xl', marginBottom: true, placeholder: 'Group Name', value: char.name, bind: { name: CHAR_CONFIG_ACTION.setName } }, ctx)} <span class="text-textcolor">${language.character}</span> <div class="p-4 gap-2 bg-bgcolor rounded-lg char-grid ${SCOPE}">${rows}</div> <div class="text-textcolor2 mt-1 flex mb-6"><button${act({ name: CHAR_CONFIG_ACTION.addGroupChar })} class="hover:text-textcolor cursor-pointer">${icon('PlusIcon')}</button></div>`
}

// 원본 360-364행. 원본의 IIFE($CharConfigSubMenu = 0)는 open 동작이 한다.
export function privateBlock(): Html {
    return html`<span>You are not allowed</span>`
}
