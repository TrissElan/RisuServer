// 채팅 좌측 사이드바의 모델·프롬프트 프리셋·페르소나 즉시 선택 패널.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/lib/SideBars/ModelBind.svelte, PromptBind.svelte
import { CHAT_BINDING_ACTION as A } from '../../app/actions/SideBars/ChatBindingActions'
import type { character, groupChat } from '../../domain/character'
import { findUnifiedModel } from '../../domain/unifiedModel'
import { act, each, EMPTY, html, icon } from '../core'
import type { Component, Html } from '../core'

export interface ChatBindingPanelProps {
    chara: character | groupChat
}

const SELECT_CLASS = 'risu-select w-full rounded-md border border-darkborderc bg-transparent px-2 py-1 text-xs text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200'
const ICON_BTN_CLASS = 'shrink-0 rounded-md border border-darkborderc bg-darkbutton p-1 text-textcolor2 hover:bg-selected hover:text-textcolor transition-colors duration-200'
const OPT_CLASS = 'bg-darkbg appearance-none'

export const ChatBindingPanel: Component<ChatBindingPanelProps> = async (props, ctx): Promise<Html> => {
    const db = ctx.getDatabase()
    if (!db) {
        return EMPTY
    }
    const { chara } = props
    const chat = chara.chats?.[chara.chatPage]
    const textModels = (db.unifiedModels ?? []).filter((m) => m.kind === 'text')
    const defaultMain = findUnifiedModel(db, db.unifiedModelSlots?.textMain, 'text')
    const defaultSub = findUnifiedModel(db, db.unifiedModelSlots?.textSub, 'text')
    const chatMain = chat?.unifiedModelBinding?.main ?? ''
    const chatSub = chat?.unifiedModelBinding?.sub ?? ''
    const presets = db.botPresets ?? []
    const presetId = db.botPresetsId ?? 0
    const personas = db.personas ?? []
    const personaId = db.selectedPersona ?? 0

    return html`<div class="mt-2 pt-2 border-t border-darkborderc flex flex-col gap-2 px-1"><div class="flex items-center justify-between"><span class="text-xs font-semibold text-textcolor2">모델 · 프리셋</span><a href="/settings" data-nav class="inline-flex items-center gap-1 text-xs text-textcolor2 hover:text-textcolor transition-colors">${icon('SlidersHorizontalIcon', { size: 12 })}<span>모델 관리</span></a></div><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">메인 모델</span><select class="${SELECT_CLASS}"${act({ name: A.setChatModel, event: 'change', args: { slot: 'main' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${chatMain === '' ? html` selected` : EMPTY}>기본값 (${defaultMain ? defaultMain.name : '미지정'})</option>${each(textModels, (m) => html`<option class="${OPT_CLASS}" value="${m.id}"${chatMain === m.id ? html` selected` : EMPTY}>${m.name}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">보조 모델 (요약 등)</span><select class="${SELECT_CLASS}"${act({ name: A.setChatModel, event: 'change', args: { slot: 'sub' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${chatSub === '' ? html` selected` : EMPTY}>기본값 (${defaultSub ? defaultSub.name : '미지정'})</option>${each(textModels, (m) => html`<option class="${OPT_CLASS}" value="${m.id}"${chatSub === m.id ? html` selected` : EMPTY}>${m.name}</option>`)}</select></label><div class="flex flex-col gap-1"><span class="text-xs text-textcolor2">프롬프트 프리셋</span><div class="flex items-center gap-1"><select class="flex-1 min-w-0 ${SELECT_CLASS}"${act({ name: A.selectPreset, event: 'change', value: 'self' })}>${each(presets, (p, i) => html`<option class="${OPT_CLASS}" value="${i}"${presetId === i ? html` selected` : EMPTY}>${p.name || `Preset ${i + 1}`}</option>`)}</select><button type="button" title="프리셋 관리" class="${ICON_BTN_CLASS}"${act({ name: A.openPresetList })}>${icon('FolderOpenIcon', { size: 14 })}</button></div></div><div class="flex flex-col gap-1"><span class="text-xs text-textcolor2">페르소나</span><div class="flex items-center gap-1"><select class="flex-1 min-w-0 ${SELECT_CLASS}"${act({ name: A.selectPersona, event: 'change', value: 'self' })}>${each(personas, (p, i) => html`<option class="${OPT_CLASS}" value="${i}"${personaId === i ? html` selected` : EMPTY}>${p.name || `Persona ${i + 1}`}</option>`)}</select><button type="button" title="페르소나 목록" class="${ICON_BTN_CLASS}"${act({ name: A.openPersonaList })}>${icon('UserIcon', { size: 14 })}</button></div></div></div>`
}
