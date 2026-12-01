// 원본: reference/src/lib/Setting/Pages/Module/ModuleMenu.svelte (전체)
//
// 모듈 만들기·고치기 화면. 동작과 지역 상태(submenu)는 src/app/actions/Setting/Pages/Module/ModuleMenuActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 옮긴 방식
// - bind:currentModule 은 모듈 객체(currentModule)이다. 칸을 고치는 동작은 그 모듈의 id 로 목록에서 모듈을 찾아 고친다. 영역을 다시 그릴 때는 목록에서 같은 id 의 모듈을 다시 읽는다.
// - 로어북 목록(LoreBookList), 정규식 목록(RegexList), 트리거 목록(TriggerList)은 SideBars 의 그 화면을 모듈의 목록으로 그린다.
//   서버만 쓰는 prop(loreBookList, regexList, triggerList)로 바꿔 끼울 수 있다(시험이 쓴다. 원본 prop 이 아니다).
// - $effect.pre(에셋 미리보기 주소 받기. 원본 31-45행)는 view 에 두지 않았다. 미리보기 주소(assetFilePath)와 확장자(assetFileExtensions)는 그리는 자리에서 계산한다.
//   원본은 getFileSrc(경로)로 주소를 얻는다. ViewServices 에 getFileSrc 가 없어 getCharImage(경로, 'plain')을 쓴다. 두 함수는 같은 주소를 돌려주되, 모든 그림 숨기기(hideAllImages)가 켜져 있으면
//   getCharImage 는 '/none.webp' 를 돌려준다(원본 reference/src/ts/characters.ts:57-63).
// - 원본은 모듈 전역으로 saveAsset, getFileSrc, downloadFile, selectMultipleFile 을 부른다. 서버판은 동작이 deps 로 받는다.
import {
    MODULE_MENU, MODULE_MENU_ACTION as A, moduleMenuLocalState,
} from '../../../../app/actions/Setting/Pages/Module/ModuleMenuActions'
import type { ModuleMenuTab } from '../../../../app/actions/Setting/Pages/Module/ModuleMenuActions'
import type { RisuModule } from '../../../../domain/module'
import { act, attr, classAttr, dep, EMPTY, html, icon, regionId } from '../../../core'
import type { Component, Html, ViewContext } from '../../../core'
import { Help } from '../../../Others/Help'
import { LoreBookList } from '../../../SideBars/LoreBook/LoreBookList'
import { RegexList } from '../../../SideBars/Scripts/RegexList'
import { TriggerList } from '../../../SideBars/Scripts/TriggerList'
import { CheckInput } from '../../../UI/GUI/CheckInput'
import { TextAreaInput } from '../../../UI/GUI/TextAreaInput'
import { TextInput } from '../../../UI/GUI/TextInput'

// 원본 LoreBookList (lib/SideBars/LoreBook/LoreBookList.svelte, externalLoreBooks={currentModule.lorebook})
const defaultLoreBookList: ModuleListView = async (module, c) => LoreBookList({ externalLoreBooks: module.lorebook ?? null, source: { kind: 'module', id: module.id } }, c)
// 원본 RegexList (lib/SideBars/Scripts/RegexList.svelte, bind:value={currentModule.regex})
const defaultRegexList: ModuleListView = async (module, c) => RegexList({ value: module.regex, source: { kind: 'module', id: module.id } }, c)
// 원본 TriggerList (lib/SideBars/Scripts/TriggerList.svelte, bind:value={currentModule.trigger} lowLevelAble={currentModule.lowLevelAccess})
const defaultTriggerList: ModuleListView = async (module, c) => TriggerList({ value: module.trigger, lowLevelAble: module.lowLevelAccess, locator: { kind: 'module', moduleId: module.id } }, c)

export type ModuleListView = (module: RisuModule, ctx: ViewContext) => Promise<Html>

export interface ModuleMenuProps {
    currentModule: RisuModule
    // 서버만 쓰는 prop: 아직 옮겨지지 않은 목록 자리
    loreBookList?: ModuleListView
    regexList?: ModuleListView
    triggerList?: ModuleListView
}

export const ModuleMenu: Component<ModuleMenuProps> = async (props, ctx) => {
    return ctx.region(regionId(MODULE_MENU), [
        dep.db, dep.local(MODULE_MENU), dep.shared('textAreaSize'), dep.shared('textAreaTextSize'), dep.session('disableHighlight'),
    ], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        // 영역만 다시 그릴 때도 지금 DB 의 같은 모듈을 읽는다.
        const currentModule = db.modules.find((m) => m.id === props.currentModule.id) ?? props.currentModule
        const args = { id: currentModule.id }
        const submenu = moduleMenuLocalState(c.local).submenu.get()

        const tab = (index: ModuleMenuTab, cls: string, label: string) =>
            html`<button${act({ name: A.selectTab, args: { ...args, tab: index } })}${classAttr(cls, { 'bg-darkbutton': submenu === index })}><span>${label}</span></button>`
        const tabs = html`<div class="flex w-full rounded-md border border-darkborderc mb-4 overflow-x-auto h-16 min-h-16 overflow-y-clip">${tab(0, 'p-2 flex-1 border-r border-darkborderc', language.basicInfo)}${tab(1, 'p2 flex-1 border-r border-darkborderc', language.loreBook)}${tab(2, 'p-2 flex-1 border-r border-darkborderc', language.regexScript)}${tab(3, 'p-2 flex-1 border-r border-darkborderc', language.triggerScript)}${tab(5, 'p-2 flex-1', language.additionalAssets)}</div>`

        const iconButton = (name: string, cls: string, iconName: string) =>
            html`<button${act({ name, args })}${classAttr(cls)}>${icon(iconName)}</button>`

        let body: Html = EMPTY

        if (submenu === 0) {
            const nameInput = await TextInput({ value: currentModule.name, className: 'mt-1', bind: { name: A.setName, args } }, c)
            const descriptionInput = await TextInput({ value: currentModule.description, className: 'mt-1', size: 'sm', bind: { name: A.setDescription, args } }, c)
            const namespaceHelp = await Help({ key: 'namespace' }, c)
            const namespaceInput = await TextInput({ value: currentModule.namespace, className: 'mt-1', size: 'sm', bind: { name: A.setNamespace, args } }, c)
            const hideIcon = await CheckInput({ check: currentModule.hideIcon, bind: { name: A.setHideIcon, args }, name: language.hideChatIcon }, c)
            const toggleHelp = await Help({ key: 'customPromptTemplateToggle' }, c)
            const toggleInput = await TextAreaInput({ value: currentModule.customModuleToggle, bind: { name: A.setCustomModuleToggle, args }, instance: 'moduleMenu/customModuleToggle' }, c)
            body = html`<span>${language.name}</span> ${nameInput} <span class="mt-4">${language.description}</span> ${descriptionInput} <span class="mt-4">${language.namespace} ${namespaceHelp}</span> ${namespaceInput} <div class="flex items-center mt-4">${hideIcon}</div> <span class="mt-4">${language.customPromptTemplateToggle} ${toggleHelp}</span> ${toggleInput}`
        }

        if (submenu === 1 && Array.isArray(currentModule.lorebook)) {
            const list = await (props.loreBookList ?? defaultLoreBookList)(currentModule, c)
            body = html`${body}${list} <div class="text-textcolor2 mt-2 flex">${iconButton(A.addLorebook, 'hover:text-textcolor cursor-pointer ml-1', 'PlusIcon')}${iconButton(A.exportLoreBook, 'hover:text-textcolor cursor-pointer ml-2', 'DownloadIcon')}${iconButton(A.addLorebookFolder, 'hover:text-textcolor ml-2 cursor-pointer', 'FolderPlusIcon')}${iconButton(A.importLoreBook, 'hover:text-textcolor cursor-pointer ml-2', 'HardDriveUploadIcon')}</div>`
        }

        if (submenu === 2 && Array.isArray(currentModule.regex)) {
            const embedding = await TextAreaInput({
                value: currentModule.backgroundEmbedding, bind: { name: A.setBackgroundEmbedding, args }, className: 'mt-2',
                placeholder: language.backgroundHTML, size: 'sm', instance: 'moduleMenu/backgroundEmbedding',
            }, c)
            const list = await (props.regexList ?? defaultRegexList)(currentModule, c)
            const cls = 'font-medium cursor-pointer hover:text-green-500'
            body = html`${body}${embedding} ${list} <div class="text-textcolor2 mt-2 flex gap-2">${iconButton(A.addRegex, cls, 'PlusIcon')}${iconButton(A.exportRegex, cls, 'DownloadIcon')}${iconButton(A.importRegex, cls, 'HardDriveUploadIcon')}</div>`
        }

        if (submenu === 5 && Array.isArray(currentModule.assets)) {
            const assets = currentModule.assets
            let rows: Html
            if (assets.length === 0) {
                rows = html`<tr><td colspan="3">${language.noData}</td></tr>`
            } else {
                const parts: Html[] = []
                for (let i = 0; i < assets.length; i++) {
                    const asset = assets[i]
                    // 원본 31-45행 ($effect.pre): 확장자와 미리보기 주소
                    let preview: Html = EMPTY
                    if (db.useAdditionalAssetsPreview) {
                        const extension = asset.length > 2 && asset[2] ? asset[2] : asset[1].split('.').pop()
                        const filePath = await c.services.getCharImage(asset[1], 'plain')
                        if (filePath) {
                            if (extension === 'mp4') {
                                preview = html`<video controls class="mt-2 px-2 w-full m-1 rounded-md"><source${attr('src', filePath)} type="video/mp4"></video>`
                            } else if (extension === 'mp3') {
                                preview = html`<audio controls class="mt-2 px-2 w-full h-16 m-1 rounded-md" loop><source${attr('src', filePath)} type="audio/mpeg"></audio>`
                            } else {
                                preview = html`<img${attr('src', filePath)} class="w-16 h-16 m-1 rounded-md"${attr('alt', asset[0])}>`
                            }
                        }
                    }
                    const nameInput = await TextInput({ fullwidth: true, size: 'sm', marginBottom: true, value: asset[0], placeholder: '...', bind: { name: A.setAssetName, args: { ...args, index: i } } }, c)
                    parts.push(html`<tr><td class="font-medium truncate">${preview} ${nameInput}</td><th class="font-medium cursor-pointer w-10"><button class="hover:text-green-500"${act({ name: A.removeAsset, args: { ...args, index: i } })}>${icon('TrashIcon')}</button></th></tr>`)
                }
                rows = html`${parts}`
            }
            body = html`${body}<div class="w-full max-w-full border border-selected rounded-md p-2"><table class="contain w-full max-w-full tabler mt-2"><tbody><tr><th class="font-medium">${language.value}</th><th class="font-medium cursor-pointer w-10"><button class="hover:text-green-500"${act({ name: A.addAsset, args })}>${icon('PlusIcon')}</button></th></tr>${rows}</tbody></table></div>`
        }

        if (submenu === 3 && Array.isArray(currentModule.trigger)) {
            const list = await (props.triggerList ?? defaultTriggerList)(currentModule, c)
            const lowLevel = await CheckInput({ check: currentModule.lowLevelAccess, bind: { name: A.setLowLevelAccess, args }, name: language.lowLevelAccess }, c)
            const lowLevelHelp = await Help({ key: 'lowLevelAccess', name: language.lowLevelAccess }, c)
            body = html`${body}${list} <div class="flex items-center mt-4">${lowLevel}<span> ${lowLevelHelp}</span></div>`
        }

        return html`${tabs} ${body}`
    })
}
