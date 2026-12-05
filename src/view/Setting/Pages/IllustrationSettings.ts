// 설정 > 삽화 관리 화면(기본 설정 · 그림체 프리셋 · 참고 사진 V5 · 삽화 보관함).
import {
    ILLUSTRATION_SETTINGS,
    ILLUSTRATION_SETTINGS_ACTION as A,
    illustrationSettingsLocalState,
    type IllustrationSettingsTab,
} from '../../../app/actions/Setting/Pages/IllustrationSettingsActions'
import {
    normalizeIllustrationSettings,
    type IllustrationReferenceSet,
    type IllustrationStylePreset,
    type MessageIllustration,
} from '../../../domain/illustration'
import { resolveUnifiedSlotModel } from '../../../domain/unifiedModel'
import { testV5ReferenceMatch } from '../../../engine/imagegen/v5References'
import { act, attr, classAttr, dep, each, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { BTN_DANGER, BTN_OUTLINED, BTN_PRIMARY, INPUT_CLASS, LABEL_CLASS, OPT_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../core/uiStyles'

const BADGE_MUTED = 'rounded-md border border-darkborderc bg-darkbg px-2 py-0.5 text-xs text-textcolor2'
const BADGE_ACCENT = 'rounded-md border border-borderc bg-darkbutton px-2 py-0.5 text-xs text-textcolor'
const CHECK_SVG = html`<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="white" class="w-3 h-3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`

function checkBoxVisual(checked: boolean): Html {
    return html`<span class="w-5 h-5 min-w-5 min-h-5 rounded-md border-2 border-darkborderc flex justify-center items-center ${checked ? 'bg-darkborderc' : 'bg-darkbutton'} transition-colors duration-200" aria-hidden="true">${checked ? CHECK_SVG : EMPTY}</span>`
}

const TABS: readonly { tab: IllustrationSettingsTab, label: string }[] = [
    { tab: 'general', label: '기본 설정' },
    { tab: 'presets', label: '그림체 프리셋' },
    { tab: 'references', label: '참고 사진 (V5)' },
    { tab: 'gallery', label: '삽화 보관함' },
]

const PLACEMENT_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'paragraph', label: '문단 사이 (장면 직후 · 기본)' },
    { value: 'top', label: '말풍선 맨 위 (본문 앞)' },
    { value: 'bottom', label: '말풍선 맨 아래 (본문 뒤)' },
]

const WIDTH_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'auto', label: '자동 (세로 360 / 사각 500 / 가로 640)' },
    { value: 'narrow', label: '좁음 (360px)' },
    { value: 'medium', label: '보통 (500px)' },
    { value: 'wide', label: '넓음 (640px)' },
    { value: 'large', label: '거대 (960px)' },
]

const SIZE_MODE_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'three', label: '세로 · 가로 · 사각 (기본)' },
    { value: 'two', label: '세로 · 가로' },
    { value: 'fixed', label: '고정 (NovelAI 모델 기본 크기)' },
    { value: 'free', label: '완전 자율 (64px ~ 1MP 자유 비율)' },
]

const POSITION_MODE_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'risu', label: '좌표 지정 (인물별 위치 전달 · 기본)' },
    { value: 'nai', label: 'NovelAI 자동 배치 (좌표 미전달)' },
]

const SEED_MODE_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'random', label: '매번 다르게 (랜덤 · 기본)' },
    { value: 'response', label: '같은 응답 고정 (응답 단위 일관성)' },
    { value: 'chat', label: '같은 채팅방 고정 (채팅방 전체 일관성)' },
]

const REF_KIND_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'character', label: '캐릭터' },
    { value: 'outfit', label: '의상' },
    { value: 'style', label: '그림체' },
    { value: 'combined', label: '종합 (캐릭터 + 그림체)' },
]

function renderPresetsTab(presets: IllustrationStylePreset[]): Html {
    const header = html`<div class="flex flex-wrap items-center justify-between gap-2 mb-3"><p class="text-xs text-textcolor2">긍정·부정 태그 안에 <code>{prompt}</code>를 넣으면 그 위치에 장면 설명이 끼워지고, 없으면 장면 설명 앞에 붙습니다.</p><div class="flex items-center gap-2 shrink-0"><button type="button" class="${BTN_OUTLINED}"${act({ name: A.restoreDefaultStylePresets })}>${icon('RotateCcw', { size: 14 })}<span>기본 프리셋 불러오기</span></button><button type="button" class="${BTN_PRIMARY}"${act({ name: A.addStylePreset })}>${icon('Plus', { size: 14 })}<span>프리셋 추가</span></button></div></div>`
    if (presets.length === 0) {
        return html`${header}<div class="rounded-md border border-dashed border-darkborderc py-10 px-4 text-center text-sm text-textcolor2">등록된 그림체 프리셋이 없습니다. <strong>기본 프리셋 불러오기</strong> 또는 <strong>프리셋 추가</strong> 버튼으로 화풍 태그 묶음을 등록하세요.</div>`
    }
    return html`${header}<div class="flex flex-col gap-3">${each(presets, (p) => html`<div class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><div class="flex items-center justify-between gap-2"><label class="flex flex-col gap-1 flex-1"><span class="${LABEL_CLASS}">프리셋 이름</span><input type="text" value="${p.name}" placeholder="예: 반실사, 웹툰, 수채화" class="${INPUT_CLASS}"${act({ name: A.setStylePresetField, event: 'input', args: { id: p.id, field: 'name' }, value: 'self' })} /></label><button type="button" class="${BTN_DANGER} self-end"${act({ name: A.removeStylePreset, args: { id: p.id } })}>${icon('Trash2', { size: 14 })}<span>삭제</span></button></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">긍정 화풍 태그 (Positive · {prompt} 지원)</span><textarea rows="3" placeholder="예: masterpiece, best quality, {prompt}, no text" class="${TEXTAREA_CLASS} font-mono"${act({ name: A.setStylePresetField, event: 'input', args: { id: p.id, field: 'positive' }, value: 'self' })}>${p.positive}</textarea></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">부정 화풍 태그 (Negative)</span><textarea rows="2" placeholder="예: simple background, flat color, chibi..." class="${TEXTAREA_CLASS} font-mono"${act({ name: A.setStylePresetField, event: 'input', args: { id: p.id, field: 'negative' }, value: 'self' })}>${p.negative}</textarea></label></div>`)}</div>`
}

async function renderReferencesTab(
    sets: IllustrationReferenceSet[],
    referencesEnabled: boolean,
    naiAllowPaid: boolean,
    testPrompt: string,
    ctx: ViewContext,
): Promise<Html> {
    const notice = html`<section class="rounded-md border border-darkborderc p-4 mb-4 flex flex-col gap-2"><label class="inline-flex items-center gap-2.5 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${referencesEnabled ? html` checked` : EMPTY}${act({ name: A.setSetting, event: 'change', args: { field: 'referencesEnabled' }, value: 'checked' })} />${checkBoxVisual(referencesEnabled)}<span class="font-semibold">V5 참고 사진 사용 (Anlas 자동 소모에 동의)</span></label><p class="text-xs text-textcolor2">V5 Full · Curated 일반 생성(고속 생성 제외)에서 긍정 프롬프트가 트리거 조건을 만족하면 사진 1장당 5 Anlas가 소모됩니다. 적용 순서: 종합(+의상) → 종합 → 캐릭터(+의상) → 캐릭터 → 의상 → 그림체.</p>${referencesEnabled && !naiAllowPaid ? html`<p class="text-xs text-draculared">현재 지정된 NovelAI 모델의 "Anlas 사용 허용" 옵션이 꺼져 있어 참고 사진이 전송되지 않습니다. [설정 → 모델 관리 → 이미지 생성]에서 허용을 켜 주세요.</p>` : EMPTY}</section>`

    const header = html`<div class="flex flex-wrap items-center justify-between gap-2 mb-3"><p class="text-xs text-textcolor2">트리거 문법: <code>A|B</code>(둘 중 하나), <code>A&amp;B</code>(둘 다), <code>A&amp;{B|C}</code>(괄호 묶음)</p><div class="flex flex-wrap items-center gap-2 shrink-0"><button type="button" class="${BTN_OUTLINED}"${act({ name: A.importReferencesJson })}>${icon('Upload', { size: 14 })}<span>JSON 불러오기</span></button><button type="button" class="${BTN_OUTLINED}"${act({ name: A.exportReferencesJson })}>${icon('Download', { size: 14 })}<span>JSON 내보내기</span></button><button type="button" class="${BTN_PRIMARY}"${act({ name: A.addReferenceSet })}>${icon('Plus', { size: 14 })}<span>세트 추가</span></button></div></div>`

    const testResult = testPrompt.trim() ? testV5ReferenceMatch(sets, testPrompt) : null
    const testPanel = html`<section class="rounded-md border border-darkborderc bg-darkbg/50 p-3.5 mb-4 flex flex-col gap-2"><div class="text-xs font-semibold text-textcolor">트리거 조건 테스트</div><input type="text" value="${testPrompt}" placeholder="테스트할 긍정 태그 입력 (예: 1girl, alice, school uniform, classroom)" class="${INPUT_CLASS} font-mono text-xs"${act({ name: A.setReferenceTestPrompt, event: 'input', value: 'self' })} />${testResult ? html`<div class="flex flex-col gap-1.5 text-xs text-textcolor2"><div>인식된 태그: ${testResult.recognizedTags.length > 0 ? testResult.recognizedTags.join(', ') : '없음'}</div><div>매칭된 세트: ${testResult.matchedSets.length > 0 ? each(testResult.matchedSets, (m) => html`<span class="${BADGE_ACCENT} mr-1">${m.title || m.id} (${m.images.length}장)</span>`) : html`<span>없음</span>`} · 예상 소모: <strong>${testResult.estimatedAnlas} Anlas</strong></div>${testResult.invalidTriggers.length > 0 ? html`<div class="text-draculared">조건식 오류: ${testResult.invalidTriggers.map((e) => `${e.title}: ${e.error}`).join(' / ')}</div>` : EMPTY}</div>` : html`<p class="text-xs text-textcolor2">긍정 프롬프트 예시를 입력하면 실제로 어떤 참고 사진 세트가 선택되는지 바로 확인할 수 있습니다.</p>`}</section>`

    if (sets.length === 0) {
        return html`${notice}${header}${testPanel}<div class="rounded-md border border-dashed border-darkborderc py-10 px-4 text-center text-sm text-textcolor2">등록된 참고 사진 세트가 없습니다.</div>`
    }

    const cards: Html[] = []
    for (const set of sets) {
        const canOutfit = set.kind === 'character' || set.kind === 'combined'
        const imgCards: Html[] = []
        for (const img of set.images) {
            const url = (await ctx.services.getCharImage(img.assetId, 'plain')) || ''
            imgCards.push(html`<div class="rounded-md border border-darkborderc p-2 flex items-center gap-3 bg-darkbg">${url ? html`<img${attr('src', url)} alt="" class="w-16 h-16 object-cover rounded-md border border-darkborderc shrink-0" />` : html`<div class="w-16 h-16 rounded-md border border-darkborderc flex items-center justify-center text-xs text-textcolor2 shrink-0">없음</div>`}<div class="flex-1 min-w-0 flex flex-col gap-1"><div class="text-xs text-textcolor2">${img.width} × ${img.height}</div><label class="flex items-center gap-2 text-xs text-textcolor2"><span>강도 (0~5)</span><input type="number" step="0.1" min="0" max="5" value="${img.strength}" class="w-20 ${INPUT_CLASS}"${act({ name: A.setReferenceImageStrength, event: 'change', args: { setId: set.id, imageId: img.id }, value: 'self' })} /></label></div><button type="button" class="${BTN_DANGER} shrink-0"${act({ name: A.removeReferenceImage, args: { setId: set.id, imageId: img.id } })}>${icon('Trash2', { size: 14 })}</button></div>`)
        }
        cards.push(html`<div class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap items-center gap-3"><label class="inline-flex items-center gap-2 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${set.enabled ? html` checked` : EMPTY}${act({ name: A.setReferenceSetField, event: 'change', args: { id: set.id, field: 'enabled' }, value: 'checked' })} />${checkBoxVisual(set.enabled)}<span>사용</span></label>${canOutfit ? html`<label class="inline-flex items-center gap-2 text-sm text-textcolor2 cursor-pointer select-none"><input class="hidden" type="checkbox"${set.outfit ? html` checked` : EMPTY}${act({ name: A.setReferenceSetField, event: 'change', args: { id: set.id, field: 'outfit' }, value: 'checked' })} />${checkBoxVisual(set.outfit)}<span>+의상 함께 참조</span></label>` : EMPTY}<span class="${BADGE_MUTED}">사진 ${set.images.length}장</span></div><button type="button" class="${BTN_DANGER}"${act({ name: A.removeReferenceSet, args: { id: set.id } })}>${icon('Trash2', { size: 14 })}<span>세트 삭제</span></button></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">세트 이름</span><input type="text" value="${set.title}" placeholder="예: 앨리스 기본" class="${INPUT_CLASS}"${act({ name: A.setReferenceSetField, event: 'input', args: { id: set.id, field: 'title' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">종류</span><select class="${SELECT_CLASS}"${act({ name: A.setReferenceSetField, event: 'change', args: { id: set.id, field: 'kind' }, value: 'self' })}>${each(REF_KIND_OPTIONS, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${set.kind === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">트리거 조건 (긍정 프롬프트 태그)</span><input type="text" value="${set.trigger}" placeholder="예: alice&amp;{school uniform|casual}" class="${INPUT_CLASS} font-mono"${act({ name: A.setReferenceSetField, event: 'input', args: { id: set.id, field: 'trigger' }, value: 'self' })} /></label><div class="flex flex-col gap-2">${imgCards}</div><div><button type="button" class="${BTN_OUTLINED}"${act({ name: A.addReferenceImage, args: { id: set.id } })}>${icon('Plus', { size: 14 })}<span>참고 사진 추가 (최대 5장)</span></button></div></div>`)
    }
    return html`${notice}${header}${testPanel}<div class="flex flex-col gap-3">${cards}</div>`
}

async function renderGalleryTab(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()
    interface GalleryRow {
        charIndex: number
        charName: string
        chatPage: number
        chatName: string
        msgIndex: number
        item: MessageIllustration
    }
    const rows: GalleryRow[] = []
    const chars = db?.characters ?? []
    for (let ci = 0; ci < chars.length; ci++) {
        const ch = chars[ci]
        const chats = ch?.chats ?? []
        for (let pi = 0; pi < chats.length; pi++) {
            const chat = chats[pi]
            const msgs = chat?.message ?? []
            for (let mi = 0; mi < msgs.length; mi++) {
                for (const ill of msgs[mi]?.illustrations ?? []) {
                    if (ill.status === 'done' && ill.assetId) {
                        rows.push({
                            charIndex: ci,
                            charName: ch.name || '이름 없음',
                            chatPage: pi,
                            chatName: chat.name || `채팅 ${pi + 1}`,
                            msgIndex: mi,
                            item: ill,
                        })
                    }
                }
            }
        }
    }
    rows.sort((a, b) => (b.item.createdAt ?? 0) - (a.item.createdAt ?? 0))

    if (rows.length === 0) {
        return html`<div class="rounded-md border border-dashed border-darkborderc py-10 px-4 text-center text-sm text-textcolor2">생성된 삽화가 아직 없습니다.</div>`
    }

    const cards: Html[] = []
    for (const r of rows.slice(0, 60)) {
        const url = (await ctx.services.getCharImage(r.item.assetId, 'plain')) || ''
        const variantBadge = (r.item.variants?.length ?? 0) > 1 ? ` · 후보 ${r.item.variants!.length}장` : ''
        cards.push(html`<div class="rounded-md border border-darkborderc overflow-hidden flex flex-col bg-darkbg">${url ? html`<a${attr('href', url)} target="_blank" rel="noopener noreferrer" class="block aspect-square bg-black/40 overflow-hidden"><img${attr('src', url)} alt="" class="w-full h-full object-cover" loading="lazy" /></a>` : EMPTY}<div class="p-2.5 flex flex-col gap-1"><div class="text-xs font-semibold text-textcolor truncate">${r.charName} · ${r.chatName}</div><div class="text-xs text-textcolor2 truncate">${r.item.width}×${r.item.height}${r.item.model ? ` · ${r.item.model}` : ''}${variantBadge}</div><div class="flex items-center justify-end gap-1.5 pt-1">${url ? html`<a${attr('href', url)} target="_blank" rel="noopener noreferrer" class="${BTN_OUTLINED} !px-2 !py-1 text-xs">원본</a>` : EMPTY}<button type="button" class="${BTN_DANGER} !px-2 !py-1 text-xs"${act({ name: A.deleteGalleryItem, args: { charIndex: r.charIndex, chatPage: r.chatPage, msgIndex: r.msgIndex, illustrationId: r.item.id } })}>삭제</button></div></div></div>`)
    }
    return html`<div class="mb-2 text-xs text-textcolor2">총 ${rows.length}장 (최근 60장 표시)</div><div class="grid grid-cols-2 sm:grid-cols-3 gap-3">${cards}</div>`
}

export const IllustrationSettings: Component = async (_props, ctx: ViewContext) => {
    return ctx.region(regionId(ILLUSTRATION_SETTINGS), [
        dep.dbField('illustrationSettings'),
        dep.dbField('unifiedModels'),
        dep.dbField('unifiedModelSlots'),
        dep.dbField('characters'),
        dep.local(ILLUSTRATION_SETTINGS),
    ], async (c) => {
        const db = c.getDatabase()
        const s = normalizeIllustrationSettings(db?.illustrationSettings)
        const textModels = (db?.unifiedModels ?? []).filter((m) => m.kind === 'text')
        const imageModel = resolveUnifiedSlotModel(db, 'image')
        const local = illustrationSettingsLocalState(c.local)
        const activeTab = local.activeTab.get()
        const referenceTestPrompt = local.referenceTestPrompt.get()

        const tabs = html`<div class="flex flex-wrap rounded-md border border-selected overflow-hidden mb-4 w-fit">${each(TABS, (t) => {
            const active = activeTab === t.tab
            return html`<button type="button"${classAttr('px-3 py-1.5 text-sm transition-colors duration-200', {
                'bg-selected text-textcolor': active,
                'text-textcolor2 hover:bg-darkbg hover:text-textcolor': !active,
            })}${act({ name: A.selectTab, args: { tab: t.tab } })}>${t.label}</button>`
        })}</div>`

        let body: Html
        if (activeTab === 'presets') {
            body = renderPresetsTab(s.stylePresets)
        } else if (activeTab === 'references') {
            body = await renderReferencesTab(s.referenceSets, s.referencesEnabled, imageModel?.naiAllowPaid === true, referenceTestPrompt, c)
        } else if (activeTab === 'gallery') {
            body = await renderGalleryTab(c)
        } else {
            const imageStatus = imageModel
                ? html`<span class="${BADGE_ACCENT}">연결됨: ${imageModel.name} (${imageModel.model || 'nai-diffusion-5-full'})</span>`
                : html`<span class="text-xs text-draculared">미지정 — [모델 관리 → 이미지 생성]에서 NovelAI 모델을 등록·지정하세요.</span>`
            body = html`<div class="flex flex-col gap-4"><section class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><span class="text-sm font-semibold text-textcolor">작동 및 연결 상태</span>${imageStatus}</div><div class="flex flex-wrap items-center gap-5"><label class="inline-flex items-center gap-2.5 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${s.enabled ? html` checked` : EMPTY}${act({ name: A.setSetting, event: 'change', args: { field: 'enabled' }, value: 'checked' })} />${checkBoxVisual(s.enabled)}<span>채팅 삽화 기능 사용 (말풍선 수동 생성 버튼 표시)</span></label><label class="inline-flex items-center gap-2.5 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${s.autoGenerate ? html` checked` : EMPTY}${act({ name: A.setSetting, event: 'change', args: { field: 'autoGenerate' }, value: 'checked' })} />${checkBoxVisual(s.autoGenerate)}<span>채팅 응답 완료 시 자동 생성</span></label><label class="inline-flex items-center gap-2.5 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${s.chunkMemoryEnabled ? html` checked` : EMPTY}${act({ name: A.setSetting, event: 'change', args: { field: 'chunkMemoryEnabled' }, value: 'checked' })} />${checkBoxVisual(s.chunkMemoryEnabled)}<span>채팅방 외형·복장 기억 메모 자동 유지</span></label></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">그림 설명 생성 AI 모델 (별도 요청)</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'promptModelId' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${s.promptModelId === '' ? html` selected` : EMPTY}>선택하세요 (모델 관리의 Text 모델)</option>${each(textModels, (m) => html`<option class="${OPT_CLASS}" value="${m.id}"${s.promptModelId === m.id ? html` selected` : EMPTY}>${m.name} (${m.model || m.format})</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">활성 그림체 프리셋</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'activeStylePresetId' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${s.activeStylePresetId === '' ? html` selected` : EMPTY}>사용 안 함</option>${each(s.stylePresets, (p) => html`<option class="${OPT_CLASS}" value="${p.id}"${s.activeStylePresetId === p.id ? html` selected` : EMPTY}>${p.name}</option>`)}</select></label></div></section><section class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><h3 class="text-sm font-semibold text-textcolor">표시 위치 · 크기 · 구도 · 시드</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">채팅 내 표시 위치</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'placement' }, value: 'self' })}>${each(PLACEMENT_OPTIONS, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${s.placement === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">표시 폭</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'displayWidth' }, value: 'self' })}>${each(WIDTH_OPTIONS, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${s.displayWidth === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">이미지 크기 모드</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'sizeMode' }, value: 'self' })}>${each(SIZE_MODE_OPTIONS, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${s.sizeMode === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">인물 위치 배치</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'positionMode' }, value: 'self' })}>${each(POSITION_MODE_OPTIONS, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${s.positionMode === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">시드 고정 모드</span><select class="${SELECT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'seedMode' }, value: 'self' })}>${each(SEED_MODE_OPTIONS, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${s.seedMode === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">자동 생성 시 응답당 최대 개수 (1~3)</span><input type="number" min="1" max="3" value="${s.maxPerMessage}" class="${INPUT_CLASS}"${act({ name: A.setSetting, event: 'change', args: { field: 'maxPerMessage' }, value: 'self' })} /></label></div></section><section class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><h3 class="text-sm font-semibold text-textcolor">전역 태그 보정 · 그림 설명 지시문</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추가 긍정 태그</span><textarea rows="2" placeholder="항상 덧붙일 긍정 태그" class="${TEXTAREA_CLASS} font-mono"${act({ name: A.setSetting, event: 'input', args: { field: 'extraPositive' }, value: 'self' })}>${s.extraPositive}</textarea></label><label class="flex flex-col gap-1"><div class="flex items-center justify-between gap-2"><span class="${LABEL_CLASS}">추가 부정 태그</span><button type="button" class="${BTN_OUTLINED} !px-2 !py-0.5 text-xs"${act({ name: A.resetExtraNegative })}>${icon('RotateCcw', { size: 12 })}<span>기본값 복원</span></button></div><textarea rows="2" placeholder="항상 덧붙일 부정 태그" class="${TEXTAREA_CLASS} font-mono"${act({ name: A.setSetting, event: 'input', args: { field: 'extraNegative' }, value: 'self' })}>${s.extraNegative}</textarea></label></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">태그 자동 보정 규칙 (한 줄에 <code>찾을태그 =&gt; 바꿀태그</code>, 오른쪽을 비우면 제거)</span><textarea rows="3" placeholder="예: simple background =&gt; detailed background&#10;예: chibi =&gt;" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: A.setSetting, event: 'input', args: { field: 'tagReplaceRules' }, value: 'self' })}>${s.tagReplaceRules}</textarea></label><div class="flex flex-col gap-1.5"><div class="flex items-center justify-between gap-2"><span class="${LABEL_CLASS}">그림 설명 AI 지시문</span><button type="button" class="${BTN_OUTLINED} !py-1 text-xs"${act({ name: A.resetInstruction })}>${icon('RotateCcw', { size: 13 })}<span>기본값 복원</span></button></div><textarea rows="8" class="${TEXTAREA_CLASS} font-mono text-xs"${act({ name: A.setSetting, event: 'input', args: { field: 'promptInstruction' }, value: 'self' })}>${s.promptInstruction}</textarea></div></section></div>`
        }

        return html`<div class="flex flex-col w-full"><h2 class="mt-2 mb-1 text-2xl font-bold text-textcolor">삽화 관리</h2><p class="mb-4 text-xs text-textcolor2">캐릭터 설정·로어북·페르소나·장기기억과 장면 문단을 함께 읽어 NovelAI로 삽화를 생성·배치·관리합니다.</p>${tabs}${body}</div>`
    })
}
