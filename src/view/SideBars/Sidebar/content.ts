// 원본 Sidebar.svelte 의 setting-area 안쪽(929-981행): 환영 글, 플레이그라운드 채팅 목록, Chat/캐릭터/개발도구 탭과 그 내용.
// 원본 937-952행의 다중 사용자 방 표시는 AGENTS.md '제외하는 기능 > 다중 사용자 방' 이라 그리지 않는다.
// 그 기능이 없으므로 원본의 $ConnectionOpenStore 는 언제나 거짓이고, 그 분기는 닿지 않는다.
import { SIDEBAR_ACTION as A } from '../../../app/actions/SideBars/SidebarActions'
import { act, classAttr, EMPTY, html, icon, when } from '../../core'
import type { Html } from '../../core'
import { QuickSettingsGUI } from '../../Others/QuickSettingsGUI'
import { CharConfig } from '../CharConfig'
import { DevTool } from '../DevTool'
import { SideChatList } from '../SideChatList'
import type { SidebarEnv } from './env'

// 원본 929-981행.
export async function renderContent(env: SidebarEnv): Promise<Html> {
    const { ctx, db, selectedCharID, settingsOpen, botMakerMode, devTool, sideBarMode } = env
    // 원본의 sideBarMode 는 1 로 바뀌는 곳이 없다(항상 0). 원본대로 분기를 남긴다.
    if (sideBarMode !== 0) {
        return EMPTY
    }
    // 원본 930-934행
    if (selectedCharID < 0 || settingsOpen) {
        return html`<div><h1 class="text-xl">Welcome to RisuAI!</h1><span class="text-xs text-textcolor2">Select a bot to start chatting</span></div>`
    }
    const char = db.characters[selectedCharID]
    // 원본 935-936행
    if (char?.chaId === '§playground') {
        return SideChatList({ chara: char }, ctx)
    }
    // 원본 953-980행: 탭과 내용.
    const tabs = html`<div class="w-full h-8 min-h-8 border-l border-b border-r border-selected relative bottom-6 rounded-b-md flex"><button${classAttr('grow border-r border-r-selected rounded-bl-md', { 'text-textcolor2': botMakerMode || devTool })}${act({ name: A.showChat })}>${ctx.language.Chat}</button><button${classAttr('grow rounded-br-md', { 'text-textcolor2': !botMakerMode || devTool })}${act({ name: A.showCharacter })}>${ctx.language.character}</button>${when(db.enableDevTools, () => html`<button${classAttr('border-l border-l-selected rounded-br-md px-1', { 'text-textcolor2': !devTool })}${act({ name: A.showDevTool })}>${icon('WrenchIcon', { size: 18 })}</button>`)}</div>`
    let body: Html
    if (ctx.stores.QuickSettings.open) {
        // 원본 Sidebar.svelte:971-972 (props 없음)
        body = await QuickSettingsGUI({}, ctx)
    } else if (devTool) {
        body = await DevTool({}, ctx)
    } else if (botMakerMode) {
        body = await CharConfig({}, ctx)
    } else {
        body = await SideChatList({ chara: char }, ctx)
    }
    return html`${tabs}${body}`
}
