// 원본: reference/src/lib/SideBars/Scripts/TriggerV2List.svelte
//
// 트리거 V2 목록. 닫힌 상태(원본 2307-2320행: Edit 단추)와 열린 상태(원본 2325-2978행: Portal·겹침·문맥 메뉴·목록·분류)를 그린다.
// 편집 칸(원본 2979-4154행)은 editMode.ts 가 그린다(menuMode 2·3).
//
// 옮긴 방식
// - props: value(트리거 배열), lowLevelAble. 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 배열이다.
//   서버판은 영역을 그릴 때 locator 로 DB 에서 다시 읽는다(동작이 DB 를 고친 뒤 낡은 prop 을 쓰지 않는다). DB 에 그 자리가 없으면 받은 value 로 그린다.
// - 원본의 지역 상태(selectedIndex, menuMode ...)는 세션의 지역 상태에 목록 식별자별로 담는다(TriggerV2List/state.ts). 화면은 그 값을 읽기만 한다.
// - 원본의 $effect(341-350: value 가 비면 기본 트리거, 353-451: 고른 순번 맞추기)는 화면이 아니라 동작이 한다(TriggerV2ListActions 의 ensureDefaultTrigger·syncSelection).
// - 원본의 isMobileScreen(window.innerWidth < 768)은 ctx.clientInfo.screenWidth 로 계산한다.
// - <style> 블록이 없다(범위 class 없음).
//
// 조각: open.ts(겹침·문맥 메뉴·컨테이너·방향키 입력), listMode.ts(menuMode 0), categoryMode.ts(menuMode 1), editMode.ts(menuMode 2·3),
// dragScroll.ts(끌기·스크롤), guideLines.ts(안내선), shared.ts(option 그리기·수 바꾸기).
import { TRIGGER_V2_LIST, TRIGGER_V2_LIST_ACTION } from '../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import { resolveTriggerV2List, triggerV2ListInstance, triggerV2ListLocalState } from '../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { TriggerV2ListLocator } from '../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { triggerscript } from '../../../domain/script'
import { act, dep, EMPTY, html, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Button } from '../../UI/GUI/Button'
import { renderOpen } from './TriggerV2List/open'

export interface TriggerV2ListProps {
    value?: triggerscript[]
    lowLevelAble?: boolean
    // 서버만 쓰는 값: 이 배열이 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)
    locator: TriggerV2ListLocator
}

export const TriggerV2List: Component<TriggerV2ListProps> = async (props, ctx) => {
    return ctx.region(regionId(TRIGGER_V2_LIST, triggerV2ListInstance(props.locator)), [dep.db, dep.local(TRIGGER_V2_LIST), dep.clientInfo], (c) => renderTriggerV2List(props, c))
}

async function renderTriggerV2List(props: TriggerV2ListProps, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const value = resolveTriggerV2List(ctx.getDatabase(), props.locator) ?? props.value ?? []
    const state = triggerV2ListLocalState(ctx.local, props.locator)
    const lowLevelAble = props.lowLevelAble ?? false
    const isMobile = ctx.clientInfo.screenWidth < 768

    // 원본 2307-2320행: 닫힌 상태의 머리 줄(Edit 단추). selectedIndex > 0 이면 Portal(2325-2978)이 더 그려진다.
    const editButton = await Button({
        onclick: { name: TRIGGER_V2_LIST_ACTION.open, args: { locator: props.locator, lowLevelAble }, stop: true },
        children: html`${language.edit}`,
    }, ctx)
    // 원본 2275, 2301행: window keydown(handleKeydown)을 컴포넌트가 살아 있는 동안 문서에 건다.
    // 여기서는 Escape 만 받는다. 방향키·Ctrl+C·Ctrl+V 는 목록이 열렸을 때 open.ts 의 겹침이, Delete 는 이펙트 목록(listMode.ts)이 받는다.
    // 기본 동작을 막는 조건이 키마다 달라 한 요소에 모을 수 없고, 같은 이벤트는 한 요소에 한 번만 달린다.
    const escapeAttr = state.selectedIndex > 0
        ? act({ name: TRIGGER_V2_LIST_ACTION.handleKeydown, event: 'dockeydown', args: { locator: props.locator, lowLevelAble }, keys: ['Escape'], fields: ['key', 'ctrlKey', 'shiftKey', 'altKey', 'metaKey'] })
        : EMPTY
    const closed = html`<div class="contain w-full max-w-full mt-2 flex flex-col border-selected border-1 bg-darkbg rounded-md"${escapeAttr}>${editButton}</div>`
    const open = state.selectedIndex > 0 ? await renderOpen(props.locator, value, state, lowLevelAble, isMobile, ctx) : EMPTY
    return html`${closed}${open}`
}
