// 원본: reference/src/lib/SideBars/CharConfig.svelte 1070-1301행 (SubMenu 2, 고급 설정)
//
// 옮긴 방식
// - 원본의 <style> 은 .tabler·.char-grid 뿐이다. 이 서브메뉴에서 범위 class(svelte-e3uo6t)가 붙는 요소는
//   .tabler 표와 그 안의 td 이다(tools/gen-component-css.mjs --show 로 확인).
// - 제외하는 기능(AGENTS.md '제외하는 기능' > HypaV3를 뺀 기억 방식 전부): HypaV2 단추(1242-1254행)와 SupaMemory 글칸(1266, 1291-1294행)은 그리지 않는다.
//   HypaV3 단추(1256-1263행)는 남긴다.
// - 원본의 <Help key=... /> 는 이미 옮겨진 Help 를 부른다.
import { CHAR_CONFIG_ADVANCED_ACTION as A } from '../../../app/actions/SideBars/CharConfig/advancedActions'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { act, attr, classAttr, EMPTY, html, icon, scopeClass } from '../../core'
import { spaced } from './spaced'
import type { Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { Button } from '../../UI/GUI/Button'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { MultiLangInput } from '../../UI/GUI/MultiLangInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/SideBars/CharConfig.svelte')

export async function advanced(ctx: ViewContext, db: Database, char: character | groupChat): Promise<Html> {
    const language = ctx.language
    const mobile = ctx.stores.MobileGUI.get()
    const heading = mobile ? EMPTY : html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.advancedSettings}</h2>`
    const body = char.type !== 'group' ? await characterBranch(ctx, db, char as character) : await groupBranch(ctx, char)
    return spaced([heading, body])
}

// 원본 1074-1289행
async function characterBranch(ctx: ViewContext, db: Database, c: character): Promise<Html> {
    const language = ctx.language
    const parts: Html[] = []

    // 원본 1075-1117행 (Bias)
    const biasRows: Html[] = []
    if (c.bias.length === 0) {
        biasRows.push(html`<tr><td colspan="3" class="${SCOPE}">${language.noBias}</td></tr>`)
    } else {
        for (let i = 0; i < c.bias.length; i++) {
            biasRows.push(html`<tr class="align-middle text-center"><td class="font-medium truncate w-1/2 ${SCOPE}">${await TextInput({ fullh: true, fullwidth: true, value: c.bias[i][0], bind: { name: A.setField, args: { path: ['bias', i, 0] } }, placeholder: 'string' }, ctx)}</td><td class="font-medium truncate w-1/3 ${SCOPE}">${await NumberInput({ fullh: true, fullwidth: true, value: c.bias[i][1], bind: { name: A.setField, args: { path: ['bias', i, 1] } }, max: 100, min: -100 }, ctx)}</td><td class="${SCOPE}"><button class="font-medium flex justify-center items-center w-full h-full cursor-pointer hover:text-green-500"${act({ name: A.removeBias, args: { index: i } })}>${icon('TrashIcon')}</button></td></tr>`)
        }
    }
    parts.push(html`<span class="text-textcolor mt-2">Bias ${await Help({ key: 'bias' }, ctx)}</span> <div class="w-full max-w-full border border-selected rounded-md p-2 mb-2"><table${classAttr('w-full max-w-full tabler mt-2 ' + SCOPE)}><tbody><tr><th class="font-medium w-1/2">Bias</th><th class="font-medium w-1/3">${language.value}</th><th><button class="font-medium cursor-pointer hover:text-green-500"${act({ name: A.addBias })}>${icon('PlusIcon')}</button></th></tr>${biasRows}</tbody></table></div>`)

    // 원본 1119-1152행
    parts.push(html`<span class="text-textcolor">${language.exampleMessage} ${await Help({ key: 'exampleMessage' }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.exampleMessage, bind: { name: A.setField, args: { path: ['exampleMessage'] } }, instance: 'CharConfig/exampleMessage' }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.creatorNotes} ${await Help({ key: 'creatorQuotes' }, ctx)}</span> ${await MultiLangInput({ value: c.creatorNotes, bind: { name: A.setField, args: { path: ['creatorNotes'] } }, className: 'my-2', onInput: { name: A.afterCreatorNotesInput }, instance: 'CharConfig/creatorNotes' }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.systemPrompt} ${await Help({ key: 'systemPrompt' }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.systemPrompt, bind: { name: A.setField, args: { path: ['systemPrompt'] } }, instance: 'CharConfig/systemPrompt' }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.replaceGlobalNote} ${await Help({ key: 'replaceGlobalNote' }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.replaceGlobalNote, bind: { name: A.setField, args: { path: ['replaceGlobalNote'] } }, instance: 'CharConfig/replaceGlobalNote' }, ctx)}`)
    parts.push(html`<span class="text-textcolor mt-2">${language.additionalText} ${await Help({ key: 'additionalText' }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.additionalText, bind: { name: A.setField, args: { path: ['additionalText'] } }, instance: 'CharConfig/additionalText' }, ctx)}`)

    // 원본 1136-1143행
    if (db.showUnrecommended || c.personality.length > 3) {
        parts.push(html`<span class="text-textcolor">${language.personality} ${await Help({ key: 'personality', unrecommended: true }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.personality, bind: { name: A.setField, args: { path: ['personality'] } }, instance: 'CharConfig/personality' }, ctx)}`)
    }
    if (db.showUnrecommended || c.scenario.length > 3) {
        parts.push(html`<span class="text-textcolor">${language.scenario} ${await Help({ key: 'scenario', unrecommended: true }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.scenario, bind: { name: A.setField, args: { path: ['scenario'] } }, instance: 'CharConfig/scenario' }, ctx)}`)
    }

    // 원본 1145-1167행
    parts.push(html`<span class="text-textcolor mt-2">${language.defaultVariables} ${await Help({ key: 'defaultVariables' }, ctx)}</span> ${await TextAreaInput({ margin: 'both', autocomplete: 'off', value: c.defaultVariables, bind: { name: A.setField, args: { path: ['defaultVariables'] } }, instance: 'CharConfig/defaultVariables' }, ctx)}`)
    parts.push(html`<span class="text-textcolor mt-2">${language.translatorNote} ${await Help({ key: 'translatorNote' }, ctx)}</span> ${await TextAreaInput({ margin: 'both', autocomplete: 'off', value: c.translatorNote, bind: { name: A.setField, args: { path: ['translatorNote'] } }, instance: 'CharConfig/translatorNote' }, ctx)}`)
    parts.push(html`<span class="text-textcolor mt-2">${language.customPromptTemplateToggle} ${await Help({ key: 'customPromptTemplateToggle' }, ctx)}</span> ${await TextAreaInput({ margin: 'both', autocomplete: 'off', value: c.customModuleToggle, bind: { name: A.setField, args: { path: ['customModuleToggle'] } }, instance: 'CharConfig/customModuleToggle' }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.creator}</span> ${await TextInput({ size: 'sm', autocomplete: 'off', value: c.additionalData?.creator, bind: { name: A.setField, args: { path: ['additionalData', 'creator'] } } }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.CharVersion}</span> ${await TextInput({ size: 'sm', value: c.additionalData?.character_version, bind: { name: A.setField, args: { path: ['additionalData', 'character_version'] } } }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.nickname} ${await Help({ key: 'nickname' }, ctx)}</span> ${await TextInput({ size: 'sm', value: c.nickname, bind: { name: A.setField, args: { path: ['nickname'] } } }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.depthPrompt}</span> <div class="flex justify-center items-center">${await NumberInput({ size: 'sm', value: c.depth_prompt?.depth, bind: { name: A.setField, args: { path: ['depth_prompt', 'depth'] } }, className: 'w-12' }, ctx)} ${await TextInput({ size: 'sm', value: c.depth_prompt?.prompt, bind: { name: A.setField, args: { path: ['depth_prompt', 'prompt'] } }, className: 'flex-1' }, ctx)}</div>`)

    // 원본 1169-1221행 (altGreet)
    const greetRows: Html[] = []
    if (c.alternateGreetings.length === 0) {
        greetRows.push(html`<tr><td colspan="3" class="${SCOPE}">${language.noData}</td></tr>`)
    } else {
        for (let i = 0; i < c.alternateGreetings.length; i++) {
            greetRows.push(html`<tr><td class="font-medium truncate ${SCOPE}">${await TextAreaInput({ highlight: true, value: c.alternateGreetings[i], bind: { name: A.setField, args: { path: ['alternateGreetings', i] } }, placeholder: '...', fullwidth: true, instance: `CharConfig/altGreet/${i}` }, ctx)}</td><th class="font-medium cursor-pointer w-8"><div class="flex flex-col items-center"><button class="hover:text-blue-500 p-1"${act({ name: A.moveAlternateGreetingUp, args: { index: i } })}${attr('disabled', i === 0, true)}>${icon('ArrowUp', { size: 16 })}</button><button class="hover:text-blue-500 p-1"${act({ name: A.moveAlternateGreetingDown, args: { index: i } })}${attr('disabled', i === c.alternateGreetings.length - 1, true)}>${icon('ArrowDown', { size: 16 })}</button><button class="hover:text-red-500 p-1"${act({ name: A.removeAlternateGreeting, args: { index: i } })}>${icon('TrashIcon', { size: 16 })}</button></div></th></tr>`)
        }
    }
    parts.push(html`<span class="text-textcolor mt-2">${language.altGreet}</span> <div class="w-full max-w-full border border-selected rounded-md p-2"><table${classAttr('contain w-full max-w-full tabler mt-2 ' + SCOPE)}><tbody><tr><th class="font-medium">${language.value}</th><th class="font-medium cursor-pointer w-8"><button class="hover:text-green-500"${act({ name: A.addAlternateGreeting })}>${icon('PlusIcon')}</button></th></tr>${greetRows}</tbody></table></div>`)

    // 원본 1223-1239행
    parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: c.lowLevelAccess, bind: { name: A.setField, args: { path: ['lowLevelAccess'] } }, name: language.lowLevelAccess }, ctx)}<span> ${await Help({ key: 'lowLevelAccess', name: language.lowLevelAccess }, ctx)}</span></div>`)
    parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: c.hideChatIcon, bind: { name: A.setField, args: { path: ['hideChatIcon'] } }, name: language.hideChatIcon }, ctx)}</div>`)
    parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: c.utilityBot, bind: { name: A.setField, args: { path: ['utilityBot'] } }, name: language.utilityBot }, ctx)}<span> ${await Help({ key: 'utilityBot', name: language.utilityBot }, ctx)}</span></div>`)
    parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: c.escapeOutput, bind: { name: A.setField, args: { path: ['escapeOutput'] } }, name: language.escapeOutput }, ctx)}</div>`)

    // 원본 1255-1263행 (HypaV3). HypaV2(1242-1254)와 SupaMemory(1266)는 제외 기능이라 그리지 않는다.
    if (db.hypaV3) {
        parts.push(await Button({ onclick: { name: A.openHypaV3Modal }, className: 'mt-4', children: html`${language.hypaMemoryV3Modal}` }, ctx))
    }

    // 원본 1269-1289행
    parts.push(await Button({ onclick: { name: A.applyModule }, className: 'mt-4', children: html`${language.applyModule}` }, ctx))
    parts.push(await Button({ onclick: { name: A.convertToModule }, className: 'mt-4', children: html`${language.convertToModule}` }, ctx))

    return spaced(parts)
}

// 원본 1290-1300행. SupaMemory 글칸(1291-1294)은 제외 기능이라 그리지 않는다.
async function groupBranch(ctx: ViewContext, char: groupChat): Promise<Html> {
    const language = ctx.language
    return html`<div class="flex items-center mt-4">${await CheckInput({ check: char.lowLevelAccess, bind: { name: A.setField, args: { path: ['lowLevelAccess'] } }, name: language.lowLevelAccess }, ctx)}<span> ${await Help({ key: 'lowLevelAccess', name: language.lowLevelAccess }, ctx)}</span></div>`
}
