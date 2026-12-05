// 원본: reference/src/lib/Setting/Settings.svelte
//
// 설정 창의 틀: 왼쪽 메뉴, 오른쪽 쪽(번호표는 ./settingsPages.ts), 닫기 단추, 플러그인이 등록한 메뉴, easyPanel 단추, Lorepreset 창.
// 동작은 src/app/actions/Setting/SettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - window.innerWidth 는 ClientInfo 의 화면 너비(ctx.clientInfo.screenWidth)이다. 영역이 SizeStore 에 기대므로 창 크기를 브라우저가 알리면 다시 그린다.
// - $MobileGUI, $isLite, $SettingsMenuIndex, additionalSettingsMenu 는 ctx.stores 에서 읽고, 영역 deps 에 적는다. DBState.db.enableRisuaiProTools 와 settingsCloseButtonSize 는 DB 에서 읽는다.
// - 원본 28-30행(script 최상위: 너비 900 이상이고 메뉴 번호가 -1 이고 모바일 GUI 가 아니면 번호를 1 로)은 view 가 아니라 효과이다. attachSettingsEffects(src/app/actions/Setting/SettingsActions.ts).
// - {#key $SettingsMenuIndex} 는 쪽이 바뀌면 안쪽 지역 상태가 새로 만들어진다는 뜻이다. 서버판은 번호가 바뀌면 이 영역이 다시 그려지고, 그리는 동안 쓰이지 않은 쪽의 지역 상태는 영역 규약이 지운다(core/context.ts).
// - openLoreList($state)는 이 컴포넌트의 지역 상태(ctx.local)이다. 쪽 8(GlobalLoreBookSettings)이 bind 로 바꾼다(SETTINGS_ACTION.setOpenLoreList).
// - Lorepreset 창(./lorepreset.ts)은 옮겨져 있어 기본으로 그린다. 플러그인 메뉴 단추의 아이콘(PluginDefinedIcon, 원본 lib/Others)은 옮겨져 기본으로 그린다. 플러그인 메뉴가 없거나 isLite 이면 부르지 않는다(원본 156-185행이 !$isLite 안이다). props(pluginIcon, lorePreset, pages)로 바꿔 끼울 수 있다.
// - 쪽(DisplaySettings, UserSettings 등)은 번호표(settingsPages.ts)에서 부른다.
import { SETTINGS, SETTINGS_ACTION, settingsLocalState } from '../../app/actions/Setting/SettingsActions'
import { act, classAttr, dep, EMPTY, html, icon, regionId, scopeClass, when } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import type { MenuDef } from '../../domain/pluginUi'
import { Lorepreset } from './lorepreset'
import { PluginDefinedIcon } from '../Others/PluginDefinedIcon'
import { SETTINGS_PAGES, settingsPageFor } from './settingsPages'
import type { SettingsPage } from './settingsPages'

const SCOPE = scopeClass('lib/Setting/Settings.svelte')

// 서버만 쓰는 props. 자식(쪽, 플러그인 메뉴 아이콘, Lorepreset 창)을 바꿔 끼울 자리이다. 주지 않으면 번호표(settingsPages.ts), notMoved(플러그인 메뉴 아이콘), Lorepreset 이다. 시험이 쓴다.
export interface SettingsProps {
    pages?: Readonly<Record<number, SettingsPage>>
    // 원본 PluginDefinedIcon (lib/Others/PluginDefinedIcon.svelte, ico={menu})
    pluginIcon?: (menu: MenuDef, ctx: ViewContext) => Promise<Html>
    // 원본 Lorepreset (lib/Setting/lorepreset.svelte, close={() => {openLoreList = false}})
    lorePreset?: (close: ActRef, ctx: ViewContext) => Promise<Html>
}

// 원본: <PluginDefinedIcon ico={menu} /> (Settings.svelte:160)
const defaultPluginIcon = (menu: MenuDef, ctx: ViewContext): Promise<Html> => PluginDefinedIcon({ ico: menu }, ctx)
const defaultLorePreset = (close: ActRef, ctx: ViewContext): Promise<Html> => Lorepreset({ close }, ctx)

// 원본의 메뉴 단추 하나(40-150행의 반복 모양). 지금 메뉴 번호(current)가 selected 에 들면 글자색이 textcolor, 아니면 textcolor2. 누르면 번호를 index 로 바꾼다.
function menuButton(current: number, index: number, selected: readonly number[], iconName: string, label: Html | string): Html {
    const on = selected.includes(current)
    return html`<button${classAttr('flex gap-2 items-center hover:text-textcolor', { 'text-textcolor': on, 'text-textcolor2': !on })}${act({ name: SETTINGS_ACTION.selectMenu, args: { index } })}>${icon(iconName)}<span>${label}</span></button>`
}

export const Settings: Component<SettingsProps> = async (props, ctx) => {
    const pages = props.pages ?? SETTINGS_PAGES
    const pluginIcon = props.pluginIcon ?? defaultPluginIcon
    const lorePresetView = props.lorePreset ?? defaultLorePreset
    return ctx.region(regionId(SETTINGS), [
        dep.session('SettingsMenuIndex'),
        dep.session('MobileGUI'),
        dep.session('SizeStore'),
        dep.shared('isLite'),
        dep.shared('additionalSettingsMenu'),
        dep.dbField('enableRisuaiProTools'),
        dep.dbField('settingsCloseButtonSize'),
        dep.dbField('showLegacyModelSettings'),
        dep.local(SETTINGS),
    ], async (c) => {
        const language = c.language
        const stores = c.stores
        const db = c.getDatabase()
        const width = c.clientInfo.screenWidth
        const mobileGui = stores.MobileGUI.get()
        const index = stores.SettingsMenuIndex.get()
        const lite = stores.isLite.get()
        const openLoreList = settingsLocalState(c.local).openLoreList.get()
        const closeIcon = icon('CircleXIcon', { size: db?.settingsCloseButtonSize })

        const menus = stores.additionalSettingsMenu
        // 왼쪽 메뉴(원본 35-193행). 후원자 메뉴(번호 77, 원본 146-154행)는 그리지 않는다: AGENTS.md 제외하는 기능 > 후원자 목록
        let menuList: Html = EMPTY
        if ((width >= 700 && !mobileGui) || index === -1) {
            const full = width < 700 || mobileGui
            // 플러그인 메뉴 단추(원본 156-163행). 원본은 !$isLite 안에서만 그리므로 lite 이면 pluginIcon 을 부르지 않는다. 아이콘의 기본은 PluginDefinedIcon 이다.
            const pluginMenus = lite ? [] : await Promise.all(menus.map(async (menu, i) => html`<button class="flex gap-2 items-center hover:text-textcolor text-textcolor2"${act({ name: SETTINGS_ACTION.pluginMenu, args: { index: i, id: menu.id } })}>${await pluginIcon(menu, c)}<span>${menu.name}</span></button>`))
            const showLegacy = db?.showLegacyModelSettings === true
            menuList = html`<div${classAttr('flex h-full flex-col p-4 pt-8 gap-2 overflow-y-auto relative rs-setting-cont-3 shrink-0', { 'w-full': full, 'bg-darkbg': !mobileGui, 'bg-bgcolor': mobileGui })}>${
                when(!lite, () => html`${menuButton(index, 16, [16], 'SlidersHorizontalIcon', '모델 관리')}${menuButton(index, 13, [13], 'FileTextIcon', '프롬프트 프리셋')}${menuButton(index, 18, [18], 'Brain', '장기기억')}${menuButton(index, 19, [19], 'Image', '삽화 관리')}${
                    when(showLegacy, () => html`${menuButton(index, 1, [1], 'BotIcon', `${language.chatBot} (기존)`)}${menuButton(index, 2, [2], 'Sailboat', `${language.otherBots} (기존)`)}`)
                }${menuButton(index, 12, [12], 'ContactIcon', language.persona)}${menuButton(index, 3, [3], 'MonitorIcon', language.display)}`)
            }${menuButton(index, 10, [10], 'LanguagesIcon', language.language)}${
                when(!lite, () => html`${menuButton(index, 11, [11], 'AccessibilityIcon', language.accessibility)}${menuButton(index, 14, [14], 'PackageIcon', language.modules)}${menuButton(index, 4, [4], 'CodeIcon', language.plugin)}`)
            }${
                when(!lite, () => html`${menuButton(index, 6, [6], 'ActivityIcon', language.advancedSettings)}${pluginMenus}${
                    when(db?.enableRisuaiProTools, () => html`<button${classAttr('flex gap-2 items-center hover:text-textcolor', { 'text-textcolor': index === 17, 'text-textcolor2': index !== 17 })}${act({ name: SETTINGS_ACTION.openEasyPanel })}><svg width="24" height="24"><defs><linearGradient id="grad1" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" style="stop-color:#587bff"></stop><stop offset="100%" style="stop-color:#00a1ad"></stop></linearGradient></defs>${icon('SparkleIcon', { color: 'url(#grad1)' })}</svg><span>${language.easyPanel}</span></button>`)
                }`)
            }${
                when(width < 700 && !mobileGui, () => html`<button class="absolute top-2 right-2 hover:text-green-500 text-textcolor"${act({ name: SETTINGS_ACTION.closeSettings })}> ${closeIcon} </button>`)
            }</div>`
        }

        // 오른쪽 쪽과 닫기 단추(원본 194-250행)
        let pane: Html = EMPTY
        if ((width >= 700 && !mobileGui) || index !== -1) {
            const page = settingsPageFor(index, width, pages)
            const content = page
                ? await page({
                    goPromptTemplate: { name: SETTINGS_ACTION.goPromptTemplate },
                    onGoBack: { name: SETTINGS_ACTION.goBack },
                    openLoreList,
                    bindOpenLoreList: { name: SETTINGS_ACTION.setOpenLoreList },
                }, c)
                : EMPTY
            pane = html`<div class="grow py-6 px-4 bg-bgcolor flex flex-col text-textcolor overflow-y-auto relative rs-setting-cont-4 min-w-0">${content}</div>${
                when(!mobileGui, () => html`<button class="absolute top-2 right-2 hover:text-green-500 text-textcolor"${act({ name: SETTINGS_ACTION.closePane })}>${closeIcon}</button>`)
            }`
        }

        // 원본 252-254행. close 콜백은 SETTINGS_ACTION.closeLoreList 이다.
        const lorePreset = openLoreList ? await lorePresetView({ name: SETTINGS_ACTION.closeLoreList }, c) : EMPTY

        return html`<div${classAttr('h-full w-full flex justify-center rs-setting-cont ' + SCOPE, { 'bg-bgcolor': mobileGui, 'setting-bg': !mobileGui })}><div class="h-full max-w-(--breakpoint-lg) w-full flex relative rs-setting-cont-2">${menuList}${pane}</div></div>${lorePreset}`
    })
}

