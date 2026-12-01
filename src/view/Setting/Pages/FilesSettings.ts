// 원본: reference/src/lib/Setting/Pages/FilesSettings.svelte (전체)
//
// 원본이 그리는 것은 제목과 단추 둘('백업 저장', '백업 불러오기')이다. 두 단추는 모두 확인창을 거친 뒤 checkDriver(원본 reference/src/ts/drive/drive.ts)를 부르는데,
// checkDriver 는 Google Drive 에 로그인해 백업을 올리고 내려받는 일이다. AGENTS.md 원본과 다르게 가는 것 > 제외하는 기능 > Google Drive 백업이므로 두 단추는 그리지 않는다
// (같은 이유로 UserSettings 도 이 두 단추를 그리지 않는다. src/view/Setting/Pages/UserSettings.ts). 그래서 제목만 남는다. 동작은 없다.
// 원본 단추 줄의 {#if} 아래에 주석 처리된 'Test' 단추(34-42행)는 원본에서도 그려지지 않는다.
import { html } from '../../core'
import type { Component } from '../../core'

export const FilesSettings: Component = async (_props, ctx) => {
    return html`<h2 class="mb-2 text-2xl font-bold mt-2">${ctx.language.files}</h2>`
}
