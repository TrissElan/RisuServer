// 원본: reference/src/lib/SideBars/CharConfig.svelte (1319행)
//
// 캐릭터 설정 사이드바. 탭 바(249-277행)와 서브메뉴 일곱(0 기본정보, 1 캐릭터 표시, 2 고급 설정, 3 로어북, 4 스크립트, 5 TTS, 6 공유)을 그린다.
// 조각은 같은 폴더의 파일로 나눴다(원본 안의 구획마다). 화면 함수는 이 파일의 CharConfig 하나만 내보낸다.
// 동작은 src/app/actions/SideBars/CharConfig/ 에 있다(핸들러와 동작의 대응표가 각 파일 머리에 있다).
//
// 옮긴 방식
// - 원본의 $CharConfigSubMenu 는 세션 스토어 CharConfigSubMenu 이다. licensed 는 지역 상태(charConfigLocalState)이다.
// - 원본의 $effect.pre 들(licensed·그룹/private 되돌리기·TTS 기본값·음성 목록 받기)은 open 동작이 한다(이 쪽이 열릴 때 부른다).
//   화면은 그리기만 한다(바깥 요청을 그리면서 내지 않는다).
// - 원본의 <style> 은 .tabler·.char-grid 뿐이다. 범위 class(svelte-e3uo6t)는 그 요소에만 단다(각 조각 파일).
// - 원본의 private 분기(360-364행)는 privateBlock 이 그린다. 원본의 IIFE($CharConfigSubMenu = 0)는 open 동작이 한다.
import { CHAR_CONFIG, charConfigLocalState } from '../../app/actions/SideBars/CharConfig/charConfigState'
import { dep, EMPTY, html, regionId } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { basicInfo, privateBlock } from './CharConfig/basicInfo'
import { advanced } from './CharConfig/advanced'
import { characterDisplay } from './CharConfig/characterDisplay'
import { loreBook } from './CharConfig/loreBook'
import { scripts } from './CharConfig/scripts'
import { share } from './CharConfig/share'
import { tabBar } from './CharConfig/tabBar'
import { tts } from './CharConfig/tts'

export const CharConfig: Component = async (_props, ctx) => {
    return ctx.region(regionId(CHAR_CONFIG), [
        dep.db,
        dep.local(CHAR_CONFIG),
        dep.session('selectedCharID'),
        dep.session('MobileGUI'),
        dep.session('CharConfigSubMenu'),
        dep.session('addingEmotion'),
    ], (c) => renderCharConfig(c))
}

async function renderCharConfig(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()
    if (!db) {
        return EMPTY
    }
    const selectedCharID = ctx.stores.selectedCharID.get()
    const char = db.characters[selectedCharID]
    if (!char) {
        return EMPTY
    }
    const licensed = charConfigLocalState(ctx.local, db, selectedCharID).licensed.get()
    const submenu = ctx.stores.CharConfigSubMenu.get()
    const tabs = tabBar(ctx, licensed, char)

    // 원본 280-1301행의 분기 순서 그대로
    let body: Html
    if (submenu === 0) {
        body = await basicInfo(ctx)
    } else if (licensed === 'private') {
        body = privateBlock()
    } else if (submenu === 1) {
        body = await characterDisplay(ctx, db, char)
    } else if (submenu === 3) {
        body = await loreBook(ctx)
    } else if (submenu === 4) {
        body = await scripts(ctx, db, char)
    } else if (submenu === 6) {
        body = await share(ctx, char)
    } else if (submenu === 5) {
        body = await tts(ctx, db, char)
    } else if (submenu === 2) {
        body = await advanced(ctx, db, char)
    } else {
        body = EMPTY
    }
    return html`${tabs}${body}`
}
