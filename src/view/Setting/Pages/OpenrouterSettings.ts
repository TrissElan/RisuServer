// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte
//
// OpenRouter 설정 칸. 동작은 src/app/actions/Setting/Pages/Bot/OpenrouterSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 옮긴 방식
// - 원본 14행의 {#await getOpenRouterProviders()} 는 서버가 이 쪽이 열릴 때 받아 둔 목록(지역 상태 providers)을 그린다. 받는 중이면 원본의 pending 마크업(세 칸 모두 '불러오는 중')을 그린다.
//   pending 의 세 칸과 목록이 온 뒤의 세 칸은 원본에서 서로 다른 컴포넌트라 열림 상태가 이어지지 않는다. 서버판도 instance 를 다르게 준다.
// - 바깥 칸과 목록마다의 칸은 원본처럼 열렸을 때만 안쪽을 만든다(Accordion 의 지역 상태를 읽는다).
// - ChatFormatSettings(lib/Setting/Pages/ChatFormatSettings.svelte)는 옮겨져 있어 기본으로 그린다.
import { ACCORDION, accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import {
    OPENROUTER_PROVIDERS_KEY, OPENROUTER_PROVIDER_LISTS, OPENROUTER_SETTINGS, OPENROUTER_SETTINGS_ACTION, openrouterSettingsLocalState,
} from '../../../app/actions/Setting/Pages/Bot/OpenrouterSettingsActions'
import type { OpenrouterProviderListName } from '../../../app/actions/Setting/Pages/Bot/OpenrouterSettingsActions'
import { act, dep, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Accordion } from '../../UI/Accordion'
import { ChatFormatSettings } from './ChatFormatSettings'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { OpenrouterProviderList } from '../../UI/OpenrouterProviderList'

const OUTER_INSTANCE = 'OpenrouterSettings'

// 칸 이름(원본 25-27, 36-37, 52-53, 68-69행의 name, help)
const LIST_ACCORDIONS = {
    order: { name: 'openRouterProviderOrder', help: 'openRouterProviderOrder' },
    only: { name: 'openRouterProviderOnly', help: 'openRouterProviderOnly' },
    ignore: { name: 'openRouterProviderIgnore', help: 'openRouterProviderIgnore' },
} as const

function isOpen(ctx: ViewContext, instance: string): boolean {
    return accordionLocalState(ctx.local, instanceKey(instance)).open.get()
}

export interface OpenrouterSettingsProps {
    // 서버만 쓰는 prop: ChatFormatSettings 를 바꿔 끼울 자리(주지 않으면 진짜 ChatFormatSettings)
    chatFormatSettings?: (ctx: ViewContext) => Promise<Html>
}

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte
export const OpenrouterSettings: Component<OpenrouterSettingsProps> = async (props, ctx) => {
    return ctx.region(regionId(OPENROUTER_SETTINGS), [dep.db, dep.local(ACCORDION), dep.local(OPENROUTER_SETTINGS)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const slot = openrouterSettingsLocalState(c.local).providers.get()
        const providers = slot && slot.key === OPENROUTER_PROVIDERS_KEY && slot.status === 'done' ? slot.data : null

        const field = (path: (string | number)[]) => ({ name: OPENROUTER_SETTINGS_ACTION.setField, args: { path } })
        const outerOpen = isOpen(c, OUTER_INSTANCE)
        let children: Html = EMPTY
        if (outerOpen) {
            const [fallback, middleOut, instruct] = await Promise.all([
                CheckInput({ check: db.openrouterFallback, name: language.openRouterFallback, bind: field(['openrouterFallback']) }, c),
                CheckInput({ check: db.openrouterMiddleOut, name: language.openRouterMiddleOut, bind: field(['openrouterMiddleOut']) }, c),
                CheckInput({ check: db.useInstructPrompt, name: language.useInstructPrompt, bind: field(['useInstructPrompt']) }, c),
            ])
            const lang = language as unknown as Record<string, string>
            const lists = await Promise.all(OPENROUTER_PROVIDER_LISTS.map(async (list: OpenrouterProviderListName) => {
                const def = LIST_ACCORDIONS[list]
                if (!providers) {
                    // 원본 14-23행 {#await} 의 pending
                    return Accordion({ name: lang[def.name], help: def.help, styled: true, instance: `${OUTER_INSTANCE}/${list}/loading`, children: html`<p>${language.loading}...</p>` }, c)
                }
                const instance = `${OUTER_INSTANCE}/${list}`
                let inner: Html = EMPTY
                if (isOpen(c, instance)) {
                    const rows = await Promise.all((db.openrouterProvider[list] ?? []).map(async (value, i) => html`<span class="text-textcolor mt-4">${language.provider} ${i + 1}</span>${await OpenrouterProviderList({
                        value, options: providers, bind: field(['openrouterProvider', list, i]), instance: `${instance}/${i}`,
                    }, c)}`))
                    inner = html`${rows}<div class="flex gap-2"><button class="bg-selected text-textcolor p-2 rounded-md"${act({ name: OPENROUTER_SETTINGS_ACTION.addProvider, args: { list } })}>${icon('PlusIcon')}</button><button class="bg-red-500 text-white p-2 rounded-md"${act({ name: OPENROUTER_SETTINGS_ACTION.removeProvider, args: { list } })}>${icon('TrashIcon')}</button></div>`
                }
                return Accordion({ name: lang[def.name], help: def.help, styled: true, instance, children: inner }, c)
            }))
            const chatFormat = db.useInstructPrompt ? await (props.chatFormatSettings ?? defaultChatFormatSettings)(c) : EMPTY
            children = html`<div class="flex items-center mb-4">${fallback}</div><div class="flex items-center mb-4">${middleOut}</div><div class="flex items-center mb-4">${instruct}</div>${lists}${chatFormat}`
        }
        return Accordion({ name: `OpenRouter ${language.settings}`, styled: true, instance: OUTER_INSTANCE, children }, c)
    })
}


// 원본 ChatFormatSettings (lib/Setting/Pages/ChatFormatSettings.svelte)
function defaultChatFormatSettings(ctx: ViewContext): Promise<Html> {
    return ChatFormatSettings({}, ctx)
}
