// 채팅 말풍선 내부 삽화 카드 렌더링, 문단 사이/위/아래 배치 결합, 그림 설명 편집 모달.
import { CHAT_ACTION, chatIllustrationEditorState } from '../../../app/actions/ChatScreens/ChatActions'
import {
    normalizeIllustrationSettings,
    resolveIllustrationDisplayWidthPx,
    type IllustrationSettings,
    type MessageIllustration,
} from '../../../domain/illustration'
import { act, attr, each, EMPTY, html, icon, raw } from '../../core'
import type { Html, ViewContext } from '../../core'
import { BTN_DANGER, BTN_OUTLINED, BTN_PRIMARY, INPUT_CLASS, LABEL_CLASS, OPT_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../core/uiStyles'

async function renderIllustrationCard(
    item: MessageIllustration,
    idx: number,
    settings: IllustrationSettings,
    ctx: ViewContext,
): Promise<Html> {
    if (item.status === 'generating') {
        return html`<div class="my-3 rounded-md border border-darkborderc bg-darkbg px-4 py-3 flex items-center justify-between gap-3 text-sm text-textcolor2 max-w-[500px] mx-auto not-prose"><span class="flex items-center gap-2">${icon('Image', { size: 16 })}<span>삽화 생성 중...</span></span><button type="button" class="${BTN_DANGER} !px-2 !py-1 text-xs"${act({ name: CHAT_ACTION.deleteIllustration, args: { idx, illustrationId: item.id } })}>취소</button></div>`
    }

    if (item.status === 'error' || !item.assetId) {
        return html`<div class="my-3 rounded-md border border-draculared/50 bg-darkbg px-4 py-3 flex flex-col gap-2 text-sm max-w-[500px] mx-auto not-prose"><div class="text-draculared text-xs break-all">삽화 생성 실패: ${item.error || '알 수 없는 오류'}</div><div class="flex items-center justify-end gap-1.5"><button type="button" class="${BTN_OUTLINED} !px-2.5 !py-1 text-xs"${act({ name: CHAT_ACTION.regenerateIllustration, args: { idx, illustrationId: item.id }, detach: true })}>${icon('RefreshCw', { size: 13 })}<span>다시 시도</span></button><button type="button" class="${BTN_OUTLINED} !px-2.5 !py-1 text-xs"${act({ name: CHAT_ACTION.openIllustrationEditor, args: { idx, illustrationId: item.id } })}>${icon('Pencil', { size: 13 })}<span>설명 편집</span></button><button type="button" class="${BTN_DANGER} !px-2.5 !py-1 text-xs"${act({ name: CHAT_ACTION.deleteIllustration, args: { idx, illustrationId: item.id } })}>${icon('Trash2', { size: 13 })}<span>삭제</span></button></div></div>`
    }

    const url = (await ctx.services.getCharImage(item.assetId, 'plain')) || ''
    const maxPx = resolveIllustrationDisplayWidthPx(settings.displayWidth, item.width, item.height)
    const sizeLabel = `${item.width}×${item.height}`

    return html`<figure class="my-3 mx-auto flex flex-col rounded-md border border-darkborderc bg-darkbg overflow-hidden not-prose" style="width:100%;max-width:${maxPx}px">${url ? html`<a${attr('href', url)} target="_blank" rel="noopener noreferrer" class="block"><img${attr('src', url)} alt="삽화" class="block w-full h-auto" loading="lazy" /></a>` : html`<div class="p-6 text-center text-xs text-textcolor2">이미지를 불러올 수 없습니다.</div>`}<figcaption class="px-2.5 py-1.5 border-t border-darkborderc flex flex-wrap items-center justify-between gap-2 text-xs text-textcolor2"><span class="truncate">${sizeLabel}${item.model ? ` · ${item.model}` : ''}</span><span class="flex items-center gap-1.5"><button type="button" title="다시 그리기" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:bg-selected text-textcolor2 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.regenerateIllustration, args: { idx, illustrationId: item.id }, detach: true })}>${icon('RefreshCw', { size: 12 })}<span>재생성</span></button><button type="button" title="그림 설명 · 위치 편집" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:bg-selected text-textcolor2 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.openIllustrationEditor, args: { idx, illustrationId: item.id } })}>${icon('Pencil', { size: 12 })}<span>편집</span></button><button type="button" title="삽화 삭제" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:border-draculared/60 text-textcolor2 hover:text-draculared transition-colors"${act({ name: CHAT_ACTION.deleteIllustration, args: { idx, illustrationId: item.id } })}>${icon('Trash2', { size: 12 })}</button></span></figcaption></figure>`
}

// 본문 HTML과 메시지 삽화들을 설정된 표시 위치(문단 사이 / 본문 위 / 본문 아래)에 맞춰 결합한다.
export async function composeBodyWithIllustrations(
    body: Html,
    illustrations: readonly MessageIllustration[] | undefined,
    idx: number,
    ctx: ViewContext,
): Promise<Html> {
    if (!illustrations || illustrations.length === 0 || idx < 0) {
        return body
    }
    const db = ctx.getDatabase()
    const settings = normalizeIllustrationSettings(db?.illustrationSettings)

    const renderedCards = await Promise.all(
        illustrations.map(async (item) => ({
            item,
            card: await renderIllustrationCard(item, idx, settings, ctx),
        })),
    )

    if (settings.placement === 'top') {
        return html`${renderedCards.map((x) => x.card)}${body}`
    }

    if (settings.placement === 'bottom') {
        return html`${body}${renderedCards.map((x) => x.card)}`
    }

    // placement === 'paragraph': 각 삽화의 afterParagraph 번호에 해당하는 </p> 직후에 끼워 넣는다.
    const byParagraph = new Map<number, string[]>()
    const trailing: Html[] = []
    for (const entry of renderedCards) {
        const p = entry.item.afterParagraph
        if (typeof p === 'number' && Number.isInteger(p) && p >= 1) {
            const list = byParagraph.get(p) ?? []
            list.push(entry.card.html)
            byParagraph.set(p, list)
        } else {
            trailing.push(entry.card)
        }
    }

    if (byParagraph.size === 0) {
        return html`${body}${trailing}`
    }

    let paraCount = 0
    const inserted = new Set<number>()
    const mergedHtml = body.html.replace(/<\/p>/gi, (match) => {
        paraCount += 1
        const cards = byParagraph.get(paraCount)
        if (!cards || cards.length === 0) {
            return match
        }
        inserted.add(paraCount)
        return `${match}${cards.join('')}`
    })

    // 본문 문단 수보다 큰 번호로 지정된 삽화는 누락되지 않도록 말풍선 아래에 이어 붙인다.
    const leftover: Html[] = []
    for (const [pNum, cards] of byParagraph) {
        if (!inserted.has(pNum)) {
            for (const c of cards) {
                leftover.push(raw(c))
            }
        }
    }

    return html`${raw(mergedHtml)}${leftover}${trailing}`
}

export function renderIllustrationEditModal(idx: number, ctx: ViewContext): Html {
    const draft = chatIllustrationEditorState(ctx.local).draft.get()
    if (!draft || draft.idx !== idx) {
        return EMPTY
    }
    const db = ctx.getDatabase()
    const settings = normalizeIllustrationSettings(db?.illustrationSettings)
    const orientations = [
        { value: 'portrait', label: '세로 (832 × 1216)' },
        { value: 'square', label: '사각 (1024 × 1024)' },
        { value: 'landscape', label: '가로 (1216 × 832)' },
    ]
    return html`<div class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" data-portal="illustration-editor"><div class="w-full max-w-xl rounded-md border border-darkborderc bg-bgcolor text-textcolor p-4 flex flex-col gap-3 max-h-[90vh] overflow-y-auto"><div class="flex items-center justify-between gap-2 pb-2 border-b border-darkborderc"><h3 class="text-base font-semibold text-textcolor">삽화 그림 설명 · 위치 편집</h3><button type="button" class="p-1 text-textcolor2 hover:text-textcolor"${act({ name: CHAT_ACTION.closeIllustrationEditor })}>${icon('X', { size: 18 })}</button></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">긍정 프롬프트 (장면 · 인물 설명)</span><textarea rows="4" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'input', args: { field: 'basePrompt' }, value: 'self' })}>${draft.basePrompt}</textarea></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">부정 프롬프트 (제외할 요소)</span><textarea rows="2" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'input', args: { field: 'globalUc' }, value: 'self' })}>${draft.globalUc}</textarea></label><div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">방향</span><select class="${SELECT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'change', args: { field: 'orientation' }, value: 'self' })}>${each(orientations, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${draft.orientation === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">삽입 문단 번호 (비우면 하단)</span><input type="number" min="1" value="${draft.afterParagraph}" placeholder="예: 2" class="${INPUT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'input', args: { field: 'afterParagraph' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">그림체 프리셋</span><select class="${SELECT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'change', args: { field: 'stylePresetId' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${draft.stylePresetId === '' ? html` selected` : EMPTY}>사용 안 함</option>${each(settings.stylePresets, (p) => html`<option class="${OPT_CLASS}" value="${p.id}"${draft.stylePresetId === p.id ? html` selected` : EMPTY}>${p.name}</option>`)}</select></label></div><div class="flex items-center justify-end gap-2 pt-2 border-t border-darkborderc"><button type="button" class="${BTN_OUTLINED}"${act({ name: CHAT_ACTION.closeIllustrationEditor })}>취소</button><button type="button" class="${BTN_PRIMARY}"${act({ name: CHAT_ACTION.saveIllustrationEdit, detach: true })}>${icon('RefreshCw', { size: 14 })}<span>적용 후 재생성</span></button></div></div></div>`
}
