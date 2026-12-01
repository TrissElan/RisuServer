// 원본: reference/src/lib/SideBars/LoreBook/LoreBookSetting.svelte
//
// 로어북 설정(캐릭터·채팅·설정 탭, 로어 설정, 목록 도구)을 그리는 화면. 동작은 src/app/actions/SideBars/LoreBook/LoreBookSettingActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - 원본의 $state submenu 는 ctx.local 에 둔다. 탭을 바꾸면 그 지역 상태가 바뀌고 이 영역이 다시 그려진다.
// - 원본의 globalMode($bindable)는 값 prop 이다(이 컴포넌트는 값을 쓰지 않는다).
// - 원본의 isAllCharacterLoreAlwaysActive·isAllChatLoreAlwaysActive 는 그리는 자리에서 계산한다(동작 파일의 같은 이름 함수).
// - 원본의 <style> 블록이 없어 범위 class 가 없다.
// - 원본의 use:tooltip 은 쓰지 않는다(규약에 수단이 없다).
// - 영역 의존에 자식 목록(LoreBookList)의 지역 상태와, 항목의 입력 칸이 읽는 세션·공유 스토어를 넣는다. 그 목록은 스스로 영역을 만들지 않으므로, 그 지역 상태가 바뀌면 이 영역이 함께 다시 그려진다.
import {
    LOREBOOK_SETTING, LOREBOOK_SETTING_ACTION as A, isAllCharacterLoreAlwaysActive, isAllChatLoreAlwaysActive, loreBookSettingLocalState,
} from '../../../app/actions/SideBars/LoreBook/LoreBookSettingActions'
import { LOREBOOK_LIST } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import { act, classAttr, dep, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { LoreBookList } from './LoreBookList'

export interface LoreBookSettingProps {
    globalMode?: boolean
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookSetting.svelte
export const LoreBookSetting: Component<LoreBookSettingProps> = async (props, ctx) => {
    return ctx.region(regionId(LOREBOOK_SETTING), [
        dep.local(LOREBOOK_SETTING), dep.local(LOREBOOK_LIST), dep.db,
        dep.shared('textAreaSize'), dep.shared('textAreaTextSize'), dep.session('disableHighlight'),
    ], (c) => renderLoreBookSetting(props, c))
}

async function renderLoreBookSetting(props: LoreBookSettingProps, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const db = ctx.getDatabase()
    const globalMode = props.globalMode ?? false
    const submenu = loreBookSettingLocalState(ctx.local).submenu.get()
    const char = db?.characters[ctx.session.stores.selectedCharID.get()]

    // 탭(원본 55-73행)
    let tabs: Html = EMPTY
    if (!globalMode) {
        const tab = (index: number, cls: string, label: string) =>
            html`<button${act({ name: index === 0 ? A.showCharacter : index === 1 ? A.showChat : A.showSettings })}${classAttr(cls, { 'bg-selected': submenu === index })}><span>${label}</span></button>`
        tabs = html`<div class="flex w-full rounded-md border border-selected">${tab(0, 'p-2 flex-1', char?.type === 'group' ? language.group : language.character)}${tab(1, 'p2 flex-1 border-r border-l border-selected', language.Chat)}${tab(2, 'p-2 flex-1', language.settings)}</div>`
    }

    // 안내 글(원본 74-77행)
    let info: Html = EMPTY
    if (submenu !== 2 && !globalMode) {
        const infoText = submenu === 0
            ? (char?.type === 'group' ? language.groupLoreInfo : language.globalLoreInfo)
            : language.localLoreInfo
        info = html`<span class="text-textcolor2 mt-2 mb-6 text-sm">${infoText}</span>`
    }

    // 목록(원본 78행)
    let list: Html = EMPTY
    if (submenu !== 2) {
        list = await LoreBookList({ globalMode, submenu, lorePlus: (!globalMode) && char?.lorePlus }, ctx)
    }

    // 설정(원본 79-119행)
    let settings: Html = EMPTY
    if (submenu === 2) {
        const parts: (Html | string)[] = []
        const loreSettings = char?.loreSettings
        if (loreSettings) {
            parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: false, onChange: { name: A.useGlobalSettings }, name: language.useGlobalSettings }, ctx)}</div>`)
            parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: loreSettings.recursiveScanning, bind: { name: A.setRecursiveScanning }, name: language.recursiveScanning }, ctx)}</div>`)
            parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: loreSettings.fullWordMatching, bind: { name: A.setFullWordMatching }, name: language.fullWordMatching }, ctx)}</div>`)
            // 원본 svelte 는 span 과 NumberInput 사이에 공백 글 노드를 낸다(둘 다 뿌리의 바로 아래 자식이라 공백이 남는다).
            parts.push(html`<span class="text-textcolor mt-4 mb-2">${language.loreBookDepth}</span>`)
            parts.push(' ')
            parts.push(await NumberInput({ size: 'sm', min: 0, max: 20, value: loreSettings.scanDepth, bind: { name: A.setScanDepth } }, ctx))
            parts.push(' ')
            parts.push(html`<span class="text-textcolor">${language.loreBookToken}</span>`)
            parts.push(' ')
            parts.push(await NumberInput({ size: 'sm', min: 0, max: 4096, value: loreSettings.tokenBudget, bind: { name: A.setTokenBudget } }, ctx))
        } else {
            parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: true, onChange: { name: A.enableLoreSettings }, name: language.useGlobalSettings }, ctx)}</div>`)
        }
        const lorePlusCheck = db?.useExperimental
            ? await CheckInput({
                check: char?.lorePlus,
                bind: { name: A.setLorePlus },
                name: language.lorePlus,
                children: html`${await Help({ key: 'lorePlus' }, ctx)}${await Help({ key: 'experimental' }, ctx)}`,
            }, ctx)
            : EMPTY
        parts.push(html`<div class="flex items-center mt-4">${lorePlusCheck}</div>`)
        settings = html`${parts}`
    }

    // 목록 도구(원본 120-163행)
    let toolbar: Html = EMPTY
    if (submenu !== 2) {
        const type = globalMode ? -1 : submenu
        const mode = globalMode ? 'sglobal' : submenu === 0 ? 'global' : 'local'
        const bulk = db?.bulkEnabling
            ? html`<button${act({ name: A.toggleCharacterLoreAlwaysActive })} class="hover:text-textcolor ml-2 cursor-pointer flex items-center gap-1">${isAllCharacterLoreAlwaysActive(char) ? icon('SunIcon') : icon('LinkIcon')}<span class="text-xs">CHAR</span></button><button${act({ name: A.toggleChatLoreAlwaysActive })} class="hover:text-textcolor ml-2 cursor-pointer flex items-center gap-1">${isAllChatLoreAlwaysActive(char) ? icon('SunIcon') : icon('LinkIcon')}<span class="text-xs">CHAT</span></button>`
            : EMPTY
        toolbar = html`<div class="text-textcolor2 mt-2 flex"><button${act({ name: A.addLorebook, args: { type } })} class="hover:text-textcolor cursor-pointer">${icon('PlusIcon')}</button><button${act({ name: A.exportLoreBook, args: { mode } })} class="hover:text-textcolor ml-1  cursor-pointer">${icon('DownloadIcon')}</button><button${act({ name: A.addLorebookFolder, args: { type } })} class="hover:text-textcolor ml-2  cursor-pointer">${icon('FolderPlusIcon')}</button><button${act({ name: A.importLoreBook, args: { mode } })} class="hover:text-textcolor ml-2  cursor-pointer">${icon('HardDriveUploadIcon')}</button>${bulk}</div>`
    }

    return html`${tabs}${info}${list}${settings}${toolbar}`
}
