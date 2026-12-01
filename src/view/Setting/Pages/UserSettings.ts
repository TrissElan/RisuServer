// 원본: reference/src/lib/Setting/Pages/UserSettings.svelte (전체)
//
// 설정의 계정·파일 쪽. 동작은 src/app/actions/Setting/Pages/User/UserSettingsActions.ts 에 있다(핸들러와 동작의 대응표와 제외한 것이 그 파일 머리에 있다).
//
// Node 서버판(isNodeServer 참, isTauri 거짓)에서 보이는 것만 그린다.
// - 제외하는 기능(AGENTS.md 원본과 다르게 가는 것 > 제외하는 기능): Google Drive 백업의 두 단추(원본 101-132행, checkDriver)는 그리지 않는다.
//   Risu 계정은 늘 '계정이 없을 때 원본이 그리는 모습'이다(글 하나와 Login 단추. forageStorage.isAccount 는 거짓이라 '내부 백업 불러오기' 단추를 그린다).
//   Login 단추의 onclick 은 Risu 계정 로그인 창을 여는 일이라 동작을 달지 않았다. svelte:window 의 onmessage 와 로그인 창(iframe)도 같은 이유로 옮기지 않았다.
// - 원본의 {#if import.meta.env.DEV} 안쪽은 운영 빌드에서 그려지지 않고 계정이 있을 때만 있어 그리지 않는다.
import { USER_SETTINGS, USER_SETTINGS_ACTION as A } from '../../../app/actions/Setting/Pages/User/UserSettingsActions'
import { html, regionId } from '../../core'
import type { Component } from '../../core'
import { Button } from '../../UI/GUI/Button'

export const UserSettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(USER_SETTINGS), [], async (c) => {
        const language = c.language
        const button = (name: string, text: string) => Button({ onclick: { name }, className: 'mt-2', children: html`${text}` }, c)
        // 원본 svelte 는 마크업 줄바꿈을 한 칸 공백으로 남긴다. 맨 바깥 조각 사이에 한 칸씩 둔다.
        const buttons = [
            await button(A.saveBackupLocal, language.saveBackupLocal),
            await button(A.savePartialLocalBackup, language.savePartialLocalBackup),
            await button(A.loadBackupLocal, language.loadBackupLocal),
            await button(A.loadInternalBackup, language.loadInternalBackup),
            await button(A.cleanColdStorage, language.cleanColdStorage),
            await button(A.exportAsDataset, language.exportAsDataset),
        ]
        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.account} &amp; ${language.files}</h2> ${buttons.flatMap((b, i) => (i === 0 ? [b] : [' ', b]))} <div class="bg-darkbg p-3 rounded-md mb-2 flex flex-col items-start mt-2"><div class="w-full"><h1 class="text-3xl font-black min-w-0">Risu Account</h1></div><span>${language.notLoggedIn}</span> <button class="bg-selected p-2 rounded-md mt-2 hover:bg-blue-500 transition-colors"> Login </button></div>`
    })
}
