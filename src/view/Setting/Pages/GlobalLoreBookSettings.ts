// 원본: reference/src/lib/Setting/Pages/GlobalLoreBookSettings.svelte (전체)
//
// 전역 로어북 설정. 동작은 src/app/actions/Setting/Pages/Misc/GlobalLoreBookSettingsActions.ts 에 있다.
// - prop openLoreList($bindable)는 부모(Settings)의 값이다. 서버판은 값(openLoreList)과 부모의 bind 동작 참조(bindOpenLoreList)로 받는다(Settings 의 SettingsPageEnv 와 같다).
//   원본은 이 컴포넌트 안에서 값을 읽지 않고 단추를 누르면 true 로 바꾸기만 한다.
// - 로어북 편집 본문(LoreBookSetting globalMode)은 SideBars/LoreBook/LoreBookSetting 을 그린다.
//   서버만 쓰는 prop loreBookSetting 으로 바꿔 끼울 수 있다(시험이 쓴다. 원본 prop 이 아니다).
import { GLOBAL_LORE_BOOK_SETTINGS_ACTION as A } from '../../../app/actions/Setting/Pages/Misc/GlobalLoreBookSettingsActions'
import { act, dep, html, regionId } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { refArg } from '../../core/refArg'
import { Help } from '../../Others/Help'
import { LoreBookSetting } from '../../SideBars/LoreBook/LoreBookSetting'

export const GLOBAL_LORE_BOOK_SETTINGS = 'lib/Setting/Pages/GlobalLoreBookSettings.svelte'

// 원본: <LoreBookSetting globalMode /> (lib/SideBars/LoreBook/LoreBookSetting.svelte)
const defaultLoreBookSetting: LoreBookSettingView = async (props, c) => LoreBookSetting({ globalMode: props.globalMode }, c)

export type LoreBookSettingView = (props: { globalMode: boolean }, ctx: ViewContext) => Promise<Html>

export interface GlobalLoreBookSettingsProps {
    openLoreList?: boolean
    // 원본의 bind:openLoreList. 새 값(true)을 입력으로 받는 부모의 동작 참조
    bindOpenLoreList?: ActRef
    // 서버만 쓰는 prop: LoreBookSetting 자리
    loreBookSetting?: LoreBookSettingView
}

export const GlobalLoreBookSettings: Component<GlobalLoreBookSettingsProps> = async (props, ctx) => {
    return ctx.region(regionId(GLOBAL_LORE_BOOK_SETTINGS), [dep.db], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const help = await Help({ key: 'lorebook' }, c)
        const name = db.loreBook[db.loreBookPage].name
        const open = act({ name: A.openList, args: { bind: refArg(props.bindOpenLoreList) } })
        const body = await (props.loreBookSetting ?? defaultLoreBookSetting)({ globalMode: true }, c)
        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.globalLoreBook} ${help}</h2> <button${open} class="mt-4 drop-shadow-lg p-3 flex justify-center items-center ml-2 mr-2 rounded-lg bg-selected mb-4">${name}</button> ${body}`
    })
}
