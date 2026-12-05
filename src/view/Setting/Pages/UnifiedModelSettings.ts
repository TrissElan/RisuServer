// 설정 > 통합 모델 관리(Text / 이미지 생성 / TTS / 임베딩 / 공용 API 키 관리) 화면.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/lib/Setting/Pages/Model/ModelPresetSettings.svelte, ApiKeyPoolManager.svelte
import {
    UNIFIED_MODEL_ACTION as A,
    UNIFIED_MODEL_SETTINGS,
    unifiedModelLocalState,
} from '../../../app/actions/Setting/Pages/UnifiedModelActions'
import type { UnifiedModelTab } from '../../../app/actions/Setting/Pages/UnifiedModelActions'
import {
    NAI_DEFAULTS,
    NAI_MODEL_OPTIONS,
    NAI_SAMPLER_OPTIONS,
    defaultSystemPromptModeForFormat,
    flagsForTextFormat,
    formatsForKind,
    getUnifiedFormatSpec,
    maskApiKey,
    parseUnifiedAdditionalParams,
    resolveUnifiedModelFlags,
    resolveUnifiedModelUrl,
    resolveUnifiedSystemPromptMode,
} from '../../../domain/unifiedModel'
import type { ApiKeyPoolEntry, UnifiedModel, UnifiedModelSlots } from '../../../domain/unifiedModel'
import { act, classAttr, dep, each, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { BTN_DANGER, BTN_OUTLINED, BTN_PRIMARY, INPUT_CLASS, LABEL_CLASS, OPT_CLASS, SELECT_CLASS, TEXTAREA_CLASS } from '../../core/uiStyles'

const BADGE_MUTED = 'rounded-md border border-darkborderc bg-darkbg px-2 py-0.5 text-xs text-textcolor2'
const BADGE_ACCENT = 'rounded-md border border-borderc bg-darkbutton px-2 py-0.5 text-xs text-textcolor'
const CHECK_SVG = html`<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="white" class="w-3 h-3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`

function checkBoxVisual(checked: boolean): Html {
    return html`<span class="w-5 h-5 min-w-5 min-h-5 rounded-md border-2 border-darkborderc flex justify-center items-center ${checked ? 'bg-darkborderc' : 'bg-darkbutton'} transition-colors duration-200" aria-hidden="true">${checked ? CHECK_SVG : EMPTY}</span>`
}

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
    return html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">${label}</span><select class="${SELECT_CLASS}"${act({ name: A.setSlot, event: 'change', args: { slot }, value: 'self' })}><option class="${OPT_CLASS}" value=""${value === '' ? html` selected` : EMPTY}>미지정 (기존 설정 사용)</option>${each(candidates, (m) => html`<option class="${OPT_CLASS}" value="${m.id}"${value === m.id ? html` selected` : EMPTY}>${m.name} (${getUnifiedFormatSpec(m.format).label})</option>`)}</select></label>`
}

function renderKeyPoolTab(pool: ApiKeyPoolEntry[], models: UnifiedModel[]): Html {
    if (pool.length === 0) {
        return html`<div class="rounded-md border border-dashed border-darkborderc py-10 px-4 text-center text-sm text-textcolor2">등록된 공용 API 키가 없습니다. 오른쪽 위 <strong>새 API 키 추가</strong> 버튼으로 키를 한 번만 등록해 여러 모델에서 연결해 쓰세요.</div>`
    }
    return html`<div class="flex flex-col gap-3">${each(pool, (entry) => {
        const hasKey = entry.key.trim() !== ''
        const refCount = models.filter((m) => m.apiKeyRef === entry.id).length
        return html`<div class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap items-center gap-2"><span class="${LABEL_CLASS}">상태:</span>${hasKey ? html`<span class="${BADGE_ACCENT} font-mono">저장됨 (${maskApiKey(entry.key)})</span>` : html`<span class="${BADGE_MUTED}">키 미입력</span>`}<span class="${BADGE_MUTED}">연결 모델 ${refCount}개</span></div><button type="button" class="${BTN_DANGER}"${act({ name: A.removePoolKey, args: { id: entry.id } })}>${icon('Trash2', { size: 14 })}<span>삭제</span></button></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">키 이름</span><input type="text" value="${entry.name}" placeholder="예: OpenAI 공용, Anthropic 개인" class="${INPUT_CLASS}"${act({ name: A.setPoolKeyName, event: 'input', args: { id: entry.id }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">API 키 값 (저장 후 브라우저에 표시되지 않음)</span><input type="password" value="" placeholder="${hasKey ? '저장됨 — 변경할 때만 새 API 키 입력' : 'sk-... 또는 API 키 입력'}" autocomplete="off" class="${INPUT_CLASS} font-mono"${act({ name: A.setPoolKeyValue, event: 'change', args: { id: entry.id }, value: 'self' })} /></label></div></div>`
    })}</div>`
}

const OPENAI_EFFORT_OPTIONS: readonly { value: string, label: string }[] = [
    { value: '', label: '미지정 (전송 안 함)' },
    { value: 'none', label: 'none (추론 끄기)' },
    { value: 'minimal', label: 'minimal (최소)' },
    { value: 'low', label: 'low (낮음)' },
    { value: 'medium', label: 'medium (보통)' },
    { value: 'high', label: 'high (높음)' },
    { value: 'xhigh', label: 'xhigh (매우 높음)' },
]

const ANTHROPIC_EFFORT_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'low', label: 'low (낮음)' },
    { value: 'medium', label: 'medium (보통)' },
    { value: 'high', label: 'high (높음 · 기본)' },
    { value: 'xhigh', label: 'xhigh (매우 높음)' },
    { value: 'max', label: 'max (최대)' },
]

const GEMINI_LEVEL_OPTIONS: readonly { value: string, label: string }[] = [
    { value: '', label: '선택하세요' },
    { value: 'minimal', label: 'minimal (최소)' },
    { value: 'low', label: 'low (낮음)' },
    { value: 'medium', label: 'medium (보통)' },
    { value: 'high', label: 'high (높음)' },
]

function reasoningSummaryBadge(m: UnifiedModel): string | null {
    if (m.kind !== 'text') {
        return null
    }
    if (m.format === 'openai-chat' || m.format === 'openai-responses') {
        return m.reasoningEffort ? `추론: ${m.reasoningEffort}` : null
    }
    if (m.format === 'anthropic') {
        if (m.thinkingMode === 'off') return '추론: 끔'
        if (m.thinkingMode === 'adaptive') return `추론: 적응형(${m.reasoningEffort || 'high'})`
        if (m.thinkingMode === 'budget' && m.thinkingBudget) return `추론: ${m.thinkingBudget}토큰`
        return null
    }
    if (m.format === 'gemini') {
        if (m.thinkingMode === 'budget' && m.thinkingBudget !== undefined) {
            return m.thinkingBudget === 0 ? '추론: 끔(0)' : `추론: ${m.thinkingBudget}토큰`
        }
        if (m.thinkingMode === 'level' && m.reasoningEffort) {
            return `추론: ${m.reasoningEffort}`
        }
        return null
    }
    return null
}

function renderReasoningSection(model: UnifiedModel): Html {
    if (model.kind !== 'text') {
        return EMPTY
    }
    if (model.format === 'openai-chat' || model.format === 'openai-responses') {
        const current = model.reasoningEffort ?? ''
        const fieldHint = model.format === 'openai-responses'
            ? '요청 본문에 reasoning.effort (및 summary: "auto")로 전달됩니다.'
            : '요청 본문에 reasoning_effort 필드로 전달됩니다.'
        return html`<div class="rounded-md border border-darkborderc p-3 flex flex-col gap-2"><div class="flex flex-wrap items-center justify-between gap-1"><span class="text-sm font-semibold text-textcolor">추론 강도 설정</span><span class="text-xs text-textcolor2">${fieldHint}</span></div><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추론 강도 (Reasoning Effort)</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'reasoningEffort' }, value: 'self' })}>${each(OPENAI_EFFORT_OPTIONS, (opt) => html`<option class="${OPT_CLASS}" value="${opt.value}"${current === opt.value ? html` selected` : EMPTY}>${opt.label}</option>`)}</select></label></div>`
    }
    if (model.format === 'anthropic') {
        const mode = model.thinkingMode ?? ''
        const effort = model.reasoningEffort || 'high'
        const detailField = mode === 'budget'
            ? html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추론 토큰 예산 (thinking.budget_tokens)</span><input type="number" min="1024" step="256" value="${model.thinkingBudget ?? ''}" placeholder="예: 4096" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'thinkingBudget' }, value: 'self' })} /></label>`
            : mode === 'adaptive'
                ? html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">적응형 추론 강도 (output_config.effort)</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'reasoningEffort' }, value: 'self' })}>${each(ANTHROPIC_EFFORT_OPTIONS, (opt) => html`<option class="${OPT_CLASS}" value="${opt.value}"${effort === opt.value ? html` selected` : EMPTY}>${opt.label}</option>`)}</select></label>`
                : EMPTY
        return html`<div class="rounded-md border border-darkborderc p-3 flex flex-col gap-2"><div class="flex flex-wrap items-center justify-between gap-1"><span class="text-sm font-semibold text-textcolor">추론 강도 설정 (Anthropic Thinking)</span><span class="text-xs text-textcolor2">Claude 세대에 맞는 방식을 선택하세요.</span></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추론 방식</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'thinkingMode' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${mode === '' ? html` selected` : EMPTY}>미지정 (전송 안 함)</option><option class="${OPT_CLASS}" value="off"${mode === 'off' ? html` selected` : EMPTY}>끄기 (thinking: disabled)</option><option class="${OPT_CLASS}" value="budget"${mode === 'budget' ? html` selected` : EMPTY}>예산 토큰 (budget_tokens · 3.7/4.x)</option><option class="${OPT_CLASS}" value="adaptive"${mode === 'adaptive' ? html` selected` : EMPTY}>적응형 강도 (adaptive · 4.6 계열)</option></select></label>${detailField}</div></div>`
    }
    if (model.format === 'gemini') {
        const mode = model.thinkingMode ?? ''
        const level = model.reasoningEffort ?? ''
        const detailField = mode === 'budget'
            ? html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추론 토큰 예산 (thinkingBudget · 0이면 끔)</span><input type="number" min="0" step="256" value="${model.thinkingBudget ?? ''}" placeholder="예: 8192" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'thinkingBudget' }, value: 'self' })} /></label>`
            : mode === 'level'
                ? html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추론 강도 레벨 (thinkingLevel)</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'reasoningEffort' }, value: 'self' })}>${each(GEMINI_LEVEL_OPTIONS, (opt) => html`<option class="${OPT_CLASS}" value="${opt.value}"${level === opt.value ? html` selected` : EMPTY}>${opt.label}</option>`)}</select></label>`
                : EMPTY
        return html`<div class="rounded-md border border-darkborderc p-3 flex flex-col gap-2"><div class="flex flex-wrap items-center justify-between gap-1"><span class="text-sm font-semibold text-textcolor">추론 강도 설정 (Gemini ThinkingConfig)</span><span class="text-xs text-textcolor2">2.5는 토큰 예산, 3.x는 강도 레벨을 사용합니다.</span></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">추론 방식</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'thinkingMode' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${mode === '' ? html` selected` : EMPTY}>미지정 (전송 안 함)</option><option class="${OPT_CLASS}" value="budget"${mode === 'budget' ? html` selected` : EMPTY}>토큰 예산 (thinkingBudget · 2.5 계열)</option><option class="${OPT_CLASS}" value="level"${mode === 'level' ? html` selected` : EMPTY}>강도 레벨 (thinkingLevel · 3.x 계열)</option></select></label>${detailField}</div></div>`
    }
    return EMPTY
}

const SYSTEM_PROMPT_MODE_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'full', label: '그대로 유지 (중간 System 허용 · OpenAI 기본)' },
    { value: 'first', label: '첫 System만 유지 · 중간 System은 User로 치환 (Claude/Gemini 기본)' },
    { value: 'mergeTop', label: '모든 System을 상단 하나로 병합 (중간 System 포함)' },
    { value: 'toUser', label: '모든 System을 User로 치환 (System 미지원 모델)' },
]

function hasCustomFlags(model: UnifiedModel): boolean {
    if (model.kind !== 'text') {
        return false
    }
    if (resolveUnifiedSystemPromptMode(model) !== defaultSystemPromptModeForFormat(model.format)) {
        return true
    }
    const active = new Set(resolveUnifiedModelFlags(model))
    return flagsForTextFormat(model.format).some((d) => active.has(d.flag))
}

function renderFlagsSection(model: UnifiedModel): Html {
    if (model.kind !== 'text') {
        return EMPTY
    }
    const active = new Set(resolveUnifiedModelFlags(model))
    const mode = resolveUnifiedSystemPromptMode(model)
    const availableFlags = flagsForTextFormat(model.format)
    const enabledCount = availableFlags.filter((d) => active.has(d.flag)).length
    const chip = (d: (typeof availableFlags)[number]) => {
        const on = active.has(d.flag)
        return html`<button type="button" title="${d.code}: ${d.desc}"${classAttr('rounded-md border px-3 py-2 text-left transition-colors duration-200 flex items-start gap-2', {
            'border-borderc bg-darkbutton text-textcolor': on,
            'border-darkborderc bg-transparent text-textcolor2 hover:bg-darkbg hover:text-textcolor': !on,
        })}${act({ name: A.toggleFlag, args: { id: model.id, flag: d.flag } })}>${checkBoxVisual(on)}<span class="flex flex-col gap-0.5"><span class="text-sm font-semibold leading-tight">${d.label}</span><span class="text-xs text-textcolor2 leading-tight">${d.desc}</span></span></button>`
    }
    const open = hasCustomFlags(model)
    return html`<details class="rounded-md border border-darkborderc p-3"${open ? html` open` : EMPTY}><summary class="cursor-pointer select-none text-sm font-semibold text-textcolor flex items-center justify-between gap-2"><span>메시지 보정 · 모델 플래그 (Gemma/Qwen 호환 등)</span><span class="${BADGE_MUTED} font-normal">${enabledCount > 0 ? `플래그 ${enabledCount}개` : '기본값'}</span></summary><div class="mt-3 flex flex-col gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">System 프롬프트 처리</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'systemPromptMode' }, value: 'self' })}>${each(SYSTEM_PROMPT_MODE_OPTIONS, (opt) => html`<option class="${OPT_CLASS}" value="${opt.value}"${mode === opt.value ? html` selected` : EMPTY}>${opt.label}</option>`)}</select></label><div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${each(availableFlags, chip)}</div></div></details>`
}

function renderAdvancedParamsSection(model: UnifiedModel): Html {
    if (model.kind !== 'text') {
        return EMPTY
    }
    const parsedCount = parseUnifiedAdditionalParams(model.additionalParams).length
    const hasValue = (model.additionalParams ?? '').trim() !== ''
    return html`<details class="rounded-md border border-darkborderc p-3"${hasValue ? html` open` : EMPTY}><summary class="cursor-pointer select-none text-sm font-semibold text-textcolor flex items-center justify-between gap-2"><span>고급 설정 — 추가 요청 파라미터 / 헤더 (OpenRouter Fallback 등)</span>${parsedCount > 0 ? html`<span class="${BADGE_ACCENT} font-normal">${parsedCount}개 항목 적용 중</span>` : html`<span class="text-xs font-normal text-textcolor2">선택 사항</span>`}</summary><div class="mt-3 flex flex-col gap-2"><textarea rows="5" placeholder="한 줄에 하나씩 입력 (예시)&#10;route=fallback&#10;models=json::[&quot;anthropic/claude-sonnet-4&quot;,&quot;openai/gpt-4o&quot;]&#10;provider=json::{&quot;order&quot;:[&quot;Anthropic&quot;,&quot;Google&quot;],&quot;allow_fallbacks&quot;:true}&#10;header::X-Title=RisuServer" class="${TEXTAREA_CLASS} font-mono"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'additionalParams' }, value: 'self' })}>${model.additionalParams ?? ''}</textarea><div class="rounded-md border border-darkborderc bg-darkbg px-3 py-2 text-xs text-textcolor2 leading-relaxed"><div><strong>지원 문법</strong> (요청 직전 본문·헤더에 최종 반영, <code>#</code>으로 시작하면 주석):</div><div class="font-mono mt-1">• 일반/중첩 값: <code>route=fallback</code>, <code>provider.allow_fallbacks=true</code></div><div class="font-mono">• JSON 객체·배열: <code>models=json::["모델A","모델B"]</code>, <code>provider=json::{"order":["Anthropic"]}</code></div><div class="font-mono">• 커스텀 헤더: <code>header::HTTP-Referer=https://...</code>, <code>header::X-Title=MyApp</code></div><div class="font-mono">• 필드·헤더 제거: <code>temperature={{none}}</code></div></div></div></details>`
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
        ? html`<div${classAttr('rounded-md border px-3 py-2 text-sm break-all', {
            'border-borderc bg-darkbutton text-textcolor': testResult.ok,
            'border-draculared/50 bg-transparent text-draculared': !testResult.ok,
        })}>${testResult.message}</div>`
        : EMPTY

    const useStream = model.useStreaming !== false
    const decoupled = model.decoupledStreaming === true
    const textExtra = model.kind === 'text'
        ? html`<div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">최대 컨텍스트 (비우면 프리셋값)</span><input type="number" min="0" value="${model.maxContext ?? ''}" placeholder="예: 128000" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'maxContext' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">최대 응답 토큰 (비우면 프리셋값)</span><input type="number" min="0" value="${model.maxResponse ?? ''}" placeholder="예: 4096" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'maxResponse' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">Temperature (0~2, 비우면 프리셋값)</span><input type="number" step="0.05" min="0" max="2" value="${model.temperature ?? ''}" placeholder="예: 0.8" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'temperature' }, value: 'self' })} /></label></div><div class="flex flex-wrap items-center gap-4"><label class="inline-flex items-center gap-2 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${useStream ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'useStreaming' }, value: 'checked' })} />${checkBoxVisual(useStream)}<span>스트리밍 사용</span></label><label title="요청은 스트리밍으로 보내 타임아웃·출력 제한을 우회하되, 응답은 완성된 뒤 한 번에 출력합니다." class="inline-flex items-center gap-2 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${decoupled ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'decoupledStreaming' }, value: 'checked' })} />${checkBoxVisual(decoupled)}<span>디커플드 스트리밍 (한 번에 출력)</span></label></div>${renderReasoningSection(model)}${renderFlagsSection(model)}${renderAdvancedParamsSection(model)}`
        : EMPTY

    const imageExtra = model.kind === 'image'
        ? (() => {
            const naiModel = model.model || NAI_DEFAULTS.model
            const isV5 = naiModel.startsWith('nai-diffusion-5-')
            const isV5Full = naiModel === 'nai-diffusion-5-full'
            const sizePreset = model.naiSizePreset ?? NAI_DEFAULTS.naiSizePreset
            const isCustomSize = sizePreset === 'custom'
            const width = model.naiWidth ?? NAI_DEFAULTS.naiWidth
            const height = model.naiHeight ?? NAI_DEFAULTS.naiHeight
            const forceSize = model.naiForceSize === true
            const sampler = model.naiSampler ?? NAI_DEFAULTS.naiSampler
            const steps = model.naiSteps ?? NAI_DEFAULTS.naiSteps
            const scale = model.naiScale ?? NAI_DEFAULTS.naiScale
            const rescale = model.naiRescale ?? NAI_DEFAULTS.naiRescale
            const medium = isV5Full && model.naiMedium === true
            const mediumWeight = model.naiMediumNegativeWeight ?? NAI_DEFAULTS.naiMediumNegativeWeight
            const allowPaid = model.naiAllowPaid === true
            const saveQuality = model.naiSaveQuality ?? NAI_DEFAULTS.naiSaveQuality
            const sizeOptions = [
                { value: 'square', label: '사각 · 1024 × 1024' },
                { value: 'portrait', label: '세로 · 832 × 1216' },
                { value: 'landscape', label: '가로 · 1216 × 832' },
                { value: 'custom', label: '직접 지정' },
            ]
            const qualityOptions: { value: string, label: string }[] = [
                { value: 'orig_png', label: '원본 (PNG)' },
                { value: '95', label: 'WebP 95%' },
                { value: '90', label: 'WebP 90%' },
                { value: '85', label: 'WebP 85% (기본)' },
                { value: '80', label: 'WebP 80%' },
                { value: '75', label: 'WebP 75%' },
                { value: '60', label: 'WebP 60%' },
            ]
            const samplers = NAI_SAMPLER_OPTIONS.filter((s) => !(isV5 && s.value === 'ddim_v3'))
            return html`<div class="flex flex-col gap-3 rounded-md border border-darkborderc p-3"><div class="text-sm font-semibold text-textcolor">NovelAI 생성 파라미터</div><div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">기본 크기</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiSizePreset' }, value: 'self' })}>${each(sizeOptions, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${sizePreset === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">폭 (px)</span><input type="number" step="64" min="64" max="4096" value="${width}"${isCustomSize ? EMPTY : html` disabled`} class="${INPUT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiWidth' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">높이 (px)</span><input type="number" step="64" min="64" max="4096" value="${height}"${isCustomSize ? EMPTY : html` disabled`} class="${INPUT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiHeight' }, value: 'self' })} /></label></div><div class="grid grid-cols-1 sm:grid-cols-4 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">샘플러</span><select class="${SELECT_CLASS}"${medium ? html` disabled` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiSampler' }, value: 'self' })}>${each(samplers, (s) => html`<option class="${OPT_CLASS}" value="${s.value}"${sampler === s.value ? html` selected` : EMPTY}>${s.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">Steps (1~50)</span><input type="number" min="1" max="50" value="${medium ? 14 : steps}"${medium ? html` disabled` : EMPTY} class="${INPUT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiSteps' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">CFG Scale</span><input type="number" step="0.1" min="0.1" max="20" value="${scale}" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiScale' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">CFG Rescale</span><input type="number" step="0.05" min="0" max="1" value="${medium ? 0 : rescale}"${medium ? html` disabled` : EMPTY} class="${INPUT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiRescale' }, value: 'self' })} /></label></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">저장 형식 · 품질</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiSaveQuality' }, value: 'self' })}>${each(qualityOptions, (o) => html`<option class="${OPT_CLASS}" value="${o.value}"${String(saveQuality) === o.value ? html` selected` : EMPTY}>${o.label}</option>`)}</select></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">고속 생성 부정 변환 강도 (0.1~5)</span><input type="number" step="0.1" min="0.1" max="5" value="${mediumWeight}"${medium ? EMPTY : html` disabled`} class="${INPUT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiMediumNegativeWeight' }, value: 'self' })} /></label></div><div class="flex flex-wrap items-center gap-4 pt-1"><label class="inline-flex items-center gap-2 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${forceSize ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiForceSize' }, value: 'checked' })} />${checkBoxVisual(forceSize)}<span>기본 크기 강제</span></label><label class="inline-flex items-center gap-2 text-sm ${isV5Full ? 'text-textcolor cursor-pointer' : 'text-textcolor2 opacity-60 cursor-not-allowed'} select-none"><input class="hidden" type="checkbox"${medium ? html` checked` : EMPTY}${isV5Full ? EMPTY : html` disabled`}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiMedium' }, value: 'checked' })} />${checkBoxVisual(medium)}<span>고속 생성 (V5 Full 전용 · 14스텝)</span></label><label class="inline-flex items-center gap-2 text-sm text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${allowPaid ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'naiAllowPaid' }, value: 'checked' })} />${checkBoxVisual(allowPaid)}<span>Anlas 사용 허용 (V5 참고 사진·1MP 초과 크기)</span></label></div></div>`
        })()
        : EMPTY

    const ttsExtra = model.kind === 'tts'
        ? html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">기본 음성 / Voice ID / Speaker ID</span><input type="text" value="${model.ttsVoice ?? ''}" placeholder="alloy, ElevenLabs Voice ID 등" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'ttsVoice' }, value: 'self' })} /></label>`
        : EMPTY

    const currentRef = model.apiKeyRef ?? ''
    const hasInlineKey = model.apiKey.trim() !== ''
    const inlineFallback = currentRef === ''
        ? html`<details class="rounded-md border border-darkborderc px-3 py-2 text-sm text-textcolor2"><summary class="cursor-pointer select-none">개별 API 키 직접 입력 (공용 키 미사용 시)${hasInlineKey ? html` <span class="ml-1 ${BADGE_ACCENT}">저장됨 (${maskApiKey(model.apiKey)})</span>` : EMPTY}</summary><div class="mt-2 flex items-center gap-2"><input type="password" value="" placeholder="${hasInlineKey ? '저장됨 — 변경할 때만 새 API 키 입력' : 'sk-... 또는 API 키 입력'}" autocomplete="off" class="flex-1 ${INPUT_CLASS} font-mono"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'apiKey' }, value: 'self' })} />${hasInlineKey ? html`<button type="button" class="shrink-0 ${BTN_DANGER}"${act({ name: A.clearApiKey, args: { id: model.id } })}>키 삭제</button>` : EMPTY}</div></details>`
        : EMPTY

    const apiKeyField = html`<div class="flex flex-col gap-1"><div class="flex items-center justify-between gap-2"><span class="${LABEL_CLASS}">연결할 공용 API 키</span><button type="button" class="text-xs text-textcolor2 hover:text-textcolor underline"${act({ name: A.selectKind, args: { kind: 'keys' } })}>API 키 관리</button></div><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'apiKeyRef' }, value: 'self' })}><option class="${OPT_CLASS}" value=""${currentRef === '' ? html` selected` : EMPTY}>선택 안 함 (키 없음 / 개별 입력)</option>${each(pool, (k) => html`<option class="${OPT_CLASS}" value="${k.id}"${currentRef === k.id ? html` selected` : EMPTY}>${k.name} (${maskApiKey(k.key)})</option>`)}</select></div>`

    const useFull = model.useFullUrl === true
    const modelIdField = model.kind === 'image'
        ? html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">NovelAI 모델</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'model' }, value: 'self' })}>${each(NAI_MODEL_OPTIONS, (opt) => html`<option class="${OPT_CLASS}" value="${opt.value}"${(model.model || NAI_DEFAULTS.model) === opt.value ? html` selected` : EMPTY}>${opt.label}</option>`)}</select></label>`
        : html`<label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">모델명 (Model ID)</span><input type="text" value="${model.model}" placeholder="${spec.modelPlaceholder}" class="${INPUT_CLASS} font-mono"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'model' }, value: 'self' })} /></label>`
    return html`<div class="flex flex-col gap-4 rounded-md border border-darkborderc p-4"><div class="flex items-center justify-between gap-2"><button type="button" class="${BTN_OUTLINED}"${act({ name: A.closeEdit })}>${icon('ArrowLeft', { size: 15 })}<span>목록으로</span></button><div class="flex items-center gap-2"><button type="button" class="${BTN_OUTLINED}"${act({ name: A.duplicateModel, args: { id: model.id } })}>${icon('Copy', { size: 14 })}<span>복제</span></button><button type="button" class="${BTN_DANGER}"${act({ name: A.removeModel, args: { id: model.id } })}>${icon('Trash2', { size: 14 })}<span>삭제</span></button></div></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">모델 표시 이름</span><input type="text" value="${model.name}" placeholder="예: 내 메인 Claude" class="${INPUT_CLASS}"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'name' }, value: 'self' })} /></label><label class="flex flex-col gap-1"><span class="${LABEL_CLASS}">API 포맷</span><select class="${SELECT_CLASS}"${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'format' }, value: 'self' })}>${each(formats, (f) => html`<option class="${OPT_CLASS}" value="${f.format}"${model.format === f.format ? html` selected` : EMPTY}>${f.label}</option>`)}</select></label></div><div class="flex flex-col gap-1.5"><div class="flex flex-wrap items-center justify-between gap-2"><span class="${LABEL_CLASS}">${useFull ? '전체 요청 주소 (입력값 그대로 사용)' : `기본 주소 (앞부분만 입력 · 뒤에 ${spec.suffix} 자동 결합)`}</span><label class="inline-flex items-center gap-2 text-sm text-textcolor2 hover:text-textcolor cursor-pointer select-none"><input class="hidden" type="checkbox"${useFull ? html` checked` : EMPTY}${act({ name: A.setField, event: 'change', args: { id: model.id, field: 'useFullUrl' }, value: 'checked' })} />${checkBoxVisual(useFull)}<span>전체 주소 직접 사용</span></label></div><input type="url" value="${model.baseUrl}" placeholder="${spec.defaultBaseUrl}" class="${INPUT_CLASS} font-mono"${act({ name: A.setField, event: 'input', args: { id: model.id, field: 'baseUrl' }, value: 'self' })} /><div class="rounded-md border border-darkborderc bg-darkbg px-2.5 py-1.5 text-xs font-mono text-textcolor2 break-all">실제 요청 주소: ${previewUrl}</div></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${modelIdField}${apiKeyField}</div>${inlineFallback}${textExtra}${imageExtra}${ttsExtra}<div class="flex items-center gap-2 pt-3 border-t border-darkborderc"><button type="button" class="${BTN_PRIMARY}"${testing ? html` disabled` : EMPTY}${act({ name: A.testModel, args: { id: model.id }, detach: true })}>${icon('Play', { size: 14 })}<span>${testing ? '테스트 중...' : '연결 테스트'}</span></button></div>${resultBanner}</div>`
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

        const slotsSection = html`<section class="rounded-md border border-darkborderc p-4 mb-5"><h3 class="text-base font-semibold text-textcolor mb-3">전역 기본 모델 지정</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${slotSelect('메인 Text 모델 (채팅)', 'textMain', slots.textMain ?? '', textModels)}${slotSelect('보조 Text 모델 (HypaV3 요약 등)', 'textSub', slots.textSub ?? '', textModels)}${slotSelect('이미지 생성 모델', 'image', slots.image ?? '', imageModels)}${slotSelect('TTS 모델', 'tts', slots.tts ?? '', ttsModels)}${slotSelect('임베딩 모델 (HypaV3 유사도 검색)', 'embedding', slots.embedding ?? '', embModels)}</div></section>`

        const addButton = activeTab === 'keys'
            ? html`<button type="button" class="${BTN_PRIMARY}"${act({ name: A.addPoolKey })}>${icon('Plus', { size: 15 })}<span>새 API 키 추가</span></button>`
            : html`<button type="button" class="${BTN_PRIMARY}"${act({ name: A.addModel })}>${icon('Plus', { size: 15 })}<span>새 모델 추가</span></button>`

        const tabs = html`<div class="flex flex-wrap items-center justify-between gap-2 mb-3"><div class="flex flex-wrap rounded-md border border-selected overflow-hidden">${each(TABS, (t) => {
            const count = t.tab === 'keys' ? pool.length : models.filter((m) => m.kind === t.tab).length
            const active = activeTab === t.tab
            return html`<button type="button"${classAttr('px-3 py-1.5 text-sm transition-colors duration-200', {
                'bg-selected text-textcolor': active,
                'text-textcolor2 hover:bg-darkbg hover:text-textcolor': !active,
            })}${act({ name: A.selectKind, args: { kind: t.tab } })}>${t.label} <span class="text-xs opacity-75">(${count})</span></button>`
        })}</div>${addButton}</div>`

        let body: Html
        if (activeTab === 'keys') {
            body = renderKeyPoolTab(pool, models)
        } else if (editingModel) {
            body = renderEditor(editingModel, pool, testingId === editingModel.id, testResult)
        } else if (filtered.length === 0) {
            body = html`<div class="rounded-md border border-dashed border-darkborderc py-10 px-4 text-center text-sm text-textcolor2">등록된 모델이 없습니다. 오른쪽 위 <strong>새 모델 추가</strong> 버튼을 눌러 등록하세요.</div>`
        } else {
            body = html`<div class="flex flex-col gap-2">${each(filtered, (m) => {
                const spec = getUnifiedFormatSpec(m.format)
                const resolved = resolveUnifiedModelUrl(m)
                const linkedKey = m.apiKeyRef ? pool.find((k) => k.id === m.apiKeyRef) : undefined
                const reasoningBadge = reasoningSummaryBadge(m)
                const extraCount = parseUnifiedAdditionalParams(m.additionalParams).length
                const customFlagBadge = hasCustomFlags(m)
                return html`<div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-darkborderc px-4 py-3"><div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-1.5"><span class="font-semibold text-sm text-textcolor truncate">${m.name}</span><span class="${BADGE_MUTED}">${spec.label}</span>${linkedKey ? html`<span class="${BADGE_MUTED}">키: ${linkedKey.name}</span>` : EMPTY}${m.decoupledStreaming ? html`<span class="${BADGE_MUTED}">디커플드</span>` : EMPTY}${reasoningBadge ? html`<span class="${BADGE_MUTED}">${reasoningBadge}</span>` : EMPTY}${customFlagBadge ? html`<span class="${BADGE_MUTED}">플래그</span>` : EMPTY}${extraCount > 0 ? html`<span class="${BADGE_MUTED}">고급설정 ${extraCount}</span>` : EMPTY}${m.useFullUrl ? html`<span class="${BADGE_MUTED}">전체주소</span>` : EMPTY}</div><div class="text-xs font-mono text-textcolor2 truncate mt-1">${m.model || '(모델명 미입력)'} · ${resolved}</div></div><div class="flex items-center gap-1.5"><button type="button" class="${BTN_PRIMARY}"${act({ name: A.editModel, args: { id: m.id } })}>편집</button><button type="button" class="${BTN_OUTLINED}"${act({ name: A.duplicateModel, args: { id: m.id } })}>복제</button><button type="button" class="${BTN_DANGER}"${act({ name: A.removeModel, args: { id: m.id } })}>삭제</button></div></div>`
            })}</div>`
        }

        const legacyToggle = html`<div class="mt-6 pt-4 border-t border-darkborderc flex items-center justify-between gap-3"><label class="flex items-center gap-2.5 cursor-pointer select-none"><input class="hidden" type="checkbox"${showLegacy ? html` checked` : EMPTY}${act({ name: A.toggleLegacySettings, event: 'change', value: 'checked' })} />${checkBoxVisual(showLegacy)}<span class="flex flex-col"><span class="${LABEL_CLASS}">기존 RisuAI 모델 설정 표시</span><span class="text-xs text-textcolor2">레거시 봇 설정 기능은 그대로 유지되며, 필요할 때만 왼쪽 메뉴에 표시합니다.</span></span></label></div>`

        return html`<div class="flex flex-col w-full"><h2 class="mt-2 mb-1 text-2xl font-bold text-textcolor">모델 관리</h2><p class="mb-4 text-xs text-textcolor2">Text · 이미지 생성 · TTS · 임베딩 모델과 공용 API 키를 한곳에서 등록하고 연결해 사용합니다.</p>${slotsSection}${tabs}${body}${legacyToggle}</div>`
    })
}
