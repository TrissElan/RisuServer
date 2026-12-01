// 원본: reference/src/lib/Setting/Wrappers/SettingCustom.svelte
// 항목의 componentId 로 이름 → 화면 함수 표(../customComponents.ts)에서 함수를 찾아 componentProps 를 props 로 그린다. 없으면 아무것도 그리지 않는다.
import { EMPTY } from '../../core'
import { customComponents } from '../customComponents'
import type { SettingWrapper } from './wrapperProps'

export const SettingCustom: SettingWrapper = async ({ item }, c) => {
    const Custom = item.componentId ? customComponents[item.componentId] : null
    return Custom ? Custom({ ...item.componentProps }, c) : EMPTY
}
