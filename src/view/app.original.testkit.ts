// 시험 전용: 원본 App.svelte 의 마크업을 svelte 서버 렌더로 실제로 그린다.
// alertComp.original.testkit.ts 와 같은 방법이다: 원본 스크립트에서 import 줄만 빼고, 가져오던 이름을 시험이 정한 값으로 주고, 자식 컴포넌트는 '[이름]' 표시만 그리는 대역으로 바꾼다.
// 마크업 글자를 바꾸는 곳은 하나다: 빌드 때 정해지는 Legal 조건 → env.legal.
import fs from 'node:fs'
import { renderSvelteFile, writeSvelteFile } from './core/svelte.testkit'

const REF = 'D:/project999/reference/src'
const ICONS = 'D:/project999/node_modules/@lucide/svelte/dist/icons'

export const APP_CHILDREN = [
    'Sidebar', 'ChatScreen', 'AlertComp', 'RealmPopUp', 'GridChars', 'WelcomeRisu', 'BookmarkList', 'Settings', 'RealmFrame', 'SavePopupIconComp',
    'Botpreset', 'ListedPersona', 'MobileHeader', 'MobileBody', 'MobileFooter', 'CustomGUISettingMenu', 'HypaV3Modal', 'HypaV3Progress', 'PluginAlertModal',
    'PopupList', 'EasyPanel', 'PopupEditor', 'LoadoutModal', 'OnboardingModal', 'IrisModal', 'Legal', 'CustomSidebarConfig',
]

export interface AppEnv {
    legal: boolean
    aprilFools: boolean
    aprilFoolsPage: number
    loaded: boolean
    loadingText: string
    customGuiSettingMenu: boolean
    didFirstSetup: boolean | undefined
    settingsOpen: boolean
    mobileGui: boolean
    gridOpen: boolean
    dynamicGui: boolean
    sideBar: boolean
    alertType: string
    showRealmInfo: boolean
    showRealmFrame: string
    openPresetList: boolean
    openPersonaList: boolean
    bookmarkListOpen: boolean
    hypaV3ModalOpen: boolean
    hypaV3ProgressOpen: boolean
    popupChildren: boolean
    easyPanelOpen: boolean
    popUpEditorOpen: boolean
    loadoutOpen: boolean
    onboardingOpen: boolean
    irisOpen: boolean
    customSideBarConfigOpen: boolean
    keepSessionAlive: string
}

let componentPath: string | null = null

function build(): string {
    if (componentPath) {
        return componentPath
    }
    const source = fs.readFileSync(`${REF}/App.svelte`, 'utf8')
    const scriptStart = source.indexOf('<script lang="ts">') + '<script lang="ts">'.length
    const scriptEnd = source.indexOf('</script>')
    // 여러 줄에 걸친 import 는 없다(원본 App.svelte 의 import 는 모두 한 줄이다)
    const script = source.slice(scriptStart, scriptEnd).split('\n').filter((line) => !/^\s*import .* from .*;?\s*$/.test(line)).join('\n')
    const markup = source.slice(scriptEnd + '</script>'.length)
        .replaceAll('(import.meta.env.VITE_RISU_LEGAL_CONFIGURED || globalThis.__RISU_LEGAL_CONFIGURED__)', 'env.legal')

    const stubs = APP_CHILDREN.map((name) => `import ${name} from '${writeSvelteFile(`${name}.svelte`, `<i>[${name}]</i>`)}'`).join('\n')
    const header = `
import { writable } from 'svelte/store'
import ArrowUpIcon from '${ICONS}/arrow-up.svelte'
import GlobeIcon from '${ICONS}/globe.svelte'
import PlusIcon from '${ICONS}/plus.svelte'
${stubs.replace('import AlertComp from', 'import AlertCompStub from')}
let { env } = $props()
const AlertComp = AlertCompStub
const DynamicGUI = writable(env.dynamicGui)
const settingsOpen = writable(env.settingsOpen)
const sideBarStore = writable(env.sideBar)
const ShowRealmFrameStore = writable(env.showRealmFrame)
const openPresetList = writable(env.openPresetList)
const openPersonaList = writable(env.openPersonaList)
const MobileGUI = writable(env.mobileGui)
const CustomGUISettingMenuStore = writable(env.customGuiSettingMenu)
const loadedStore = writable(env.loaded)
const alertStore = writable({ type: env.alertType, msg: '' })
const LoadingStatusState = { text: env.loadingText }
const bookmarkListOpen = writable(env.bookmarkListOpen)
const popupStore = { children: env.popupChildren }
const easyPanelStore = { open: env.easyPanelOpen }
const popUpEditorStore = { open: env.popUpEditorOpen }
const loadoutModalStore = { open: env.loadoutOpen }
const onboardingModalStore = { open: env.onboardingOpen }
const irisStore = { open: env.irisOpen }
const customSideBarConfigDialogStore = { open: env.customSideBarConfigOpen }
const DBState = { db: env.didFirstSetup === undefined ? undefined : { didFirstSetup: env.didFirstSetup, keepSessionAlive: env.keepSessionAlive } }
const showRealmInfoStore = writable(env.showRealmInfo ? {} : null)
const hypaV3ModalOpen = writable(env.hypaV3ModalOpen)
const hypaV3ProgressStore = writable({ open: env.hypaV3ProgressOpen })
`
    const footer = `
aprilFools = env.aprilFools
aprilFoolsPage = env.aprilFoolsPage
gridOpen = env.gridOpen
`
    componentPath = writeSvelteFile('AppOriginal.svelte', `<script lang="ts">${header}${script}${footer}</script>${markup}`)
    return componentPath
}

export function resetOriginalApp(): void {
    componentPath = null
}

export const defaultAppEnv: AppEnv = {
    legal: true, aprilFools: false, aprilFoolsPage: 0, loaded: true, loadingText: '', customGuiSettingMenu: false, didFirstSetup: true,
    settingsOpen: false, mobileGui: false, gridOpen: false, dynamicGui: false, sideBar: true, alertType: 'none', showRealmInfo: false,
    showRealmFrame: '', openPresetList: false, openPersonaList: false, bookmarkListOpen: false, hypaV3ModalOpen: false, hypaV3ProgressOpen: false,
    popupChildren: false, easyPanelOpen: false, popUpEditorOpen: false, loadoutOpen: false, onboardingOpen: false, irisOpen: false,
    customSideBarConfigOpen: false, keepSessionAlive: 'none',
}

export async function renderOriginalApp(env: Partial<AppEnv>): Promise<string> {
    return renderSvelteFile(build(), { env: { ...defaultAppEnv, ...env } })
}
