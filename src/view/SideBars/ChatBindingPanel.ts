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
    const memoryHref = `/chat/${encodeURIComponent(chara.chaId)}/memory`

    return html`<div class="mt-2 pt-2 border-t border-selected flex flex-col gap-2 px-1"><div class="flex items-center justify-between"><span class="text-[11px] font-semibold text-textcolor2">모델 · 프리셋</span><a href="/settings" data-nav class="inline-flex items-center gap-1 text-[11px] text-textcolor2 hover:text-textcolor">${icon('SlidersHorizontalIcon', { size: 12 })}<span>모델 관리</span></a></div><label class="flex flex-col gap-0.5"><span class="text-[11px] text-textcolor2">메인 모델</span><select class="w-full rounded-md border border-darkborderc bg-bgcolor px-2 py-1 text-xs text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setChatModel, event: 'change', args: { slot: 'main' }, value: 'self' })}><option value=""${chatMain === '' ? html` selected` : EMPTY}>기본값 (${defaultMain ? defaultMain.name : '미지정'})</option>${each(textModels, (m) => html`<option value="${m.id}"${chatMain === m.id ? html` selected` : EMPTY}>${m.name}</option>`)}</select></label><label class="flex flex-col gap-0.5"><span class="text-[11px] text-textcolor2">보조 모델 (요약 등)</span><select class="w-full rounded-md border border-darkborderc bg-bgcolor px-2 py-1 text-xs text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setChatModel, event: 'change', args: { slot: 'sub' }, value: 'self' })}><option value=""${chatSub === '' ? html` selected` : EMPTY}>기본값 (${defaultSub ? defaultSub.name : '미지정'})</option>${each(textModels, (m) => html`<option value="${m.id}"${chatSub === m.id ? html` selected` : EMPTY}>${m.name}</option>`)}</select></label><div class="flex flex-col gap-0.5"><span class="text-[11px] text-textcolor2">프롬프트 프리셋</span><div class="flex items-center gap-1"><select class="flex-1 min-w-0 rounded-md border border-darkborderc bg-bgcolor px-2 py-1 text-xs text-textcolor focus:border-selected focus:outline-none"${act({ name: A.selectPreset, event: 'change', value: 'self' })}>${each(presets, (p, i) => html`<option value="${i}"${presetId === i ? html` selected` : EMPTY}>${p.name || `Preset ${i + 1}`}</option>`)}</select><button type="button" title="프리셋 관리" class="shrink-0 rounded-md border border-darkborderc bg-bgcolor p-1 text-textcolor2 hover:text-textcolor hover:border-selected"${act({ name: A.openPresetList })}>${icon('FolderOpenIcon', { size: 14 })}</button></div></div><div class="flex flex-col gap-0.5"><span class="text-[11px] text-textcolor2">페르소나</span><div class="flex items-center gap-1"><select class="flex-1 min-w-0 rounded-md border border-darkborderc bg-bgcolor px-2 py-1 text-xs text-textcolor focus:border-selected focus:outline-none"${act({ name: A.selectPersona, event: 'change', value: 'self' })}>${each(personas, (p, i) => html`<option value="${i}"${personaId === i ? html` selected` : EMPTY}>${p.name || `Persona ${i + 1}`}</option>`)}</select><button type="button" title="페르소나 목록" class="shrink-0 rounded-md border border-darkborderc bg-bgcolor p-1 text-textcolor2 hover:text-textcolor hover:border-selected"${act({ name: A.openPersonaList })}>${icon('UserIcon', { size: 14 })}</button></div></div><div class="flex items-center gap-1.5 pt-0.5"><a href="/" data-nav class="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-darkborderc bg-bgcolor px-2 py-1 text-[11px] text-textcolor2 hover:text-textcolor hover:border-selected">${icon('HomeIcon', { size: 12 })}<span>홈</span></a><a href="${memoryHref}" data-nav class="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-darkborderc bg-bgcolor px-2 py-1 text-[11px] text-textcolor2 hover:text-textcolor hover:border-selected">${icon('BrainIcon', { size: 12 })}<span>HypaV3 메모리</span></a></div></div>`
}
