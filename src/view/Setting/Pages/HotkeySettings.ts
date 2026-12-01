// 원본: reference/src/lib/Setting/Pages/HotkeySettings.svelte (전체)
//
// 단축키 표. 동작은 src/app/actions/Setting/Pages/Misc/HotkeySettingsActions.ts 에 있다.
// - window.innerWidth 는 ClientInfo 의 화면 너비이다(원본 Settings.svelte 가 이 쪽을 너비 768 이상일 때만 그리는 것과 같다). 창 크기가 바뀌면 다시 그린다.
// - 키 칸의 값은 원본이 hotkey.key?.toLocaleUpperCase() 로 만든다(그 브라우저의 언어). 서버판은 ClientInfo.language 로 같은 일을 하는 localeUpperCase 를 쓴다.
// - 키 칸의 onkeydown 은 preventDefault 를 하고 눌린 키를 받는다(data-prevent, data-fields="key").
import { HOTKEY_SETTINGS, HOTKEY_SETTINGS_ACTION as A } from '../../../app/actions/Setting/Pages/Misc/HotkeySettingsActions'
import { localeUpperCase } from '../../../shared/locale'
import { act, attr, classAttr, dep, html, regionId } from '../../core'
import type { Component } from '../../core'

export const HotkeySettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(HOTKEY_SETTINGS), [dep.db, dep.session('SizeStore')], async (c) => {
        const language = c.language
        if (c.clientInfo.screenWidth < 768) {
            return html`<span class="text-red-500">${language.screenTooSmall}</span>`
        }
        const desc = language.hotkeyDesc as Record<string, string>
        const rows = c.getDatabase()!.hotkeys.map((hotkey, index) => {
            const toggle = (name: string, on: boolean | undefined, label: string) =>
                html`<td><button${classAttr(undefined, { 'text-textcolor': on, 'text-textcolor2': !on })}${act({ name, args: { index } })}>${label}</button></td>`
            const shown = hotkey.key === ' ' ? 'SPACE' : (typeof hotkey.key === 'string' ? localeUpperCase(hotkey.key, c.clientInfo.language) : hotkey.key)
            return html`<tr><td>${desc[hotkey.action]}</td>${toggle(A.toggleCtrl, hotkey.ctrl, 'Ctrl')}${toggle(A.toggleShift, hotkey.shift, 'Shift')}${toggle(A.toggleAlt, hotkey.alt, 'Alt')}<td><input${attr('value', shown)} class="bg-bgcolor border-none w-16"${act({ name: A.setKey, args: { index }, event: 'keydown', fields: ['key'], prevent: true })}></td></tr>`
        })
        return html`<table><thead><tr><th>${language.hotkey}</th></tr></thead><tbody>${rows}</tbody></table>`
    })
}
