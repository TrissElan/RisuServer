// TriggerV2List 의 분류 모드(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2897-2978행).
//
// 왼쪽: 돌아가기 단추, 쓸 수 있는 분류 목록(데스크톱) 또는 분류 select(모바일), 'Deprecated 보이기' 체크.
// 오른쪽: 고른 분류의 효과 종류 목록(Deprecated 는 흐리게 + '(Deprecated)').
//
// 효과 종류를 누르면 원본은 편집 칸(menuMode 2)으로 간다. selectEffectType 동작이 그 전이를 맡는다.
import { TRIGGER_V2_LIST_ACTION as A } from '../../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import { effectCategories, getAvailableCategories, getFilteredTriggers } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/defaultEditType'
import type { TriggerV2ListLocator, TriggerV2ListState } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { triggerscript } from '../../../../domain/script'
import { act, classAttr, html, icon } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { CheckInput } from '../../../UI/GUI/CheckInput'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { options } from './shared'

export async function renderCategoryMode(
    locator: TriggerV2ListLocator,
    value: triggerscript[],
    state: TriggerV2ListState,
    lowLevelAble: boolean,
    ctx: ViewContext,
): Promise<Html> {
    const language = ctx.language
    // 분류·효과 종류·Deprecated 토글·모바일 분류 select 는 모두 lowLevelAble 로 허용 목록을 계산한다(원본 컴포넌트 prop).
    const args = { locator, lowLevelAble }
    const db = ctx.getDatabase()
    const showDeprecated = db?.showDeprecatedTriggerV2 ?? false
    const available = getAvailableCategories({ showDeprecatedTriggerV2: showDeprecated }, value, state.selectedIndex, lowLevelAble)
    const filtered = getFilteredTriggers({ showDeprecatedTriggerV2: showDeprecated }, value, state.selectedIndex, lowLevelAble, state.selectedCategory)
    const categoryLabel = (category: string) => (language.triggerCategories as Record<string, string>)[category] || category

    const backButton = html`<button class="border-t-darkborderc text-start text-textcolor2 hover:text-textcolor"${act({ name: A.backFromCategories, args })}>${icon('ArrowLeftIcon')}</button>`
    const mobileTitle = html`<h3 class="ml-4 text-lg font-medium text-textcolor md:hidden">${categoryLabel(state.selectedCategory)}</h3>`

    const categoryButtons: Html[] = []
    for (const category of available) {
        categoryButtons.push(html`<button${classAttr('w-full p-3 text-left hover:bg-selected hover:text-textcolor transition-colors', {
            'bg-selected': state.selectedCategory === category,
            'text-textcolor': state.selectedCategory === category,
            'text-textcolor2': state.selectedCategory !== category,
        })}${act({ name: A.selectCategory, args: { ...args, category } })}>${categoryLabel(category)}${category === 'Deprecated' ? html` <span class="text-xs opacity-60 ml-1">(Deprecated)</span>` : ''}</button>`)
    }
    const categoryList = html`<div class="hidden md:flex md:flex-1 md:flex-col md:overflow-y-auto">${categoryButtons}</div>`

    const mobileSelect = await SelectInput({
        value: state.selectedCategory,
        bind: { name: A.setSelectedCategory, args },
        children: await options(available.map((category) => [category, categoryLabel(category)]), state.selectedCategory, ctx),
    }, ctx)
    const mobileSelectBox = html`<div class="p-4 border-b border-darkborderc md:hidden">${mobileSelect}</div>`

    const deprecatedCheck = await CheckInput({
        check: showDeprecated,
        bind: { name: A.setShowDeprecatedTriggerV2, args },
        name: language.showDeprecatedTriggerV2,
        grayText: true,
    }, ctx)
    const deprecatedBox = html`<div class="hidden md:block p-4 border-t border-darkborderc"><div class="text-textcolor2 text-xs">${deprecatedCheck}</div></div>`
    const deprecatedBoxMobile = html`<div class="md:hidden p-4 border-t border-darkborderc"><div class="text-textcolor2 text-xs">${deprecatedCheck}</div></div>`

    const leftColumn = html`<div class="w-full md:w-48 border-b md:border-b-0 md:border-r border-darkborderc flex flex-col"><div class="p-4 border-b border-darkborderc flex items-center min-h-16">${backButton}${mobileTitle}</div>${categoryList}${mobileSelectBox}${deprecatedBox}</div>`

    const typeButtons: Html[] = []
    for (const type of filtered) {
        const deprecated = effectCategories.Deprecated.includes(type)
        typeButtons.push(html`<button${classAttr('w-full p-3 text-left hover:bg-selected transition-colors text-textcolor2 hover:text-textcolor', { 'opacity-60': deprecated })}${act({ name: A.selectEffectType, args: { ...args, type }, stop: true })}><div>${(language.triggerDesc as Record<string, string>)[type]}${deprecated ? html` <span class="text-xs opacity-60 ml-1">(Deprecated)</span>` : ''}</div></button>`)
    }
    const typeList = html`<div class="flex-1 overflow-y-auto">${typeButtons}</div>`

    const rightColumn = html`<div class="flex-1 flex flex-col overflow-y-auto"><div class="hidden md:flex p-4 border-b border-darkborderc items-center min-h-16"><h3 class="text-lg font-medium text-textcolor">${categoryLabel(state.selectedCategory)}</h3></div>${typeList}${deprecatedBoxMobile}</div>`

    return html`<div class="flex-1 bg-darkbg flex flex-col md:flex-row overflow-y-auto md:overflow-y-visible">${leftColumn}${rightColumn}</div>`
}
