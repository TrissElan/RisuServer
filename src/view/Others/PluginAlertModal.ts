// 원본: reference/src/lib/Others/PluginAlertModal.svelte (전체)
//
// 원본의 두 단추(onclick)는 동작이다(src/app/session/pluginAlertModalActions.ts).
// 바깥 <details> 에 <summary> 가 없는 것, 안쪽 <details> 가 같은 class 인 것도 원본 마크업 그대로이다.
import { PLUGIN_ALERT_MODAL_ACTION } from '../../app/session/pluginAlertModalActions'
import { act, each, EMPTY, html } from '../core'
import type { Component } from '../core'

// 원본: reference/src/lib/Others/PluginAlertModal.svelte:5-21 ($derived.by reasons) 와 23-60 (마크업)
export const PluginAlertModal: Component = async (_props, ctx) => {
    const store = ctx.stores.pluginAlertModalStore
    const language = ctx.language

    let v = store.errors.map((error) => [
        language.pluginRisksInuserFriendly[error.userAlertKey],
        language.pluginRisksInuserFriendlyDesc[error.userAlertKey],
    ] as [string, string])

    //find duplicates and remove them
    v = v.filter((item) => {
        const key = item[0]
        const index = v.findIndex((i) => i[0] === key)
        return index === v.indexOf(item)
    })
    const reasons = v

    if (!store.open) {
        return EMPTY
    }
    return html`<dialog open="" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"><div class="bg-orange-800 rounded-lg shadow-xl max-w-md w-full p-6"><h2 class="text-xl font-bold mb-4 text-textcolor">${language.pluginRiskDetectedAlert}</h2><ul class="list-disc list-inside mb-4 space-y-2 text-gray-300">${each(reasons, (reason) => html`<li>${reason[0]}</li><ul><li class="ml-4 text-sm italic">${reason[1]}</li></ul>`)}</ul><details class="mb-4 text-gray-200"><details class="mb-4 text-gray-200"><summary class="cursor-pointer text-gray-200 mb-2">Dev Info</summary>${each(store.errors, (error) => html`<p class="text-gray-200">${error.message}</p>`)}</details><button class="text-gray-200"${act({ name: PLUGIN_ALERT_MODAL_ACTION.continueAnyway })}>${language.continueAnyway}</button></details><button class="w-full bg-gray-700 hover:bg-gray-600 text-gray-100 font-semibold py-2 px-4 rounded-sm transition-colors"${act({ name: PLUGIN_ALERT_MODAL_ACTION.doNotInstall })}>${language.doNotInstall}</button></div></dialog>`
}
