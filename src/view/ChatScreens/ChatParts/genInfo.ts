// 원본: reference/src/lib/ChatScreens/Chat.svelte:447-496 (genInfo 스니펫)
import type { ActionValue } from '../../../app/session/actions'
import { act, html, icon, EMPTY } from '../../core'
import type { Html, ViewContext } from '../../core'
import { CHAT_ACTION } from '../../../app/actions/ChatScreens/ChatActions'
import { findUnifiedModel } from '../../../domain/unifiedModel'
import type { ChatProps, ChatState } from './types'

export function renderGenInfo(props: ChatProps, ctx: ViewContext, state: ChatState): Html {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const parts: Html[] = []

    // 원본: 449-467 (생성 정보 단추)
    if (props.messageGenerationInfo && (db.requestInfoInsideChat || ctx.services.aiLawApplies())) {
        const rawModel = props.messageGenerationInfo.model ?? ''
        let label = ''
        if (rawModel.startsWith('unified:::')) {
            const um = findUnifiedModel(db, rawModel.slice('unified:::'.length))
            label = um?.name || um?.model || rawModel.slice('unified:::'.length)
        } else {
            const modelInfo = ctx.services.getModelInfo(rawModel)
            const shortName = modelInfo.shortName ?? modelInfo.name ?? ''
            label = shortName.charAt(0).toUpperCase() + shortName.slice(1)
        }
        const genInfoArgs: ActionValue = idx < 0
            ? { idx, genInfo: props.messageGenerationInfo as unknown as ActionValue }
            : { idx }
        parts.push(html`<button class="text-xs px-1.5 py-0.5 text-textcolor2 border border-darkborderc hover:ring-darkbutton hover:ring-2 rounded-md hover:text-textcolor transition-all inline-flex justify-center items-center"${act({ name: CHAT_ACTION.showGenerationInfo, args: genInfoArgs })}>${icon('BotIcon', { size: 16 })}<span class="ml-1">${label}</span></button>`)
    }

    // 원본: 469-494 (번역 다시 하기, 번역 고치기 단추)
    if (db.translatorType === 'llm' && state.translated) {
        const retranslateDisabled = state.translationViewControlsDisabled
        const editDisabled = state.translationEditControlDisabled
        parts.push(html`<button class="text-xs px-1.5 py-0.5 text-textcolor2 border border-darkborderc rounded-md transition-all inline-flex justify-center items-center ${retranslateDisabled ? 'opacity-50 cursor-not-allowed' : 'hover:ring-darkbutton hover:ring-2 hover:text-textcolor'}"${retranslateDisabled ? html` disabled` : ''}${act({ name: CHAT_ACTION.requestRetranslation, args: { idx } })}>${icon('RefreshCcwIcon', { size: 16 })}<span class="ml-1">${ctx.language.retranslate}</span></button>`)
        const editLabel = state.editTranslationMode ? ctx.language.editTranslationSave : ctx.language.editTranslation
        const editClass = state.editTranslationMode
            ? 'text-blue-400 hover:ring-darkbutton hover:ring-2 hover:text-textcolor'
            : editDisabled ? 'text-textcolor2 opacity-50 cursor-not-allowed' : 'text-textcolor2 hover:ring-darkbutton hover:ring-2 hover:text-textcolor'
        const editAction = state.editTranslationMode
            ? act({ name: CHAT_ACTION.saveTranslationEdit, args: { idx, text: '' } })
            : act({ name: CHAT_ACTION.loadTranslationForEdit, args: { idx, firstMessage: props.firstMessage ?? false } })
        parts.push(html`<button class="text-xs px-1.5 py-0.5 border border-darkborderc rounded-md transition-all inline-flex justify-center items-center ${editClass}"${editDisabled ? html` disabled` : ''}${editAction}>${icon('PencilIcon', { size: 16 })}<span class="ml-1">${editLabel}</span></button>`)
    }

    if (parts.length === 0) {
        return EMPTY
    }
    return html`<div class="flex flex-wrap items-center justify-end gap-1.5">${parts}</div>`
}
