// 원본: reference/src/lib/Setting/Pages/Advanced/SettingsExportButtons.svelte (전체)
// 요청 기록 보기, 통계 보기, 버그 보고용 설정 내보내기 단추 셋. 동작은 src/app/actions/Setting/Pages/Advanced/SettingsExportButtonsActions.ts 에 있다
// (내려받기 뒤 클립보드에 같은 글을 쓰는 순서도 그 파일에 있다).
import { SETTINGS_EXPORT_BUTTONS_ACTION as A } from '../../../../app/actions/Setting/Pages/Advanced/SettingsExportButtonsActions'
import { html } from '../../../core'
import type { Component } from '../../../core'
import { Button } from '../../../UI/GUI/Button'

export const SettingsExportButtons: Component = async (_props, ctx) => {
    const showLog = await Button({ className: 'mt-4', onclick: { name: A.showLog }, children: html`${ctx.language.ShowLog}` }, ctx)
    const statistics = await Button({ className: 'mt-4', onclick: { name: A.showStatistics }, children: html`Show Statistics` }, ctx)
    const exportSettings = await Button({ className: 'mt-4', onclick: { name: A.exportSettings }, children: html`Export Settings for Bug Report` }, ctx)
    return html`${showLog} ${statistics} ${exportSettings}`
}
