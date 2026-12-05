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
    const variants = item.variants ?? []
    const variantCount = variants.length
    const activeIdx = variantCount > 0
        ? (typeof item.selectedVariant === 'number' && item.selectedVariant >= 0 && item.selectedVariant < variantCount
            ? item.selectedVariant
            : variantCount - 1)
        : 0
    const variantControls = variantCount > 1
        ? html`<span class="inline-flex items-center gap-0.5 rounded border border-darkborderc bg-bgcolor/60 px-1 py-0.5"><button type="button" title="이전 후보" class="px-1 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.selectIllustrationVariant, args: { idx, illustrationId: item.id, delta: -1 } })}>${icon('ChevronLeft', { size: 12 })}</button><span class="px-1 font-mono text-[11px] text-textcolor">${activeIdx + 1}/${variantCount}</span><button type="button" title="다음 후보" class="px-1 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.selectIllustrationVariant, args: { idx, illustrationId: item.id, delta: 1 } })}>${icon('ChevronRight', { size: 12 })}</button></span>`
        : EMPTY

    return html`<figure class="my-3 mx-auto flex flex-col rounded-md border border-darkborderc bg-darkbg overflow-hidden not-prose" style="width:100%;max-width:${maxPx}px">${url ? html`<a${attr('href', url)} target="_blank" rel="noopener noreferrer" class="block"><img${attr('src', url)} alt="삽화" class="block w-full h-auto" loading="lazy" /></a>` : html`<div class="p-6 text-center text-xs text-textcolor2">이미지를 불러올 수 없습니다.</div>`}<figcaption class="px-2.5 py-1.5 border-t border-darkborderc flex flex-wrap items-center justify-between gap-2 text-xs text-textcolor2"><span class="truncate">${sizeLabel}${item.model ? ` · ${item.model}` : ''}</span><span class="flex flex-wrap items-center gap-1.5">${variantControls}<button type="button" title="현재 설정·프리셋·지시문으로 그림 설명 AI부터 새로 뽑아 그리기" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:bg-selected text-textcolor2 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.redraftIllustration, args: { idx, illustrationId: item.id }, detach: true })}>${icon('Sparkles', { size: 12 })}<span>설명 재작성</span></button><button type="button" title="같은 설명으로 다시 그리기 (이전 그림은 후보로 보관)" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:bg-selected text-textcolor2 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.regenerateIllustration, args: { idx, illustrationId: item.id }, detach: true })}>${icon('RefreshCw', { size: 12 })}<span>재생성</span></button><button type="button" title="그림 설명 · 인물 · 위치 편집" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:bg-selected text-textcolor2 hover:text-textcolor transition-colors"${act({ name: CHAT_ACTION.openIllustrationEditor, args: { idx, illustrationId: item.id } })}>${icon('Pencil', { size: 12 })}<span>편집</span></button><button type="button" title="삽화 삭제" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-darkborderc hover:border-draculared/60 text-textcolor2 hover:text-draculared transition-colors"${act({ name: CHAT_ACTION.deleteIllustration, args: { idx, illustrationId: item.id } })}>${icon('Trash2', { size: 12 })}</button></span></figcaption></figure>`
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
    const charsSection = html`<div class="flex flex-col gap-2 rounded-md border border-darkborderc bg-darkbg/60 p-3"><div class="flex items-center justify-between gap-2"><span class="text-xs font-semibold text-textcolor">등장인물별 프롬프트 · 좌표 (${draft.characters.length}명)</span><button type="button" class="${BTN_OUTLINED} !px-2 !py-1 text-xs"${act({ name: CHAT_ACTION.addIllustrationDraftCharacter })}>${icon('Plus', { size: 12 })}<span>인물 추가</span></button></div>${draft.characters.length === 0 ? html`<p class="text-xs text-textcolor2">등록된 인물 슬롯이 없습니다. 필요하면 인물을 추가해 외형·복장·위치 좌표를 분리 지정하세요.</p>` : each(draft.characters, (c, charIdx) => html`<div class="rounded-md border border-darkborderc bg-bgcolor p-2.5 flex flex-col gap-2"><div class="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"><label class="flex flex-col gap-1 sm:col-span-2"><span class="${LABEL_CLASS}">이름</span><input type="text" value="${c.name}" placeholder="예: 앨리스" class="${INPUT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftCharacterField, event: 'input', args: { charIdx, field: 'name' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">X 좌표 (0.05~0.95)</span><input type="number" step="0.05" min="0.05" max="0.95" value="${c.x}" placeholder="0.5" class="${INPUT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftCharacterField, event: 'input', args: { charIdx, field: 'x' }, value: 'self' })} /></label><div class="flex items-end gap-1.5"><label class="flex flex-col gap-1 flex-1"><span class="${LABEL_CLASS}">Y 좌표</span><input type="number" step="0.05" min="0.05" max="0.95" value="${c.y}" placeholder="0.5" class="${INPUT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftCharacterField, event: 'input', args: { charIdx, field: 'y' }, value: 'self' })} /></label><button type="button" title="인물 제거" class="${BTN_DANGER} !px-2 !py-2 shrink-0"${act({ name: CHAT_ACTION.removeIllustrationDraftCharacter, args: { charIdx } })}>${icon('Trash2', { size: 13 })}</button></div></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">인물 긍정 태그 (외형 · 복장 · 표정 · 자세)</span><textarea rows="2" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: CHAT_ACTION.setIllustrationDraftCharacterField, event: 'input', args: { charIdx, field: 'prompt' }, value: 'self' })}>${c.prompt}</textarea></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">인물 부정 태그</span><input type="text" value="${c.uc}" placeholder="이 인물에서 제외할 태그" class="${INPUT_CLASS} font-mono text-xs"${act({ name: CHAT_ACTION.setIllustrationDraftCharacterField, event: 'input', args: { charIdx, field: 'uc' }, value: 'self' })} /></label></div>`)}</div>`

    const finalPreview = draft.finalBasePrompt
        ? html`<details class="rounded-md border border-darkborderc bg-darkbg/50 px-3 py-2 text-xs text-textcolor2"><summary class="cursor-pointer font-semibold text-textcolor select-none">마지막 생성 시 NovelAI로 실제 전송된 최종 프롬프트 보기</summary><div class="mt-2 flex flex-col gap-2"><div><div class="font-semibold text-textcolor2 mb-0.5">최종 긍정 (프리셋·추가태그·보정 반영)</div><pre class="whitespace-pre-wrap break-all font-mono bg-bgcolor border border-darkborderc rounded p-2 text-[11px] text-textcolor">${draft.finalBasePrompt}</pre></div>${draft.finalGlobalUc ? html`<div><div class="font-semibold text-textcolor2 mb-0.5">최종 부정</div><pre class="whitespace-pre-wrap break-all font-mono bg-bgcolor border border-darkborderc rounded p-2 text-[11px] text-textcolor">${draft.finalGlobalUc}</pre></div>` : EMPTY}${draft.finalCharacters && draft.finalCharacters.length > 0 ? html`<div><div class="font-semibold text-textcolor2 mb-0.5">최종 인물별 슬롯</div>${each(draft.finalCharacters, (fc, i) => html`<pre class="whitespace-pre-wrap break-all font-mono bg-bgcolor border border-darkborderc rounded p-2 mb-1 text-[11px] text-textcolor">[#${i + 1}${fc.name ? ` ${fc.name}` : ''}${fc.center ? ` (${fc.center.x}, ${fc.center.y})` : ''}]\n+ ${fc.prompt}${fc.uc ? `\n- ${fc.uc}` : ''}</pre>`)}</div>` : EMPTY}</div></details>`
        : EMPTY

    return html`<div class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" data-portal="illustration-editor"><div class="w-full max-w-2xl rounded-md border border-darkborderc bg-bgcolor text-textcolor p-4 flex flex-col gap-3 max-h-[90vh] overflow-y-auto"><div class="flex items-center justify-between gap-2 pb-2 border-b border-darkborderc"><h3 class="text-base font-semibold text-textcolor">삽화 그림 설명 · 인물 · 위치 편집</h3><button type="button" class="p-1 text-textcolor2 hover:text-textcolor"${act({ name: CHAT_ACTION.closeIllustrationEditor })}>${icon('X', { size: 18 })}</button></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">전체 장면 · 배경 긍정 태그</span><textarea rows="3" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'input', args: { field: 'basePrompt' }, value: 'self' })}>${draft.basePrompt}</textarea></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">전체 부정 태그 (장면별 제외 요소)</span><textarea rows="2" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'input', args: { field: 'globalUc' }, value: 'self' })}>${draft.globalUc}</textarea></label>${charsSection}<div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">방향</span><select class="${SELECT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'change', args: { field: 'orientation' }, value: 'self' })}>${each(orientations, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${draft.orientation === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">삽입 문단 번호 (비우면 하단)</span><input type="number" min="1" value="${draft.afterParagraph}" placeholder="예: 2" class="${INPUT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'input', args: { field: 'afterParagraph' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">그림체 프리셋</span><select class="${SELECT_CLASS}"${act({ name: CHAT_ACTION.setIllustrationDraftField, event: 'change', args: { field: 'stylePresetId' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${draft.stylePresetId === '' ? html` selected` : EMPTY}>사용 안 함</option>${each(settings.stylePresets, (p) => html`<option class="${OPT_CLASS}" value="${p.id}"${draft.stylePresetId === p.id ? html` selected` : EMPTY}>${p.name}</option>`)}</select></label></div>${finalPreview}<div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-darkborderc"><button type="button" title="입력한 문단 번호 장면으로 새 삽화를 추가 생성합니다" class="${BTN_OUTLINED}"${act({ name: CHAT_ACTION.generateIllustrationAtDraftParagraph, detach: true })}>${icon('Image', { size: 14 })}<span>이 문단에 새 삽화 추가</span></button><div class="flex items-center gap-2"><button type="button" class="${BTN_OUTLINED}"${act({ name: CHAT_ACTION.closeIllustrationEditor })}>취소</button><button type="button" class="${BTN_PRIMARY}"${act({ name: CHAT_ACTION.saveIllustrationEdit, detach: true })}>${icon('RefreshCw', { size: 14 })}<span>적용 후 재생성</span></button></div></div></div></div>`
}
