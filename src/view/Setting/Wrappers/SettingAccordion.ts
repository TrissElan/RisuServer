// 원본: reference/src/lib/Setting/Wrappers/SettingAccordion.svelte
// 안쪽 항목은 원본처럼 SettingRenderer 가 그린다(modelInfo, subModelInfo 를 ctx 에서 이어 준다). 서버판은 파일 순환을 피하려고 SettingRenderer 가 그리는 함수(renderItems)를 넘겨 준다.
// Accordion 의 instance(서버만 쓰는 prop. 칸마다 다른 영역과 지역 상태를 가지는 식별자)에는 항목 번호를 준다.
import { EMPTY } from '../../core'
import { getLabel } from '../../../app/setting/utils'
import { Accordion } from '../../UI/Accordion'
import type { SettingWrapper } from './wrapperProps'

export const SettingAccordion: SettingWrapper = async ({ item, renderItems }, c) => {
    const children = item.options?.children
    if (children && !renderItems) {
        throw new Error('SettingAccordion: renderItems 가 필요하다(SettingRenderer 가 넘긴다)')
    }
    return Accordion({
        name: getLabel(item, c.language),
        styled: item.options?.styled ?? false,
        instance: item.id,
        children: children && renderItems ? await renderItems(children) : EMPTY,
    }, c)
}
