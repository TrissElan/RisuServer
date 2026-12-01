// 원본: reference/src/lib/Setting/Pages/Language/TranslatorPresetSettings.svelte (전체)
//
// 번역 프리셋 고르기·편집. 동작은 src/app/actions/Setting/Pages/Language/TranslatorPresetSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// - 원본 svelte 는 형제 노드 사이의 줄바꿈을 한 칸 공백으로 남긴다. 형제 사이에 한 칸씩 둔다.
// - 프리셋 select 는 원본이 SelectInput 이 아니라 직접 쓴 <select> 이다. option 의 선택은 OptionInput 의 bound 로 나타낸다.
// - 원본의 normalizeTranslatorPresets, syncCurrentTranslatorPreset 은 동작 안에서 부른다(src/domain/translator).
// - 브라우저 안에서 도는 번역기(Bergamot 등)의 선택지는 이 컴포넌트에 없다(설정 항목 데이터 languageSettingsData 쪽 일이다).
import { TRANSLATOR_PRESET_SETTINGS, TRANSLATOR_PRESET_SETTINGS_ACTION as A } from '../../../../app/actions/Setting/Pages/Language/TranslatorPresetSettingsActions'
import { defaultTranslatorPrompt } from '../../../../domain/translator'
import { act, dep, EMPTY, html, icon, regionId } from '../../../core'
import type { Component, Html } from '../../../core'
import { Help } from '../../../Others/Help'
import { NumberInput } from '../../../UI/GUI/NumberInput'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { TextAreaInput } from '../../../UI/GUI/TextAreaInput'

const ICON_BUTTON = 'mr-2 text-textcolor2 hover:text-green-500 cursor-pointer'

export const TranslatorPresetSettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(TRANSLATOR_PRESET_SETTINGS), [dep.db], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const presets = db.translatorPresets
        const options = await Promise.all((presets ?? []).map((preset, i) =>
            OptionInput({ value: i, bound: db.translatorPresetId === i, children: html`${preset.name}` }, c)))
        const select = html`<select class="risu-select border border-darkborderc focus:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200 text-md px-4 py-2 mb-1"${act({ name: A.selectPreset, event: 'change', value: 'self' })}>${options}</select>`
        const button = (name: string, iconName: string) => html`<button class="${ICON_BUTTON}"${act({ name })}>${icon(iconName, { size: 24 })}</button>`
        const preset = presets?.[db.translatorPresetId]
        let editor: Html = EMPTY
        if (preset) {
            const maxResponse = await NumberInput({ min: 0, max: 2048, marginBottom: true, value: preset.maxResponse, bind: { name: A.setMaxResponse } }, c)
            const help = await Help({ key: 'translatorPrompt' }, c)
            const prompt = await TextAreaInput({ value: preset.prompt, bind: { name: A.setPrompt }, placeholder: defaultTranslatorPrompt, instance: 'translatorPrompt' }, c)
            editor = html`<span class="text-textcolor mt-4">${language.translationResponseSize}</span> ${maxResponse} <span class="text-textcolor mt-4">${language.translatorPrompt} ${help}</span> ${prompt}`
        }
        return html`<span class="text-textcolor mt-4">Preset</span> ${select} <div class="flex items-center mb-4">${button(A.add, 'PlusIcon')} ${button(A.rename, 'PencilIcon')} ${button(A.remove, 'TrashIcon')} <div class="ml-2 mr-4 w-px h-full bg-darkborderc"></div> ${button(A.exportPreset, 'DownloadIcon')} ${button(A.importPreset, 'HardDriveUploadIcon')}</div> ${editor}`
    })
}
