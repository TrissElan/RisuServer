// 원본: reference/src/lib/SideBars/Toggles.svelte
//
// 프롬프트 토글 목록. 원본의 지역 상태 charToggle($state)은 DB 의 customModuleToggle 을 비추는 값이고,
// $effect 가 DB 값이 바뀌면 맞춘다. 서버판은 그 값을 DB 에서 바로 읽는다(효과가 돈 뒤의 값과 같다).
// 원본 핸들러 → 동작은 src/app/actions/SideBars/TogglesActions.ts 머리 주석에 있다.
//
// 옮긴 방식
// - chara 는 원본의 $bindable prop 이다. 서버판은 값으로 받고, bind:check={chara.supaMemory} 는
//   DB 의 그 캐릭터(같은 객체)를 고치는 동작(setSupaMemory)으로 옮긴다. 대상 번호는 db.characters 에서 찾는다.
// - getModuleToggles() 는 src/domain 의 createModuleSelector·collectModuleToggles 로 같은 값을 만든다.
// - 전역 채팅 변수 읽기는 src/engine/cbs/chatVar 의 getGlobalChatVar·isLocallyHandledGlobalChatVar 를 쓴다.
// - 원본의 <style> 블록이 없다(원본 확인). 범위 class 도 없다.
// - 제외하는 기능(AGENTS.md '제외하는 기능' > HypaV3를 뺀 기억 방식 전부): SupaMemory·Hanurai·HypaMemory 의
//   기억 토글은 그리지 않는다. HypaV3 만 남긴다. 원본 192, 207행의 조건 가운데 hypaV3 만 남긴다.
import { TOGGLES_ACTION } from '../../app/actions/SideBars/TogglesActions'
import type { character, groupChat } from '../../domain/character'
import { collectModuleToggles } from '../../domain/moduleCollect'
import { createModuleSelector } from '../../domain/moduleSelection'
import type { PromptItem } from '../../domain/prompt'
import { checkPersonaBinded } from '../../domain/userName'
import { getCurrentChat, getGlobalChatVar, isLocallyHandledGlobalChatVar } from '../../engine/cbs/chatVar'
import { parseToggleSyntax } from '../../shared/keyValue'
import type { sidebarToggle, sidebarToggleGroup } from '../../shared/keyValue'
import { act, classAttr, EMPTY, html } from '../core'
import type { Component, Html } from '../core'
import { Accordion } from '../UI/Accordion'
import { CheckInput } from '../UI/GUI/CheckInput'
import { OptionInput } from '../UI/GUI/OptionInput'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'
import { TextInput } from '../UI/GUI/TextInput'
import { CustomSidebar } from './CustomSidebar'

export interface TogglesProps {
    chara?: character | groupChat
    noContainer?: boolean
}

const JAILBREAK_TOGGLE_TOKEN = '{{jbtoggled}}'

// 원본 25-27행
function usesJailbreakToggle(value?: string): boolean {
    return typeof value === 'string' && value.includes(JAILBREAK_TOGGLE_TOKEN)
}

// 원본 28-46행
function templateUsesJailbreakToggle(template: PromptItem[]): boolean {
    return template.some((item) => {
        if (item.type === 'jailbreak') {
            return true
        }
        if ('text' in item && usesJailbreakToggle(item.text)) {
            return true
        }
        if ('innerFormat' in item && usesJailbreakToggle(item.innerFormat)) {
            return true
        }
        if ('defaultText' in item && usesJailbreakToggle(item.defaultText)) {
            return true
        }
        return false
    })
}

export const Toggles: Component<TogglesProps> = async (props, ctx) => {
    const { chara, noContainer = false } = props
    const db = ctx.getDatabase()
    if (!db) {
        return EMPTY
    }
    const selectedCharID = ctx.stores.selectedCharID.get()
    const mobile = ctx.stores.MobileGUI.get()
    const language = ctx.language

    // 원본 48-54행
    const hasJailbreakPrompt = (() => {
        const template = db.promptTemplate
        if (!template) {
            return (db.jailbreak ?? '').trim().length > 0
        }
        return templateUsesJailbreakToggle(template)
    })()

    // 원본 62-68행: charToggle 은 DB 의 customModuleToggle 을 비추는 값이다. 효과가 돈 뒤의 값과 같으므로 DB 에서 바로 읽는다.
    const charToggle = (db.characters?.[selectedCharID] as { customModuleToggle?: string } | undefined)?.customModuleToggle

    // 원본 70-92행
    const moduleToggles = (() => {
        const character = db.characters?.[selectedCharID]
        const currentChat = character?.chats?.[character.chatPage]
        const persona = checkPersonaBinded(db, selectedCharID)
        const modules = createModuleSelector().getModules({ db, currentChat, character, persona })
        return collectModuleToggles(modules)
    })()
    const ungrouped = parseToggleSyntax(db.customPromptTemplateToggle + '\n' + moduleToggles + '\n' + charToggle)
    let groupOpen = false
    const groupedToggles = ungrouped.reduce<sidebarToggle[]>((acc, toggle) => {
        if (toggle.type === 'group') {
            groupOpen = true
            acc.push(toggle)
        } else if (toggle.type === 'groupEnd') {
            groupOpen = false
        } else if (groupOpen) {
            (acc.at(-1) as sidebarToggleGroup).children.push(toggle)
        } else {
            acc.push(toggle)
        }
        return acc
    }, [])

    // 원본 94-100행
    const getGlobalChatVarNH = (key: string): string => {
        const value = getGlobalChatVar({ db, selectedCharID }, key)
        return value === 'null' ? '' : value
    }

    // 원본 103-111행
    const localToggle = (toggle: sidebarToggle): Html => {
        if (isLocallyHandledGlobalChatVar({ db, selectedCharID }, `toggle_${toggle.key}`)) {
            return html`<button${act({ name: TOGGLES_ACTION.removeLocalToggle, args: { key: String(toggle.key) } })}>📌</button>`
        }
        return EMPTY
    }

    // 원본 113-115행
    const getToggleDisplayName = (toggle: sidebarToggle): Html => html`${toggle.value}${localToggle(toggle)}`

    // 원본 117-179행
    const renderToggles = async (items: sidebarToggle[], reverse: boolean, path: string): Promise<Html> => {
        const parts: Html[] = []
        for (let index = 0; index < items.length; index++) {
            const toggle = items[index]
            if (toggle.type === 'group' && toggle.children.length > 0) {
                const children = await renderToggles(toggle.children, reverse, `${path}/${index}`)
                parts.push(html`<div class="w-full">${await Accordion({ styled: true, name: toggle.value, instance: `toggles-group:${path}/${index}`, children }, ctx)}</div>`)
            } else if (toggle.type === 'select') {
                const current = getGlobalChatVarNH(`toggle_${toggle.key}`)
                const options = html`${await Promise.all(toggle.options.map((option, i) => OptionInput({ value: i.toString(), bound: i.toString() === current, children: html`${option}` }, ctx)))}`
                const select = await SelectInput({ className: 'w-32', value: current, onchange: { name: TOGGLES_ACTION.setToggle, args: { key: toggle.key } }, children: options }, ctx)
                parts.push(html`<div${classAttr('w-full flex gap-2 mt-2 items-center', { 'justify-end': mobile })}><span>${getToggleDisplayName(toggle)}</span>${select}</div>`)
            } else if (toggle.type === 'text') {
                const input = await TextInput({ className: 'w-32', value: getGlobalChatVarNH(`toggle_${toggle.key}`), onchange: { name: TOGGLES_ACTION.setToggle, args: { key: toggle.key } } }, ctx)
                parts.push(html`<div${classAttr('w-full flex gap-2 mt-2 items-center', { 'justify-end': mobile })}><span>${getToggleDisplayName(toggle)}</span>${input}</div>`)
            } else if (toggle.type === 'textarea') {
                const area = await TextAreaInput({ className: 'w-32', height: '20', value: getGlobalChatVarNH(`toggle_${toggle.key}`), onchange: { name: TOGGLES_ACTION.setToggle, args: { key: toggle.key } }, instance: `toggle-${path}/${index}` }, ctx)
                parts.push(html`<div${classAttr('w-full flex gap-2 mt-2 items-start', { 'justify-end': mobile })}><span class="mt-1.5">${getToggleDisplayName(toggle)}</span>${area}</div>`)
            } else if (toggle.type === 'caption') {
                parts.push(html`<div class="w-full mt-1 text-xs text-textcolor2">${toggle.value}</div>`)
            } else if (toggle.type === 'divider') {
                const prev = items[index - 1]
                if (index === 0 || prev?.type !== 'divider' || prev?.value !== toggle.value) {
                    parts.push(html`<div${classAttr('w-full min-h-5 flex gap-2 mt-2 items-center', { 'justify-end': !reverse })}>${toggle.value ? html`<span class="shrink-0">${getToggleDisplayName(toggle)}</span>` : ''}<hr class="border-t border-darkborderc m-0 grow" /></div>`)
                }
            } else {
                const check = getGlobalChatVarNH(`toggle_${toggle.key}`) === '1'
                const input = await CheckInput({ check, reverse, name: toggle.value, onChange: { name: TOGGLES_ACTION.toggleCheck, args: { key: String(toggle.key) } }, children: localToggle(toggle) }, ctx)
                parts.push(html`<div${classAttr('w-full flex mt-2 items-center', { 'justify-end': mobile })}>${input}</div>`)
            }
        }
        return html`${parts}`
    }

    const customSidebar = await CustomSidebar({}, ctx)
    const charaIndex = chara ? db.characters.indexOf(chara) : -1

    // 원본 181-224행
    if (!noContainer && groupedToggles.length > 4) {
        const toggles = await renderToggles(groupedToggles, true, '')
        const jailbreak = hasJailbreakPrompt
            ? html`<div${classAttr('flex mt-2 items-center w-full', { 'justify-end': mobile })}>${await CheckInput({ check: db.jailbreakToggle, bind: { name: TOGGLES_ACTION.setJailbreakToggle }, name: language.jailbreakToggle, reverse: true }, ctx)}</div>`
            : EMPTY
        const memory = chara && db.hypaV3
            ? html`<div${classAttr('flex mt-2 items-center w-full', { 'justify-end': mobile })}>${await CheckInput({ check: chara.supaMemory, bind: { name: TOGGLES_ACTION.setSupaMemory, args: { index: charaIndex } }, name: language.ToggleHypaMemory, reverse: true }, ctx)}</div>`
            : EMPTY
        return html`<div class="h-48 border-darkborderc p-2 border rounded-sm flex flex-col items-start mt-2 overflow-y-auto">${customSidebar}${jailbreak}${toggles}${memory}</div>`
    }

    const toggles = await renderToggles(groupedToggles, false, '')
    const jailbreak = hasJailbreakPrompt
        ? html`<div class="flex mt-2 items-center">${await CheckInput({ check: db.jailbreakToggle, bind: { name: TOGGLES_ACTION.setJailbreakToggle }, name: language.jailbreakToggle }, ctx)}</div>`
        : EMPTY
    const memory = chara && db.hypaV3
        ? html`<div class="flex mt-2 items-center">${await CheckInput({ check: chara.supaMemory, bind: { name: TOGGLES_ACTION.setSupaMemory, args: { index: charaIndex } }, name: language.ToggleHypaMemory }, ctx)}</div>`
        : EMPTY
    const localVariables = chara
        ? html`<div${classAttr('flex mt-2 items-center w-full', { 'justify-end': mobile })}>${await CheckInput({ check: getCurrentChat({ db, selectedCharID })?.useLocallySetGlobalVariables, name: language.localToggles, onChange: { name: TOGGLES_ACTION.toggleLocalVariables } }, ctx)}</div>`
        : EMPTY
    return html`${customSidebar}${jailbreak}${toggles}${memory}${localVariables}`
}
