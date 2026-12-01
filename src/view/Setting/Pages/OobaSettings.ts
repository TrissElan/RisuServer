// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte
//
// Ooba 설정 칸. 동작은 src/app/actions/Setting/Pages/Bot/OobaSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 옮긴 방식
// - 바깥 칸(Accordion)은 원본처럼 열렸을 때만 안쪽을 만든다(Accordion 의 지역 상태를 읽는다). 그래서 이 영역은 Accordion 의 지역 상태가 바뀌면 다시 그린다.
// - mode select 는 원본 svelte 의 bind:value 규칙(값이 undefined 이면 첫 option 으로 되써 넣기)을 따르지 않는다. 화면에는 첫 option 이 골라진 것으로 그린다(PromptDataItem 과 같다).
// - ChatFormatSettings(lib/Setting/Pages/ChatFormatSettings.svelte)는 옮겨져 있어 기본으로 그린다.
import { ACCORDION, accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import {
    OOBA_BOOL_FIELDS, OOBA_NUMBER_FIELDS, OOBA_PLAIN_TEXT_FIELDS, OOBA_SETTINGS, OOBA_SETTINGS_ACTION,
} from '../../../app/actions/Setting/Pages/Bot/OobaSettingsActions'
import { act, dep, EMPTY, html, icon, item, regionId } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { Accordion } from '../../UI/Accordion'
import { ChatFormatSettings } from './ChatFormatSettings'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { OptionalInput } from '../../UI/GUI/OptionalInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { TextInput } from '../../UI/GUI/TextInput'

export interface OobaSettingsProps {
    instructionMode?: boolean
    // 서버만 쓰는 prop: ChatFormatSettings 를 바꿔 끼울 자리(주지 않으면 진짜 ChatFormatSettings)
    chatFormatSettings?: (ctx: ViewContext) => Promise<Html>
}

const OUTER_INSTANCE = 'OobaSettings'
type OobaArgs = Record<string, string | number | boolean | null | undefined>

// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte
export const OobaSettings: Component<OobaSettingsProps> = async (props, ctx) => {
    return ctx.region(regionId(OOBA_SETTINGS), [dep.db, dep.local(ACCORDION)], (c) => renderOoba(props, c))
}

async function renderOoba({ instructionMode = false, chatFormatSettings }: OobaSettingsProps, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const db = ctx.getDatabase()!
    const args = db.reverseProxyOobaArgs as unknown as OobaArgs
    let children: Html = EMPTY
    if (accordionLocalState(ctx.local, instanceKey(OUTER_INSTANCE)).open.get()) {
        const field = (path: (string | number)[]): ActRef => ({ name: OOBA_SETTINGS_ACTION.setField, args: { path } })
        const optional = (name: string, mode: 'text' | 'number' | 'bool') => OptionalInput({
            marginBottom: true,
            value: args[name],
            bind: field(['reverseProxyOobaArgs', name]),
            ...(mode === 'number' ? { numberMode: true } : mode === 'bool' ? { boolMode: true } : {}),
        }, ctx)
        const row = async (name: string, mode: 'text' | 'number' | 'bool') => html`<span class="text-textcolor">${name}</span>${await optional(name, mode)}`
        const prefixRow = async (label: string, name: string) => html`<span class="text-textcolor">${label}</span>${await optional(name, 'text')}`

        // 원본 20-62행
        let head: Html
        if (instructionMode) {
            head = await (chatFormatSettings ?? defaultChatFormatSettings)(ctx)
        } else {
            const mode = args.mode
            const select = await SelectInput({
                className: 'mt-2 mb-4',
                value: (mode as string) ?? 'instruct',
                bind: field(['reverseProxyOobaArgs', 'mode']),
                children: html`${await OptionInput({ value: 'instruct', bound: mode === 'instruct', children: html`Instruct` }, ctx)}${await OptionInput({ value: 'chat', bound: mode === 'chat', children: html`Chat` }, ctx)}${await OptionInput({ value: 'chat-instruct', bound: mode === 'chat-instruct', children: html`Chat-Instruct` }, ctx)}`,
            }, ctx)
            const instruct = mode === 'instruct'
                ? html`${await prefixRow('user prefix', 'name1_instruct')}${await prefixRow('bot prefix', 'name2_instruct')}${await prefixRow('system prefix', 'context_instruct')}${await prefixRow('system message', 'system_message')}`
                : ''
            const chat = mode === 'chat' || mode === 'chat-instruct'
                ? html`${await prefixRow('user prefix', 'name1')}${await prefixRow('bot prefix', 'name2')}${await prefixRow('system prefix', 'context')}${await prefixRow('start message', 'greeting')}`
                : ''
            const chatInstruct = mode === 'chat-instruct' ? html`${await prefixRow('chat_instruct_command', 'chat_instruct_command')}` : ''
            head = html`<span class="text-textcolor">Ooba Mode</span>${select}${instruct}${chat}${chatInstruct}`
        }

        // 원본 63-117행: 글(tokenizer), 숫자들, 글(negative_prompt, custom_token_bans, grammar_string), 참거짓들. 원본의 줄 순서를 따른다.
        const numbers = await Promise.all(OOBA_NUMBER_FIELDS.map((name) => row(name, 'number')))
        const plains = await Promise.all(OOBA_PLAIN_TEXT_FIELDS.map((name) => row(name, 'text')))
        const bools = await Promise.all(OOBA_BOOL_FIELDS.map((name) => row(name, 'bool')))
        const tokenizer = plains[0]
        const [negativePrompt, customTokenBans, grammarString] = plains.slice(1)

        // 원본 120-160행
        let stop: Html = EMPTY
        if (instructionMode) {
            const toggle = await CheckInput({ check: !!db.localStopStrings, name: language.customStopWords, onChange: { name: OOBA_SETTINGS_ACTION.toggleStopStrings } }, ctx)
            let list: Html = EMPTY
            if (db.localStopStrings) {
                const rows = await Promise.all(db.localStopStrings.map(async (stopString, i) => html`<div class="flex w-full"${item(i)}><div class="grow">${await TextInput({
                    marginBottom: true, value: stopString, fullwidth: true, fullh: true, bind: field(['localStopStrings', i]),
                }, ctx)}</div><div><button class="font-medium flex justify-center items-center h-full cursor-pointer hover:text-green-500 w-full"${act({ name: OOBA_SETTINGS_ACTION.removeStopString, args: { index: i } })}>${icon('TrashIcon')}</button></div></div>`))
                list = html`<div class="flex flex-col p-2 rounded-sm border border-selected mt-2 gap-1"><div class="p-2"><button class="font-medium flex justify-center items-center h-full cursor-pointer hover:text-green-500 w-full"${act({ name: OOBA_SETTINGS_ACTION.addStopString })}>${icon('PlusIcon')}</button></div>${rows}</div>`
            }
            stop = html`<div class="flex items-center mt-4">${toggle}</div>${list}`
        }
        children = html`${head}${tokenizer}${numbers}${negativePrompt}${customTokenBans}${grammarString}${bools}${stop}`
    }
    return Accordion({ name: 'Ooba Settings', styled: true, instance: OUTER_INSTANCE, children }, ctx)
}

// 원본 ChatFormatSettings (lib/Setting/Pages/ChatFormatSettings.svelte)
function defaultChatFormatSettings(ctx: ViewContext): Promise<Html> {
    return ChatFormatSettings({}, ctx)
}
