// 원본 reference/src/lib/SideBars 아래 동작의 등록을 한 곳에 모은다. 채팅 목록·사이드바·개발 도구·토글·온보딩 편집기·
// 사이드바 아이콘·커스텀 사이드바·드롭 목록·로어북·스크립트·캐릭터 설정의 등록 함수를 이 함수 하나가 부른다.
// 이 폴더를 쓰는 부모(MobileBody, Sidebar, CharConfig)가 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerSideBarsActions(registry, deps)   deps: SideBarsActionDeps (아래)
//   공용 위젯 동작(registerUiGuiActions)과 Help 의 동작(registerAccordionActions)이 따로 등록돼 있어야 한다
//   (TextInput·CheckInput·Button·Accordion 의 bind·onChange 가 그 동작을 거친다).
//   deps.changeChatTo·createChatCopyName 은 src/app/chat/navigation.ts 의 함수를 ChatCtx 와 함께 부르도록 감싸 넘긴다.
//   deps.exportChat·exportAllChats·importChat 은 src/app/characters/chatExport.ts·chatImport.ts 의 함수를 파일 내려받기·고르기까지 마치도록 감싸 넘긴다.
//   deps.changeChar·addCharacter 는 src/app/characters/changeChar.ts·addCharacter.ts 의 함수를 이 세션의 값으로 감싸 넘긴다(인자 reseter 는 사이드바가 준다).
//   deps.pickFiles·saveAsset·getFileSrc 는 폴더 그림을 고를 때 쓴다(원본 selectSingleFile·saveAsset·getFileSrc).
//   deps.getFiles·getEnv 는 파일 고르기·내려받기(원본 selectSingleFile·downloadFile)를 그 동작을 일으킨 세션으로 묶어 넘긴다.
//   deps.sendChat·loadLoreBookV3Prompt·getModules·getFetchLogs 는 개발 도구가 단추를 눌렀을 때만 쓴다.
//   deps.clock·assets·image·noneImage·cardExport·getWebSpeechTTSVoices·getElevenTTSVoices·getVOICEVOXVoices·requestFullEncoderReload 는
//   캐릭터 설정(CharConfig)의 카드 내보내기·그림·TTS 가 쓴다.
import type { ActionRegistry } from '../../session/actions'
import { registerCharConfigActions } from './CharConfig'
import type { CharConfigActionDeps } from './CharConfig'
import { registerCustomSidebarActions } from './CustomSidebarActions'
import type { CustomSidebarActionDeps } from './CustomSidebarActions'
import { registerDevToolActions } from './DevToolActions'
import type { DevToolActionDeps } from './DevToolActions'
import { registerDropListActions } from './DropListActions'
import type { DropListActionDeps } from './DropListActions'
import { registerLoreBookActions } from './LoreBook'
import type { LoreBookActionDeps } from './LoreBook'
import { registerOnboardingEditorActions } from './OnboardingEditorActions'
import type { OnboardingEditorActionDeps } from './OnboardingEditorActions'
import { registerQuickSettingsGUIActions } from '../Others/QuickSettingsGUIActions'
import { registerScriptActions } from './Scripts'
import type { ScriptActionDeps } from './Scripts'
import { registerSideChatListActions } from './SideChatListActions'
import type { SideChatListActionDeps } from './SideChatListActions'
import { registerSidebarActions } from './SidebarActions'
import type { SidebarActionDeps } from './SidebarActions'
import { registerSidebarAvatarActions } from './SidebarAvatarActions'
import type { SidebarAvatarActionDeps } from './SidebarAvatarActions'
import { registerTogglesActions } from './TogglesActions'
import type { TogglesActionDeps } from './TogglesActions'

export { SIDE_CHAT_DRAG_TYPE, SIDE_CHAT_LIST, SIDE_CHAT_LIST_ACTION, applyChatMove, applyFolderMove, buildChatContainers, registerSideChatListActions, sideChatListLocalState } from './SideChatListActions'
export type { ChatContainer, SideChatListActionDeps } from './SideChatListActions'
export {
    RISU_SIDEBAR_DRAG_TYPE,
    SIDEBAR,
    SIDEBAR_ACTION,
    buildCharImages,
    createFolder,
    getFolderIndex,
    inserter,
    registerSidebarActions,
    sidebarLocalState,
} from './SidebarActions'
export type { DragData, SidebarActionDeps, sortType, sortTypeNormal } from './SidebarActions'

// 이 폴더의 모든 등록 함수가 요구하는 것의 합. 같은 이름은 하나로 합치고, 타입이 더 넓은 쪽을 쓴다.
// - ids: IdGenerator(원본은 uuid 만 있으므로 Pick<IdGenerator,'uuid'> 와 같은 모양이다).
// - getFiles: DevTool 은 pickFiles 만, LoreBook·CharConfig 는 downloadFile 까지 요구한다. 넓은 쪽을 쓴다.
export type SideBarsActionDeps =
    SideChatListActionDeps
    & SidebarActionDeps
    & Omit<DevToolActionDeps, 'getFiles'>
    & TogglesActionDeps
    & OnboardingEditorActionDeps
    & SidebarAvatarActionDeps
    & CustomSidebarActionDeps
    & DropListActionDeps
    & LoreBookActionDeps
    & ScriptActionDeps
    & CharConfigActionDeps

export function registerSideBarsActions(registry: ActionRegistry, deps: SideBarsActionDeps): void {
    registerSideChatListActions(registry, deps)
    registerSidebarActions(registry, deps)
    registerDevToolActions(registry, deps)
    registerTogglesActions(registry, deps)
    registerOnboardingEditorActions(registry, deps)
    registerSidebarAvatarActions(registry, deps)
    registerCustomSidebarActions(registry, deps)
    registerDropListActions(registry, deps)
    registerLoreBookActions(registry, deps)
    registerScriptActions(registry, deps)
    registerCharConfigActions(registry, deps)
    registerQuickSettingsGUIActions(registry)
}
