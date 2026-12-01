// 원본: reference/src/lib/Setting/Pages/AdvancedSettings.svelte (전체)
// 항목 목록 하나를 SettingRenderer 로 그리고, 계정&파일 메뉴에서 통합한 백업·데이터 관리 버튼을 하단에 함께 제공한다.
import { USER_SETTINGS_ACTION as UA } from '../../../app/actions/Setting/Pages/User/UserSettingsActions'
import { createSettingCatalog } from '../../../app/setting/catalog'
import { html } from '../../core'
import type { Component } from '../../core'
import { Button } from '../../UI/GUI/Button'
import { SettingRenderer } from '../SettingRenderer'

export const AdvancedSettings: Component = async (_props, ctx) => {
    const body = await SettingRenderer({ items: createSettingCatalog(ctx.language).advancedSettingsItems }, ctx)
    const language = ctx.language
    const btn = (name: string, text: string) => Button({ onclick: { name }, className: 'mt-2', children: html`${text}` }, ctx)
    const backupButtons = [
        await btn(UA.saveBackupLocal, language.saveBackupLocal),
        await btn(UA.savePartialLocalBackup, language.savePartialLocalBackup),
        await btn(UA.loadBackupLocal, language.loadBackupLocal),
        await btn(UA.loadInternalBackup, language.loadInternalBackup),
        await btn(UA.cleanColdStorage, language.cleanColdStorage),
    ]
    return html`${body}<section class="mt-6 pt-4 border-t border-darkborderc flex flex-col"><h3 class="text-base font-semibold text-textcolor mb-1">백업 및 데이터 관리</h3><p class="text-xs text-textcolor2 mb-2">로컬 백업 저장·복원 및 미사용 보관 데이터를 정리합니다.</p>${backupButtons.flatMap((b, i) => (i === 0 ? [b] : [' ', b]))}</section>`
}
