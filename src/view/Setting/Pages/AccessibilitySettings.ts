// 원본: reference/src/lib/Setting/Pages/AccessibilitySettings.svelte (전체)
// 항목 목록 하나를 SettingRenderer 로 그릴 뿐이다. 항목 데이터는 src/app/setting. 그릴 때 createSettingCatalog(언어 표)로 만든다(캐시 없음).
import { createSettingCatalog } from '../../../app/setting/catalog'
import type { Component } from '../../core'
import { SettingRenderer } from '../SettingRenderer'

export const AccessibilitySettings: Component = async (_props, ctx) => {
    return SettingRenderer({ items: createSettingCatalog(ctx.language).accessibilitySettingsItems }, ctx)
}
