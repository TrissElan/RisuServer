// 설정 항목 Wrapper 12개가 함께 쓰는 props 와 도우미. 원본 reference/src/lib/Setting/Wrappers/*.svelte 의 `interface Props { item, ctx }`.
//
// Wrapper 의 값 쓰기(원본: 지역 값 localValue 를 DB 에 묶는 effect)는 서버 동작이다(src/app/actions/Setting/Wrappers). 화면은 DB 값을 그대로 그리고,
// 값 칸의 bind 자리에는 그 동작을 가리키는 참조(항목 번호 id 가 인자)를 단다.
import type { SettingContext, SettingItem } from '../../../app/setting/types'
import type { Html } from '../../core'
import type { Component, ViewContext } from '../../core'

export interface SettingWrapperProps {
    item: SettingItem
    ctx: SettingContext
    // 서버만 쓰는 prop: 항목 목록을 그리는 함수. 원본 SettingAccordion 은 SettingRenderer 를 직접 가져와(순환 가져오기) 안쪽 항목을 그렸다.
    // 서버판은 파일 사이의 순환 의존을 허용하지 않아 SettingRenderer 가 이 함수를 넘겨 준다. SettingAccordion 만 쓴다.
    renderItems?: (items: SettingItem[]) => Promise<Html>
}

export type SettingWrapper = Component<SettingWrapperProps>

// 같은 처리(영역)의 컨텍스트
export type { ViewContext }
