// Sidebar 화면 조각들이 함께 쓰는 값. 원본 컴포넌트 하나의 지역 상태·스토어·DB 를 한 번 읽어 넘긴다.
// 원본: reference/src/lib/SideBars/Sidebar.svelte
import type { sortType } from '../../../app/actions/SideBars/SidebarActions'
import type { Database } from '../../../domain/database'
import type { MenuDef } from '../../../domain/pluginUi'
import { scopeClass } from '../../core'
import type { ActRef, ViewContext } from '../../core'

// 원본 Sidebar.svelte 의 <style> 범위 class. class 글의 끝에 붙인다(AGENTS.md 화면을 만드는 방식 > 컴포넌트 CSS).
export const SCOPE = scopeClass('lib/SideBars/Sidebar.svelte')

// 원본 74-79행 (Props). openGrid 는 부모(App)의 동작 참조이고, hidden 은 기본값 false 이다.
export interface SidebarProps {
    openGrid: ActRef
    hidden?: boolean
}

// 원본 55-73행의 $state 와, 그리는 동안 읽는 스토어·DB 값을 한 번에 담는다.
export interface SidebarEnv {
    ctx: ViewContext
    db: Database
    props: SidebarProps
    // 원본 83-130행의 $effect 가 만드는 값. 서버판은 그릴 때 buildCharImages(db) 로 바로 계산한다.
    charImages: sortType[]
    openFolders: string[]
    selectedCharID: number
    settingsOpen: boolean
    PlaygroundStore: number
    botMakerMode: boolean
    sideBarClosing: boolean
    DynamicGUI: boolean
    sideBarSize: number
    additionalHamburgerMenu: MenuDef[]
    menuMode: number
    devTool: boolean
    sideBarMode: number
    editMode: boolean
    // 원본 71, 127-129행: DBState.db.roundIcons 를 비추는 값.
    IconRounded: boolean
    // 원본 76, 79행의 hidden prop(기본값 false).
    hidden: boolean
}
