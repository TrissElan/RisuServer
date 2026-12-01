// 원본: reference/src/lib/SideBars/CustomSidebar.svelte
//
// 사용자가 고른 사이드바 항목(모델·프리셋·로드아웃·페르소나·설정)을 차례로 그린다. props 가 없고 DB 와 세션 스토어를 읽는다.
// 원본의 configPage·search $state(14-15행)는 화면에 나오는 것이 없어 옮기지 않았다.
// bindedPersona·personaName 은 원본의 $derived 이다. bindedPersona 는 checkPersonaBinded(원본 util.ts:110-124)로 구한다.
// 원본 핸들러 → 동작은 src/app/actions/SideBars/CustomSidebarActions.ts 머리 주석에 있다.
// ModelList·SettingRenderer 는 한 화면에 여럿일 수 있어 서버만 쓰는 instance 에 항목 id 를 준다(영역 id 가 겹치지 않게).
import { CUSTOM_SIDEBAR, CUSTOM_SIDEBAR_ACTION } from '../../app/actions/SideBars/CustomSidebarActions'
import { createSettingCatalog } from '../../app/setting/catalog'
import { checkPersonaBinded } from '../../domain/userName'
import { act, classAttr, dep, html, icon, regionId, when } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { SettingRenderer } from '../Setting/SettingRenderer'
import { Button } from '../UI/GUI/Button'
import { ModelList } from '../UI/ModelList'

export const CustomSidebar: Component = async (_props, ctx) => {
    return ctx.region(regionId(CUSTOM_SIDEBAR), [
        dep.db,
        dep.session('selectedCharID'),
        dep.session('openPresetList'),
        dep.session('openPersonaList'),
        dep.session('loadoutModalStore'),
    ], (c) => renderCustomSidebar(c))
}

async function renderCustomSidebar(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()
    if (!db) {
        return html``
    }
    const language = ctx.language
    const selectedCharID = ctx.stores.selectedCharID.get()
    const bindedPersona = checkPersonaBinded(db, selectedCharID)
    const personaName = bindedPersona ? bindedPersona.name : db.username
    const catalog = createSettingCatalog(language)
    const parts: Html[] = []
    for (const item of db.customSidebarItems) {
        if (item.type === 'model') {
            // 원본 36행: <ModelList bind:value={DBState.db.aiModel} noMargin />
            parts.push(await ModelList({ value: db.aiModel, bind: { name: CUSTOM_SIDEBAR_ACTION.setAiModel }, noMargin: true, instance: item.id }, ctx))
        } else if (item.type === 'preset') {
            // 원본 37-44행
            const presetName = db.botPresets?.[db.botPresetsId]?.name || language.presets
            parts.push(await Button({ onclick: { name: CUSTOM_SIDEBAR_ACTION.togglePresetList }, children: html`${presetName}` }, ctx))
        } else if (item.type === 'loadout') {
            // 원본 45-48행
            parts.push(await Button({ onclick: { name: CUSTOM_SIDEBAR_ACTION.toggleLoadoutModal }, children: html`${db.lastLoadedLoadoutName || language.loadouts}` }, ctx))
        } else if (item.type === 'persona') {
            // 원본 49-82행
            const pin = html`<button${classAttr({ 'ml-2': true, 'text-textcolor2': !bindedPersona, 'text-textcolor': bindedPersona })}${act({ name: CUSTOM_SIDEBAR_ACTION.togglePersonaBind, stop: true })}>${icon('PinIcon', { size: 20 })}</button>`
            const children = html`<div class="flex-1 flex-col flex text-left"><span>${personaName}</span>${when(bindedPersona?.note, () => html`<span class="text-xs text-textcolor2">${bindedPersona?.note}</span>`)}</div>${pin}`
            parts.push(await Button({ className: 'flex', onclick: { name: CUSTOM_SIDEBAR_ACTION.togglePersonaList }, children }, ctx))
        } else if (item.type === 'setting') {
            // 원본 83-86행: getFullSettingsData().find(s => s.id === item.subType)
            const found = catalog.getFullSettingsData().find((s) => s.id === item.subType)
            if (!found) {
                // 원본은 찾지 못하면 SettingRenderer 가 undefined 항목을 그리다 던진다. 서버판은 같은 자리에서 던진다.
                throw new Error(`설정 항목을 찾지 못했다: ${item.subType}`)
            }
            parts.push(await SettingRenderer({ items: [found], instance: item.id }, ctx))
        }
    }
    return html`<div class="rounded-sm flex flex-col w-full gap-2">${parts}</div>`
}
