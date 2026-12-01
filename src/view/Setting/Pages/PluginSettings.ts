// 원본: reference/src/lib/Setting/Pages/PluginSettings.svelte (전체)
//
// 플러그인 설정 쪽. 동작과 지역 상태(showParams, 업데이트 확인 결과)는 src/app/actions/Setting/Pages/Plugin/PluginSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 옮긴 방식
// - {#await checkPluginUpdate(plugin) then updateInfo} 는 서버가 기다릴 수 없는 바깥 요청이라(그리는 중에 요청을 보내지 않는다) 효과가 받아 지역 상태(updates)에 둔 결과를 읽는다.
//   확인이 끝나기 전에는 업데이트 단추가 없다(원본의 await 가 끝나기 전과 같다).
// - 플러그인 줄 div 의 onclick(인자 칸을 펴고 접기)은 안쪽 단추의 클릭도 위로 올라와 받는다(원본의 이벤트 전달과 같다. 브라우저가 요소마다 올라가며 보낸다).
// - 선택 인자의 <OptionInput> 안 글자는 원본이 변수 a 가 아니라 글자 'a' 를 그대로 적어 두었다(원본 171행). 그대로 둔다.
// - hotReloading 은 서버 전체 스토어이다(핫 리로드 중인 플러그인 이름. src/app/session/sharedStores.ts).
// - 인자 칸마다 TextAreaInput 에 서버만 쓰는 instance 를 준다.
import {
    PLUGIN_SETTINGS, PLUGIN_SETTINGS_ACTION as A, pluginSettingsLocalState, radioOptions,
} from '../../../app/actions/Setting/Pages/Plugin/PluginSettingsActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import type { RisuPlugin } from '../../../domain/plugin'
import { act, attr, dep, each, EMPTY, html, icon, regionId, when } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

// 원본 144-239행: 인자 하나
async function renderArgument(plugin: RisuPlugin, index: number, arg: string, c: ViewContext): Promise<Html> {
    const language = c.language
    const meta = plugin?.argMeta?.[arg]
    const base = { index, name: plugin.name, arg }
    const type = plugin.arguments[arg]
    const value = plugin.realArg[arg]

    let divider: Html = EMPTY
    if (typeof meta?.divider === 'string') {
        divider = meta.divider
            ? html`<div class="flex items-center mt-6"><div aria-hidden="true" class="w-full border-t border-darkborderc"></div><div class="relative flex justify-center"><span class="px-2 text-sm text-textarea text-nowrap">${meta.divider}</span></div><div aria-hidden="true" class="w-full border-t border-darkborderc"></div></div>`
            : html`<div aria-hidden="true" class="w-full border-t border-darkborderc mt-6"></div>`
    }
    const title = html`<span class="mb-2 mt-6">${meta?.name || arg}</span>`
    const description = meta?.description ? html`<span class="mb-2 text-sm text-textcolor2">${meta.description}</span>` : EMPTY

    let input: Html = EMPTY
    if (Array.isArray(type)) {
        const options = await Promise.all(type.map((a) => OptionInput({ value: a, bound: value === a, children: html`a` }, c)))
        input = await SelectInput({ className: 'mt-2 mb-4', value: value as string, bind: { name: A.setArgSelect, args: base }, children: html`${options}` }, c)
    } else if (type === 'string') {
        if (meta?.textarea) {
            input = await TextAreaInput({ value: value as string, bind: { name: A.setArgText, args: base }, placeholder: meta?.placeholder, instance: instanceKey(`plugin/${index}/${arg}`) }, c)
        } else if (meta?.radio) {
            input = html`${await Promise.all(radioOptions(meta.radio).map((option) => CheckInput({
                check: value === option.value, onChange: { name: A.setArgTextRadio, args: { ...base, option: option.value } }, margin: false, name: option.label,
            }, c)))}`
        } else {
            input = await TextInput({ value: value as string, bind: { name: A.setArgText, args: base }, placeholder: meta?.placeholder }, c)
        }
    } else if (type === 'int') {
        if (meta?.checkbox) {
            input = await CheckInput({
                check: value === '1', onChange: { name: A.setArgCheckbox, args: base }, margin: false, name: meta.checkbox === '1' ? language.enable : meta.checkbox,
            }, c)
        } else if (meta?.radio) {
            input = html`${await Promise.all(radioOptions(meta.radio).map((option) => CheckInput({
                check: value === parseInt(option.value), onChange: { name: A.setArgIntRadio, args: { ...base, option: option.value } }, margin: false, name: option.label,
            }, c)))}`
        } else {
            input = await NumberInput({ value: value as number, bind: { name: A.setArgNumber, args: base }, placeholder: meta?.placeholder }, c)
        }
    }
    return html`${divider}${title}${description}${input}`
}

export const PluginSettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLUGIN_SETTINGS), [
        dep.db, dep.local(PLUGIN_SETTINGS), dep.shared('hotReloading'), dep.shared('textAreaSize'), dep.shared('textAreaTextSize'), dep.session('disableHighlight'),
    ], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const state = pluginSettingsLocalState(c.local)
        const showParams = state.showParams.indexes
        const updates = state.updates.byName
        const hot = c.stores.hotReloading.get()
        const plugins = db.plugins ?? []

        const rows = await Promise.all(plugins.map(async (plugin, i) => {
            const base = { index: i, name: plugin.name }
            const links = each(plugin.customLink, (link) =>
                when(typeof link.link === 'string' && (link.link.startsWith('http://') || link.link.startsWith('https://')),
                    () => html`<a${attr('href', link.link)} target="_blank" rel="nofollow noopener noreferrer" class="text-textcolor2 hover:text-textcolor cursor-pointer"${attr('title', link.hoverText)}>${icon('LinkIcon')}</a>`))
            const updateInfo = plugin.updateURL ? updates[plugin.name] : null
            const head = html`<div class="flex gap-2" aria-labelledby="show-params" role="button" tabindex="0"${act({ name: A.toggleParams, args: { index: i } })}><div class="font-bold grow"><span>${plugin.displayName ?? plugin.name}</span> ${when(hot.includes(plugin.name), () => html`<span class="text-sm rounded bg-amber-700 ml-2 px-2 py-1 text-white">Hot</span>`)}</div>${when(plugin.version === 2 || plugin.version === '2.1', () => html`<button class="text-yellow-400 hover:gray-200 cursor-pointer"${act({ name: A.showV2Warning })}>${icon('TriangleAlert')}</button>`)}${links}${when(updateInfo, () => html`<button class="text-green-400 hover:gray-200 cursor-pointer"${act({ name: A.update, args: base })}>${icon('PlusIcon')}</button>`)}<button class="textcolor2 hover:gray-200 cursor-pointer"${act({ name: A.togglePower, args: base, prevent: true })}>${plugin.enabled ? icon('PowerIcon') : icon('PowerOffIcon')}</button><button class="textcolor2 hover:gray-200 cursor-pointer"${act({ name: A.remove, args: base })}>${icon('TrashIcon')}</button></div>`

            let tail: Html = EMPTY
            if (plugin.version === 1) {
                tail = html`<span class="text-draculared text-xs">${language.pluginVersionWarn.replace('{{plugin_version}}', 'API V1').replace('{{required_version}}', 'API V3')}</span>`
            } else if (Object.keys(plugin.arguments).filter((a) => !a.startsWith('hidden_')).length > 0 && showParams.includes(i)) {
                const args = await Promise.all(Object.keys(plugin.arguments).filter((a) => !a.startsWith('hidden_')).map((a) => renderArgument(plugin, i, a, c)))
                tail = html`<div class="flex flex-col mt-2 bg-dark-900/50 p-3">${args}</div>`
            }
            return html`${when(i !== 0, () => html`<div class="border-darkborderc mt-2 mb-2 w-full border-solid border-b-1 seperator"></div>`)}${head}${tail}`
        }))

        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.plugin}</h2><span class="text-draculared text-xs mb-4">${language.pluginWarn}</span><div class="border-solid border-darkborderc p-2 flex flex-col border-1">${when(!db.plugins || db.plugins.length === 0, () => html`<span class="text-textcolor2">${language.noPlugins}</span>`)}${rows}</div><div class="text-textcolor2 mt-2 flex gap-2"><button${act({ name: A.importPlugin })} class="hover:text-textcolor cursor-pointer">${icon('PlusIcon')}</button><button${act({ name: A.pluginTools })} class="hover:text-textcolor cursor-pointer">${icon('CodeXmlIcon')}</button></div>`
    })
}
