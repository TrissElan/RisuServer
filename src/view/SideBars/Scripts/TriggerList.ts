// 원본: reference/src/lib/SideBars/Scripts/TriggerList.svelte
//
// 트리거 목록의 머리 줄(V1/V2/Lua 전환 단추)과, 고른 형식의 편집 화면을 그린다. 동작은 src/app/actions/SideBars/Scripts/TriggerListActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - props: value(트리거 배열), lowLevelAble. 원본의 value 는 부모(ModuleMenu, CharConfig)가 bind:value 로 묶은 DB 의 배열이다.
//   서버판은 영역을 그릴 때 locator 로 DB 에서 다시 읽는다(동작이 DB 를 고친 뒤 낡은 prop 을 쓰지 않는다). DB 에 그 자리가 없으면 받은 value 로 그린다.
// - 원본의 $derived v1Enabled 는 그 자리에서 계산한다.
// - 원본의 {#await loadTriggerV1List() then TriggerV1List} 는 서버가 기다렸다가 그린다. TriggerV1List 는 이미 옮겨졌다.
//   TriggerV2List 는 옮겨진 화면 함수를 그대로 쓴다(서버만 쓰는 prop 으로 바꿔 끼울 수 있다).
// - 원본의 <style> 블록이 없다(범위 class 없음).
// - Lua 도움말 단추의 openURL 은 브라우저 일이라 요소의 data-client="open-url" 이다(서버 동작 없음).
import { TRIGGER_LIST_ACTION as A, resolveTriggerList } from '../../../app/actions/SideBars/Scripts/TriggerListActions'
import type { TriggerListLocator } from '../../../app/actions/SideBars/Scripts/TriggerListActions'
import type { triggerscript } from '../../../domain/script'
import { act, classAttr, html } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Button } from '../../UI/GUI/Button'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TriggerV1List } from './TriggerV1List'
import { TriggerV2List } from './TriggerV2List'

// 원본: reference/src/ts/characterCards.ts:26-32 (hubURL). Node 서버판은 '/hub-proxy' 이다.
const HUB_URL = '/hub-proxy'

// 자식 목록(TriggerV2List)을 바꿔 끼우는 자리. 원본 prop 이 아니다.
export type TriggerListChild = (props: { value: triggerscript[], lowLevelAble: boolean, locator: TriggerListLocator }, ctx: ViewContext) => Promise<Html>

const defaultTriggerV2List: TriggerListChild = (props, ctx) => TriggerV2List(props, ctx)

export interface TriggerListProps {
    value?: triggerscript[]
    lowLevelAble?: boolean
    // 서버만 쓰는 값: 이 트리거 배열이 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)
    locator: TriggerListLocator
    // 서버만 쓰는 prop: 아직 옮겨지지 않은 자식 목록(시험이 바꿔 끼운다)
    triggerV2List?: TriggerListChild
}

export const TriggerList: Component<TriggerListProps> = async (props, ctx) => {
    const language = ctx.language
    const db = ctx.getDatabase()
    const value = resolveTriggerList(db, props.locator) ?? props.value ?? []
    const lowLevelAble = props.lowLevelAble ?? false
    const args = { locator: props.locator }
    const codeType = value[0]?.effect?.[0]?.type
    const v1Enabled = codeType !== 'triggercode' && codeType !== 'triggerlua' && codeType !== 'v2Header'
    const showV1 = v1Enabled || (db?.showDeprecatedTriggerV1 ?? false)

    // 단추 줄(원본 23-84행)
    const v1Button = showV1
        ? html`<button${classAttr('bg-bgcolor py-1 rounded-md text-sm px-2', { 'ring-1': v1Enabled })}${act({ name: A.switchV1, args, stop: true })}>V1</button>`
        : ''
    const buttons = html`<div class="flex items-start mt-2 gap-2">${v1Button}<button${classAttr('bg-bgcolor py-1 rounded-md text-sm px-2', { 'ring-1': codeType === 'v2Header' })}${act({ name: A.switchV2, args, stop: true })}>V2</button><button${classAttr('bg-bgcolor py-1 rounded-md text-sm px-2', { 'ring-1': codeType === 'triggerlua' })}${act({ name: A.switchLua, args, stop: true })}>Lua</button></div>`

    // V1 경고(원본 85-87행)
    const warning = v1Enabled ? html`<span class="text-draculared">${language.triggerV1Warning}</span>` : ''

    // 아래 화면(원본 88-99행)
    let body: Html
    if (codeType === 'triggerlua') {
        const code = (value[0].effect[0] as { code: string }).code
        body = html`${await TextAreaInput({ margin: 'both', autocomplete: 'off', value: code, bind: { name: A.setLuaCode, args }, popupLanguage: 'lua' }, ctx)}${await Button({ onclick: { name: '', client: 'open-url', clientArg: HUB_URL + '/redirect/docs/lua' }, children: html`${language.helpBlock}` }, ctx)}`
    } else if (codeType === 'v2Header') {
        body = await (props.triggerV2List ?? defaultTriggerV2List)({ value, lowLevelAble, locator: props.locator }, ctx)
    } else {
        body = await TriggerV1List({ value, lowLevelAble, locator: props.locator }, ctx)
    }

    return html`${buttons}${warning}${body}`
}
