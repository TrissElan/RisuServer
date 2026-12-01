// 설정 > 통합 모델 관리(Text / 이미지 생성 / TTS / 임베딩 / 공용 API 키 관리) 화면.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/lib/Setting/Pages/Model/ModelPresetSettings.svelte, ApiKeyPoolManager.svelte
import {
    UNIFIED_MODEL_ACTION as A,
    UNIFIED_MODEL_SETTINGS,
    unifiedModelLocalState,
} from '../../../app/actions/Setting/Pages/UnifiedModelActions'
import type { UnifiedModelTab } from '../../../app/actions/Setting/Pages/UnifiedModelActions'
import {
    formatsForKind,
    getUnifiedFormatSpec,
    maskApiKey,
    resolveUnifiedModelUrl,
} from '../../../domain/unifiedModel'
import type { ApiKeyPoolEntry, UnifiedModel, UnifiedModelSlots } from '../../../domain/unifiedModel'
import { act, classAttr, dep, each, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'

const TABS: readonly { tab: UnifiedModelTab, label: string }[] = [
    { tab: 'text', label: 'Text' },
    { tab: 'image', label: '이미지 생성' },
    { tab: 'tts', label: 'TTS' },
    { tab: 'embedding', label: '임베딩' },
    { tab: 'keys', label: 'API 키 관리' },
]

function slotSelect(
    label: string,
    slot: keyof UnifiedModelSlots,
    value: string,
    candidates: UnifiedModel[],
): Html {
    return html`<label class="flex flex-col gap-1"><span class="text-xs font-medium text-textcolor2">${label}</span><select class="rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setSlot, event: 'change', args: { slot }, value: 'self' })}><option value=""${value === '' ? html` selected` : EMPTY}>미지정 (기존 설정 사용)</option>${each(candidates, (m) => html`<option value="${m.id}"${value === m.id ? html` selected` : EMPTY}>${m.name} (${getUnifiedFormatSpec(m.format).label})</option>`)}</select></label>`
}

function renderKeyPoolTab(pool: ApiKeyPoolEntry[], models: UnifiedModel[]): Html {
    if (pool.length === 0) {
        return html`<div class="rounded-xl border border-dashed border-darkborderc bg-darkbg/40 py-10 px-4 text-center text-sm text-textcolor2">등록된 공용 API 키가 없습니다. 오른쪽 위 <strong>새 API 키 추가</strong> 버튼으로 키를 한 번만 등록해 여러 모델에서 연결해 쓰세요.</div>`
    }
    return html`<div class="flex flex-col gap-2.5">${each(pool, (entry) => {
        const hasKey = entry.key.trim() !== ''
        const refCount = models.filter((m) => m.apiKeyRef === entry.id).length
        return html`<div class="rounded-xl border border-darkborderc bg-darkbg p-3.5 flex flex-col gap-2.5"><div class="flex flex-wrap items-center justify-between gap-2"><div class="flex items-center gap-2"><span class="text-xs font-medium text-textcolor2">상태:</span>${hasKey ? html`<span class="rounded bg-green-900/40 px-2 py-0.5 text-[11px] font-mono text-green-300">저장됨 (${maskApiKey(entry.key)})</span>` : html`<span class="rounded bg-amber-900/40 px-2 py-0.5 text-[11px] text-amber-300">키 미입력</span>`}<span class="rounded bg-bgcolor px-2 py-0.5 text-[11px] text-textcolor2">연결 모델 ${refCount}개</span></div><button type="button" class="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-bgcolor px-2.5 py-1 text-xs text-red-400 hover:border-red-400"${act({ name: A.removePoolKey, args: { id: entry.id } })}>${icon('Trash2', { size: 12 })}<span>삭제</span></button></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5"><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">키 이름</span><input type="text" value="${entry.name}" placeholder="예: OpenAI 공용, Anthropic 개인" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setPoolKeyName, event: 'input', args: { id: entry.id }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">API 키 값 (저장 후 브라우저에 표시되지 않음)</span><input type="password" value="" placeholder="${hasKey ? '저장됨 — 변경할 때만 새 API 키 입력' : 'sk-... 또는 API 키 입력'}" autocomplete="off" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-mono text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setPoolKeyValue, event: 'change', args: { id: entry.id }, value: 'self' })} /></label></div></div>`
    })}</div>`
}

function renderEditor(
    model: UnifiedModel,
    pool: ApiKeyPoolEntry[],
    testing: boolean,
    testResult: { id: string, ok: boolean, message: string } | null,
): Html {
    const formats = formatsForKind(model.kind)
    const spec = getUnifiedFormatSpec(model.format)
    const previewUrl = resolveUnifiedModelUrl(model, { streaming: model.useStreaming })
    const resultBanner = testResult && testResult.id === model.id
        ? html`<div${classAttr('rounded-lg border px-3 py-2 text-xs break-all', {
            'border-green-500/50 bg-green-950/30 text-green-300': testResult.ok,
            'border-red-500/50 bg-red-950/30 text-red-300': !testResult.ok,
        })}>${testResult.message}</div>`
        : EMPTY

    const textExtra = model.kind === 'text'
        ? html`<div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">최대 컨텍스트 (비우면 프리셋값)</span><input type="number" min="0" value="${model.maxContext ?? ''}" placeholder="예: 128000" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'maxContext' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">최대 응답 토큰 (비우면 프리셋값)</span><input type="number" min="0" value="${model.maxResponse ?? ''}" placeholder="예: 4096" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'maxResponse' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">Temperature (0~2, 비우면 프리셋값)</span><input type="number" step="0.05" min="0" max="2" value="${model.temperature ?? ''}" placeholder="예: 0.8" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'temperature' }, value: 'self' })} /></label></div><label class="inline-flex items-center gap-2 text-sm text-textcolor cursor-pointer select-none"><input type="checkbox"${model.useStreaming !== false ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'useStreaming' }, value: 'checked' })} /><span>스트리밍 사용</span></label>`
        : EMPTY

    const imageExtra = model.kind === 'image' && model.format === 'openai-images'
        ? html`<div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">이미지 크기</span><input type="text" value="${model.imageSize ?? ''}" placeholder="1024x1024" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'imageSize' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">품질</span><input type="text" value="${model.imageQuality ?? ''}" placeholder="auto / high / standard" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'imageQuality' }, value: 'self' })} /></label></div>`
        : EMPTY

    const ttsExtra = model.kind === 'tts'
        ? html`<label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">기본 음성 / Voice ID / Speaker ID</span><input type="text" value="${model.ttsVoice ?? ''}" placeholder="alloy, ElevenLabs Voice ID 등" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'ttsVoice' }, value: 'self' })} /></label>`
        : EMPTY

    const currentRef = model.apiKeyRef ?? ''
    const hasInlineKey = model.apiKey.trim() !== ''
    const inlineFallback = currentRef === ''
        ? html`<details class="rounded-lg border border-darkborderc/60 bg-bgcolor/40 px-3 py-2 text-xs text-textcolor2"><summary class="cursor-pointer select-none">개별 API 키 직접 입력 (공용 키 미사용 시)${hasInlineKey ? html` <span class="ml-1 rounded bg-green-900/40 px-1.5 py-0.5 text-[10px] text-green-300">저장됨 (${maskApiKey(model.apiKey)})</span>` : EMPTY}</summary><div class="mt-2 flex items-center gap-2"><input type="password" value="" placeholder="${hasInlineKey ? '저장됨 — 변경할 때만 새 API 키 입력' : 'sk-... 또는 API 키 입력'}" autocomplete="off" class="flex-1 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-mono text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'apiKey' }, value: 'self' })} />${hasInlineKey ? html`<button type="button" class="shrink-0 rounded-lg border border-red-500/40 px-2.5 py-1.5 text-[11px] text-red-400 hover:border-red-400"${act({ name: A.clearApiKey, args: { id: model.id } })}>키 삭제</button>` : EMPTY}</div></details>`
        : EMPTY

    const apiKeyField = html`<div class="flex flex-col gap-1"><div class="flex items-center justify-between gap-2"><span class="text-xs text-textcolor2">연결할 공용 API 키</span><button type="button" class="text-[11px] text-textcolor2 hover:text-textcolor underline"${act({ name: A.selectKind, args: { kind: 'keys' } })}>API 키 관리</button></div><select class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'apiKeyRef' }, value: 'self' })}><option value=""${currentRef === '' ? html` selected` : EMPTY}>선택 안 함 (키 없음 / 개별 입력)</option>${each(pool, (k) => html`<option value="${k.id}"${currentRef === k.id ? html` selected` : EMPTY}>${k.name} (${maskApiKey(k.key)})</option>`)}</select></div>`

    return html`<div class="flex flex-col gap-4 rounded-xl border border-darkborderc bg-darkbg p-4"><div class="flex items-center justify-between gap-2"><button type="button" class="inline-flex items-center gap-1 rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-xs text-textcolor2 hover:text-textcolor hover:border-selected"${act({ name: A.closeEdit })}>${icon('ArrowLeft', { size: 14 })}<span>목록으로</span></button><div class="flex items-center gap-2"><button type="button" class="inline-flex items-center gap-1 rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-xs text-textcolor hover:border-selected"${act({ name: A.duplicateModel, args: { id: model.id } })}>${icon('Copy', { size: 13 })}<span>복제</span></button><button type="button" class="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-bgcolor px-2.5 py-1.5 text-xs text-red-400 hover:border-red-400"${act({ name: A.removeModel, args: { id: model.id } })}>${icon('Trash2', { size: 13 })}<span>삭제</span></button></div></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">모델 표시 이름</span><input type="text" value="${model.name}" placeholder="예: 내 메인 Claude" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'name' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">API 포맷</span><select class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'format' }, value: 'self' })}>${each(formats, (f) => html`<option value="${f.format}"${model.format === f.format ? html` selected` : EMPTY}>${f.label}</option>`)}</select></label></div><div class="flex flex-col gap-1.5"><div class="flex items-center justify-between gap-2"><span class="text-xs text-textcolor2">${model.useFullUrl ? '전체 요청 주소 (입력값 그대로 사용)' : `기본 주소 (앞부분만 입력 · 뒤에 ${spec.suffix} 자동 결합)`}</span><label class="inline-flex items-center gap-1.5 text-xs text-textcolor2 cursor-pointer select-none"><input type="checkbox"${model.useFullUrl ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'useFullUrl' }, value: 'checked' })} /><span>전체 주소 직접 사용</span></label></div><input type="url" value="${model.baseUrl}" placeholder="${spec.defaultBaseUrl}" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-mono text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'baseUrl' }, value: 'self' })} /><div class="rounded bg-bgcolor/80 px-2.5 py-1 text-[11px] font-mono text-textcolor2 break-all">실제 요청 주소: ${previewUrl}</div></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="text-xs text-textcolor2">모델명 (Model ID)</span><input type="text" value="${model.model}" placeholder="${spec.modelPlaceholder}" class="rounded-lg border border-darkborderc bg-bgcolor px-3 py-1.5 text-sm font-mono text-textcolor focus:border-selected focus:outline-none"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'model' }, value: 'self' })} /></label>${apiKeyField}</div>${inlineFallback}${textExtra}${imageExtra}${ttsExtra}<div class="flex items-center gap-2 pt-2 border-t border-darkborderc"><button type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-selected px-3.5 py-1.5 text-xs font-semibold text-textcolor hover:brightness-110 disabled:opacity-50"${testing ? html` disabled` : EMPTY}${act({ name: A.testModel, args: { id: model.id }, detach: true })}>${icon('Play', { size: 13 })}<span>${testing ? '테스트 중...' : '연결 테스트'}</span></button></div>${resultBanner}</div>`
}

export const UnifiedModelSettings: Component = async (_props, ctx: ViewContext) => {
    return ctx.region(regionId(UNIFIED_MODEL_SETTINGS), [
        dep.dbField('unifiedModels'),
        dep.dbField('unifiedModelSlots'),
        dep.dbField('apiKeyPool'),
        dep.dbField('showLegacyModelSettings'),
        dep.local(UNIFIED_MODEL_SETTINGS),
    ], async (c) => {
        const db = c.getDatabase()
        const models = db?.unifiedModels ?? []
        const slots = db?.unifiedModelSlots ?? {}
        const pool = db?.apiKeyPool ?? []
        const showLegacy = db?.showLegacyModelSettings === true
        const st = unifiedModelLocalState(c.local)
        const activeTab = st.activeKind.get()
        const editingId = st.editingId.get()
        const testingId = st.testingId.get()
        const testResult = st.testResult.get()

        const textModels = models.filter((m) => m.kind === 'text')
        const imageModels = models.filter((m) => m.kind === 'image')
        const ttsModels = models.filter((m) => m.kind === 'tts')
        const embModels = models.filter((m) => m.kind === 'embedding')

        const editingModel = activeTab !== 'keys' && editingId ? models.find((m) => m.id === editingId) ?? null : null
        const filtered = activeTab === 'keys' ? [] : models.filter((m) => m.kind === activeTab)

        const slotsSection = html`<section class="rounded-xl border border-darkborderc bg-darkbg p-4 mb-5"><h3 class="text-sm font-semibold text-textcolor mb-3">전역 기본 모델 지정</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${slotSelect('메인 Text 모델 (채팅)', 'textMain', slots.textMain ?? '', textModels)}${slotSelect('보조 Text 모델 (HypaV3 요약 등)', 'textSub', slots.textSub ?? '', textModels)}${slotSelect('이미지 생성 모델', 'image', slots.image ?? '', imageModels)}${slotSelect('TTS 모델', 'tts', slots.tts ?? '', ttsModels)}${slotSelect('임베딩 모델 (HypaV3 유사도 검색)', 'embedding', slots.embedding ?? '', embModels)}</div></section>`

        const addButton = activeTab === 'keys'
            ? html`<button type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-selected px-3 py-1.5 text-sm font-medium text-textcolor hover:brightness-110"${act({ name: A.addPoolKey })}>${icon('Plus', { size: 15 })}<span>새 API 키 추가</span></button>`
            : html`<button type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-selected px-3 py-1.5 text-sm font-medium text-textcolor hover:brightness-110"${act({ name: A.addModel })}>${icon('Plus', { size: 15 })}<span>새 모델 추가</span></button>`

        const tabs = html`<div class="flex flex-wrap items-center justify-between gap-2 mb-3"><div class="flex flex-wrap gap-1.5">${each(TABS, (t) => {
            const count = t.tab === 'keys' ? pool.length : models.filter((m) => m.kind === t.tab).length
            const active = activeTab === t.tab
            return html`<button type="button"${classAttr('rounded-lg px-3 py-1.5 text-sm font-medium border transition', {
                'border-selected bg-selected text-textcolor': active,
                'border-darkborderc bg-darkbg text-textcolor2 hover:text-textcolor': !active,
            })}${act({ name: A.selectKind, args: { kind: t.tab } })}>${t.label} <span class="text-xs opacity-75">(${count})</span></button>`
        })}</div>${addButton}</div>`

        let body: Html
        if (activeTab === 'keys') {
            body = renderKeyPoolTab(pool, models)
        } else if (editingModel) {
            body = renderEditor(editingModel, pool, testingId === editingModel.id, testResult)
        } else if (filtered.length === 0) {
            body = html`<div class="rounded-xl border border-dashed border-darkborderc bg-darkbg/40 py-10 px-4 text-center text-sm text-textcolor2">등록된 모델이 없습니다. 오른쪽 위 <strong>새 모델 추가</strong> 버튼을 눌러 등록하세요.</div>`
        } else {
            body = html`<div class="flex flex-col gap-2">${each(filtered, (m) => {
                const spec = getUnifiedFormatSpec(m.format)
                const resolved = resolveUnifiedModelUrl(m)
                const linkedKey = m.apiKeyRef ? pool.find((k) => k.id === m.apiKeyRef) : undefined
                return html`<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-darkborderc bg-darkbg px-4 py-3"><div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-2"><span class="font-semibold text-sm text-textcolor truncate">${m.name}</span><span class="rounded bg-bgcolor px-2 py-0.5 text-[11px] text-textcolor2">${spec.label}</span>${linkedKey ? html`<span class="rounded bg-green-900/30 px-1.5 py-0.5 text-[10px] text-green-300">키: ${linkedKey.name}</span>` : EMPTY}${m.useFullUrl ? html`<span class="rounded bg-amber-900/40 px-1.5 py-0.5 text-[10px] text-amber-300">전체주소</span>` : EMPTY}</div><div class="text-xs font-mono text-textcolor2 truncate mt-0.5">${m.model || '(모델명 미입력)'} · ${resolved}</div></div><div class="flex items-center gap-1.5"><button type="button" class="rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1 text-xs text-textcolor hover:border-selected"${act({ name: A.editModel, args: { id: m.id } })}>편집</button><button type="button" class="rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1 text-xs text-textcolor2 hover:text-textcolor"${act({ name: A.duplicateModel, args: { id: m.id } })}>복제</button><button type="button" class="rounded-lg border border-red-500/40 bg-bgcolor px-2.5 py-1 text-xs text-red-400 hover:border-red-400"${act({ name: A.removeModel, args: { id: m.id } })}>삭제</button></div></div>`
            })}</div>`
        }

        const legacyToggle = html`<div class="mt-6 pt-4 border-t border-darkborderc flex items-center justify-between gap-3"><div class="flex flex-col"><span class="text-xs font-medium text-textcolor2">기존 RisuAI 모델 설정 표시</span><span class="text-[11px] text-textcolor2/80">레거시 봇 설정 기능은 그대로 유지되며, 필요할 때만 왼쪽 메뉴에 표시합니다.</span></div><input type="checkbox"${showLegacy ? html` checked` : EMPTY}${act({ name: A.toggleLegacySettings, event: 'change', value: 'checked' })} /></div>`

        return html`<div class="flex flex-col w-full"><h2 class="mb-1 text-2xl font-bold text-textcolor">모델 관리</h2><p class="mb-4 text-xs text-textcolor2">Text · 이미지 생성 · TTS · 임베딩 모델과 공용 API 키를 한곳에서 등록하고 연결해 사용합니다.</p>${slotsSection}${tabs}${body}${legacyToggle}</div>`
    })
}
