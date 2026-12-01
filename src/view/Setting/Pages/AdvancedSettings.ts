// 원본: reference/src/lib/Setting/Pages/AdvancedSettings.svelte (전체)
// 항목 목록 하나를 SettingRenderer 로 그릴 뿐이다. 항목 데이터는 src/app/setting. 그릴 때 createSettingCatalog(언어 표)로 만든다(캐시 없음).
// 이 목록의 사용자 정의 항목(BanCharacterSetSettings, CustomModelsSettings, SettingsExportButtons, CustomSidebarConfig)은
// 이름→화면 함수 표(src/view/Setting/customComponents.ts)가 ./Advanced/ 아래 컴포넌트로 잇는다.
import { createSettingCatalog } from '../../../app/setting/catalog'
import type { Component } from '../../core'
import { SettingRenderer } from '../SettingRenderer'

export const AdvancedSettings: Component = async (_props, ctx) => {
    return SettingRenderer({ items: createSettingCatalog(ctx.language).advancedSettingsItems }, ctx)
}
