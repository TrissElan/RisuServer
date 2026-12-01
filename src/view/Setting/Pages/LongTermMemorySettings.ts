// 설정 > 장기기억 (HypaV3) 화면.
// 요약 비율·옵션 설정과 프롬프트 템플릿(역할/내용 블록) 구조 편집을 제공한다.
import {
    LONG_TERM_MEMORY_ACTION as A,
    LONG_TERM_MEMORY_SETTINGS,
    blockOpenKey,
    longTermMemoryLocalState,
} from '../../../app/actions/Setting/Pages/LongTermMemoryActions'
import type { HypaPromptTarget } from '../../../app/actions/Setting/Pages/LongTermMemoryActions'
import { parseHypaPromptBlocks } from '../../../domain/hypaPromptTemplate'
import type { HypaPromptBlock, HypaPromptRole } from '../../../domain/hypaPromptTemplate'
import { createHypaV3Preset } from '../../../domain/memory'
import type { HypaV3Settings } from '../../../domain/memory'
import { act, classAttr, dep, each, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { SliderInput } from '../../UI/GUI/SliderInput'

const INPUT_CLASS = 'rounded-md border border-darkborderc bg-transparent px-3 py-1.5 text-sm text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200'
const SELECT_CLASS = 'risu-select rounded-md border border-darkborderc bg-transparent px-3 py-1.5 text-sm text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200'
const OPT_CLASS = 'bg-darkbg appearance-none'
const BTN_PRIMARY = 'inline-flex items-center gap-1 rounded-md border border-darkborderc bg-darkbutton px-3 py-1.5 text-sm text-textcolor hover:bg-selected focus:outline-hidden focus:ring-2 focus:ring-selected transition-colors duration-200'
const BTN_OUTLINED = 'inline-flex items-center gap-1 rounded-md border border-darkborderc bg-transparent px-3 py-1.5 text-sm text-textcolor2 hover:bg-darkbg hover:text-textcolor focus:outline-hidden focus:ring-2 focus:ring-selected transition-colors duration-200 disabled:opacity-30 disabled:cursor-not-allowed'
const BTN_DANGER = 'inline-flex items-center gap-1 rounded-md border border-draculared/50 bg-transparent px-3 py-1.5 text-sm text-draculared hover:bg-draculared/15 focus:outline-hidden focus:ring-2 focus:ring-draculared transition-colors duration-200'
const CHECK_SVG = html`<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="white" class="w-3 h-3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`

const ROLE_OPTIONS: readonly { value: HypaPromptRole, label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'user', label: 'User' },
    { value: 'assistant', label: 'Assistant' },
]

async function ratioRow(
    ctx: ViewContext,
    label: string,
    hint: string,
    field: string,
    value: number,
    max = 1,
): Promise<Html> {
    const pct = Math.round(value * 100)
    const slider = await SliderInput({
        min: 0,
        max,
        step: 0.01,
        value,
        customText: `${value.toFixed(2)} (${pct}%)`,
        bind: { name: A.setNumberField, args: { field } },
    }, ctx)
    return html`<div class="flex flex-col gap-1.5"><span class="text-sm text-textcolor">${label}</span><div class="flex items-center gap-2"><div class="flex-1 min-w-0">${slider}</div><input type="number" min="0" max="${max}" step="0.01" value="${value}" class="w-20 rounded-md border border-darkborderc bg-transparent px-2 py-1 text-xs font-mono text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200"${act({ name: A.setNumberField, event: 'input', args: { field }, value: 'self' })} /></div><span class="text-xs text-textcolor2">${hint}</span></div>`
}

function numberRow(
    label: string,
    hint: string,
    field: string,
    value: number,
    min = 1,
    max?: number,
): Html {
    return html`<label class="flex flex-col gap-1"><span class="text-sm text-textcolor">${label}</span><input type="number" min="${min}"${max !== undefined ? html` max="${max}"` : EMPTY} value="${value}" class="${INPUT_CLASS} font-mono"${act({ name: A.setNumberField, event: 'input', args: { field }, value: 'self' })} /><span class="text-xs text-textcolor2">${hint}</span></label>`
}

function checkOption(label: string, hint: string, field: string, checked: boolean): Html {
    return html`<label class="flex items-start gap-2.5 rounded-md border border-darkborderc px-3 py-2.5 cursor-pointer select-none hover:bg-darkbg/50 transition-colors duration-200"><input class="hidden" type="checkbox"${checked ? html` checked` : EMPTY}${act({ name: A.setBoolField, event: 'change', args: { field }, value: 'checked' })} /><span class="mt-0.5 w-5 h-5 min-w-5 min-h-5 rounded-md border-2 border-darkborderc flex justify-center items-center ${checked ? 'bg-darkborderc' : 'bg-darkbutton'} transition-colors duration-200" aria-hidden="true">${checked ? CHECK_SVG : EMPTY}</span><span class="flex flex-col gap-0.5"><span class="text-sm text-textcolor">${label}</span><span class="text-xs text-textcolor2">${hint}</span></span></label>`
}

async function renderRatiosTab(ctx: ViewContext, s: HypaV3Settings): Promise<Html> {
    const extraMax = Math.max(0, Number((1 - s.memoryTokensRatio).toFixed(2)))
    const randomRatio = Math.max(0, Number((1 - s.recentMemoryRatio - s.similarMemoryRatio).toFixed(2)))
    const randomPct = Math.round(randomRatio * 100)

    const [rMem, rExtra, rRecent, rSimilar] = await Promise.all([
        ratioRow(ctx, '장기기억 토큰 비율', '전체 컨텍스트 중 HypaV3 요약이 차지하는 최대 비율입니다.', 'memoryTokensRatio', s.memoryTokensRatio, 1),
        ratioRow(ctx, '추가 요약 비율', '컨텍스트 초과 시 한 번에 미리 더 요약해 두는 여유 비율입니다.', 'extraSummarizationRatio', s.extraSummarizationRatio, extraMax),
        ratioRow(ctx, '최근 기억 비율', '시간순으로 가장 최근 요약에 배정되는 비율입니다.', 'recentMemoryRatio', s.recentMemoryRatio, 1),
        ratioRow(ctx, '유사 기억 비율', '임베딩 유사도 검색으로 뽑은 요약에 배정되는 비율입니다.', 'similarMemoryRatio', s.similarMemoryRatio, 1),
    ])

    return html`<div class="flex flex-col gap-4"><section class="rounded-md border border-darkborderc p-4 flex flex-col gap-4"><h3 class="text-base font-semibold text-textcolor">요약 비율 및 범위</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${rMem}${rExtra}</div><div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-darkborderc">${numberRow('1회 요약 최대 메시지 수', '한 묶음으로 묶어 요약할 최대 대화 수', 'maxChatsPerSummary', s.maxChatsPerSummary, 1)}${numberRow('유사도 검색 쿼리 메시지 수', '임베딩 검색에 사용할 최근 메시지 수 (1~20)', 'queryChatCount', s.queryChatCount, 1, 20)}<label class="flex flex-col gap-1"><span class="text-sm text-textcolor">요약 구분자</span><input type="text" value="${s.summaryChunkSeparator}" placeholder="\\n\\n" class="${INPUT_CLASS} font-mono"${act({ name: A.setTextField, event: 'input', args: { field: 'summaryChunkSeparator' }, value: 'self' })} /><span class="text-xs text-textcolor2">요약 블록 사이 구분 문자열</span></label></div></section><section class="rounded-md border border-darkborderc p-4 flex flex-col gap-4"><h3 class="text-base font-semibold text-textcolor">기억 배분 비율 (최근 · 유사 · 무작위)</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${rRecent}${rSimilar}</div><div class="rounded-md border border-darkborderc bg-darkbg px-3 py-2 flex items-center justify-between text-xs"><span class="text-textcolor2">무작위 기억 비율 (자동 계산 = 1 - 최근 - 유사)</span><span class="font-mono font-semibold text-textcolor">${randomRatio.toFixed(2)} (${randomPct}%)</span></div></section><section class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><h3 class="text-base font-semibold text-textcolor">동작 옵션</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${checkOption('고아 기억 보존', '메시지가 삭제·수정되어도 기존 요약을 유지합니다.', 'preserveOrphanedMemory', s.preserveOrphanedMemory)}${checkOption('리롤 시 정규식 스크립트 적용', '요약 재시도 시 활성 정규식 스크립트를 반영합니다.', 'processRegexScript', s.processRegexScript)}${checkOption('유저 메시지 요약 제외', '사용자 발화는 요약 대상에서 건너뜁니다.', 'doNotSummarizeUserMessage', s.doNotSummarizeUserMessage)}${checkOption('유사도 보정 사용', '유사도 점수 편차를 보정합니다.', 'enableSimilarityCorrection', s.enableSimilarityCorrection)}${checkOption('새 채팅에서 장기기억 자동 켜기', '캐릭터/채팅 전환 시 장기기억을 자동으로 켭니다.', 'alwaysToggleOn', s.alwaysToggleOn)}</div><details class="mt-1 rounded-md border border-darkborderc p-3"${s.useExperimentalImpl ? html` open` : EMPTY}><summary class="cursor-pointer select-none text-sm text-textcolor2 hover:text-textcolor">고급 / 실험적 병렬 처리 옵션</summary><div class="mt-3 flex flex-col gap-3">${checkOption('실험적 병렬 요약/임베딩 사용', '요약과 임베딩 요청을 병렬로 처리합니다.', 'useExperimentalImpl', s.useExperimentalImpl)}${s.useExperimentalImpl ? html`<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${numberRow('분당 요약 요청 제한 (RPM)', '요약 API 분당 최대 호출 수', 'summarizationRequestsPerMinute', s.summarizationRequestsPerMinute, 1)}${numberRow('요약 최대 동시 요청', '동시에 실행할 요약 요청 수 (1~10)', 'summarizationMaxConcurrent', s.summarizationMaxConcurrent, 1, 10)}${numberRow('분당 임베딩 요청 제한 (RPM)', '임베딩 API 분당 최대 호출 수', 'embeddingRequestsPerMinute', s.embeddingRequestsPerMinute, 1)}${numberRow('임베딩 최대 동시 요청', '동시에 실행할 임베딩 요청 수 (1~10)', 'embeddingMaxConcurrent', s.embeddingMaxConcurrent, 1, 10)}</div>` : EMPTY}</div></details></section></div>`
}

function renderPromptBlockEditor(
    title: string,
    description: string,
    target: HypaPromptTarget,
    rawPrompt: string,
    blocks: HypaPromptBlock[],
    closedBlocks: Set<string>,
): Html {
    const hasSlot = blocks.some((b) => b.content.includes('{{slot}}'))
    const slotWarning = !hasSlot
        ? html`<div class="rounded-md border border-draculared/50 px-3 py-2 text-xs text-draculared">안내: 어느 블록에도 <code>{{slot}}</code>이 없습니다. 요약할 대화 본문이 들어갈 위치에 <code>{{slot}}</code>을 포함하세요.</div>`
        : EMPTY

    const cards = each(blocks, (block, i) => {
        const isClosed = closedBlocks.has(blockOpenKey(target, i))
        const isSlotBlock = block.content.includes('{{slot}}')
        const preview = block.content.trim().replace(/\s+/g, ' ').slice(0, 60)
        return html`<div class="rounded-md border border-darkborderc overflow-hidden"><div class="flex items-center justify-between gap-2 px-3 py-2 bg-darkbg border-b border-darkborderc"><button type="button" class="flex-1 min-w-0 flex items-center gap-2 text-left"${act({ name: A.togglePromptBlockOpen, args: { target, index: i } })}>${icon(isClosed ? 'ChevronRight' : 'ChevronDown', { size: 14 })}<span class="text-xs font-semibold text-textcolor2">#${i + 1}</span><span class="rounded-md border border-darkborderc bg-bgcolor px-2 py-0.5 text-xs uppercase text-textcolor">${block.role}</span>${isSlotBlock ? html`<span class="rounded-md border border-borderc bg-darkbutton px-2 py-0.5 text-xs text-textcolor">{{slot}} 포함</span>` : EMPTY}${isClosed && preview ? html`<span class="text-xs text-textcolor2 truncate">${preview}</span>` : EMPTY}</button><div class="flex items-center gap-1 shrink-0"><button type="button" title="위로 이동" class="rounded-md border border-darkborderc bg-transparent p-1 text-textcolor2 hover:bg-bgcolor hover:text-textcolor disabled:opacity-30 transition-colors"${i === 0 ? html` disabled` : EMPTY}${act({ name: A.movePromptBlock, args: { target, index: i, dir: -1 } })}>${icon('ArrowUp', { size: 12 })}</button><button type="button" title="아래로 이동" class="rounded-md border border-darkborderc bg-transparent p-1 text-textcolor2 hover:bg-bgcolor hover:text-textcolor disabled:opacity-30 transition-colors"${i === blocks.length - 1 ? html` disabled` : EMPTY}${act({ name: A.movePromptBlock, args: { target, index: i, dir: 1 } })}>${icon('ArrowDown', { size: 12 })}</button><button type="button" title="블록 삭제" class="rounded-md border border-draculared/50 bg-transparent p-1 text-draculared hover:bg-draculared/15 transition-colors"${act({ name: A.removePromptBlock, args: { target, index: i } })}>${icon('Trash2', { size: 12 })}</button></div></div>${isClosed ? EMPTY : html`<div class="p-3 flex flex-col gap-2"><label class="flex items-center gap-2"><span class="text-xs text-textcolor2 shrink-0">역할 (Role)</span><select class="risu-select rounded-md border border-darkborderc bg-transparent px-2.5 py-1 text-xs text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200"${act({ name: A.setPromptBlockRole, event: 'change', args: { target, index: i }, value: 'self' })}>${each(ROLE_OPTIONS, (opt) => html`<option class="${OPT_CLASS}" value="${opt.value}"${block.role === opt.value ? html` selected` : EMPTY}>${opt.label}</option>`)}</select></label><textarea rows="4" placeholder="프롬프트 내용을 입력하세요. 대화 본문 삽입 자리는 {{slot}} 으로 적습니다." class="w-full rounded-md border border-darkborderc bg-transparent px-3 py-2 text-xs font-mono text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden resize-y transition-colors duration-200"${act({ name: A.setPromptBlockContent, event: 'input', args: { target, index: i }, value: 'self' })}>${block.content}</textarea></div>`}</div>`
    })

    return html`<section class="rounded-md border border-darkborderc p-4 flex flex-col gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><div><h3 class="text-base font-semibold text-textcolor">${title}</h3><p class="text-xs text-textcolor2 mt-0.5">${description}</p></div><button type="button" class="${BTN_OUTLINED} text-xs py-1"${act({ name: A.resetPromptBlocks, args: { target } })}>기본값 복원</button></div>${slotWarning}<div class="flex flex-col gap-2">${cards}</div><div class="flex flex-wrap items-center gap-2 pt-1"><button type="button" class="${BTN_PRIMARY}"${act({ name: A.addPromptBlock, args: { target, preset: 'plain' } })}>${icon('Plus', { size: 14 })}<span>프롬프트 블록 추가</span></button><button type="button" class="${BTN_OUTLINED}"${act({ name: A.addPromptBlock, args: { target, preset: 'slot' } })}>${icon('Plus', { size: 14 })}<span>대화 본문 ({{slot}}) 블록 추가</span></button></div><details class="rounded-md border border-darkborderc px-3 py-2"><summary class="cursor-pointer select-none text-xs text-textcolor2 hover:text-textcolor">저장되는 ChatML 미리보기 (원본 HypaV3 호환 형식)</summary><pre class="mt-2 whitespace-pre-wrap break-all text-xs font-mono text-textcolor2">${rawPrompt || '(기본값 사용)'}</pre></details></section>`
}

export const LongTermMemorySettings: Component = async (_props, ctx: ViewContext) => {
    return ctx.region(regionId(LONG_TERM_MEMORY_SETTINGS), [
        dep.dbField('hypaV3'),
        dep.dbField('hypaV3Presets'),
        dep.dbField('hypaV3PresetId'),
        dep.local(LONG_TERM_MEMORY_SETTINGS),
    ], async (c) => {
        const db = c.getDatabase()
        const presets = db?.hypaV3Presets?.length ? db.hypaV3Presets : [createHypaV3Preset('Default')]
        const presetId = Math.max(0, Math.min(db?.hypaV3PresetId ?? 0, presets.length - 1))
        const current = presets[presetId]
        const settings = current.settings

        const st = longTermMemoryLocalState(c.local)
        const subTab = st.subTab.get()
        const closedBlocks = st.closedBlocks.get()

        const header = html`<div class="mb-4"><h2 class="text-2xl font-bold mt-2 mb-1 text-textcolor">장기기억 (HypaV3)</h2><p class="text-xs text-textcolor2">요약 비율과 요약 프롬프트 템플릿을 설정합니다. 채팅방별 활성화는 채팅 화면의 <strong>하이파메모리 토글</strong>을 사용하며, 요약·임베딩 모델은 <strong>모델 관리</strong>의 보조 Text / 임베딩 슬롯을 사용합니다.</p></div>`

        const presetBar = html`<div class="rounded-md border border-darkborderc p-3 mb-4 flex flex-wrap items-center justify-between gap-2"><div class="flex items-center gap-2 flex-1 min-w-0"><span class="text-xs font-medium text-textcolor2 shrink-0">프리셋</span><select class="flex-1 min-w-0 ${SELECT_CLASS}"${act({ name: A.setPresetId, event: 'change', value: 'self' })}>${each(presets, (p, i) => html`<option class="${OPT_CLASS}" value="${i}"${i === presetId ? html` selected` : EMPTY}>${p.name}</option>`)}</select></div><div class="flex items-center gap-1.5 shrink-0"><button type="button" class="${BTN_PRIMARY}"${act({ name: A.addPreset })}>${icon('Plus', { size: 14 })}<span>추가</span></button><button type="button" class="${BTN_OUTLINED}"${act({ name: A.renamePreset })}>${icon('Pencil', { size: 13 })}<span>이름 변경</span></button><button type="button" class="${BTN_DANGER}"${act({ name: A.removePreset })}>${icon('Trash2', { size: 13 })}<span>삭제</span></button></div></div>`

        const tabs = html`<div class="flex w-full rounded-md border border-selected mb-4"><button type="button"${classAttr('p-2 flex-1 text-sm transition-colors duration-200', {
            'bg-selected text-textcolor': subTab === 'ratios',
            'text-textcolor2 hover:text-textcolor': subTab !== 'ratios',
        })}${act({ name: A.setSubTab, args: { tab: 'ratios' } })}>요약 비율 · 설정</button><button type="button"${classAttr('p-2 flex-1 text-sm transition-colors duration-200', {
            'bg-selected text-textcolor': subTab === 'prompts',
            'text-textcolor2 hover:text-textcolor': subTab !== 'prompts',
        })}${act({ name: A.setSubTab, args: { tab: 'prompts' } })}>요약 프롬프트 (템플릿)</button></div>`

        const body = subTab === 'ratios'
            ? await renderRatiosTab(c, settings)
            : html`<div class="flex flex-col gap-4">${renderPromptBlockEditor(
                '요약 프롬프트 (Summarization)',
                '대화를 장기기억 요약으로 만들 때 전달할 메시지 블록 순서입니다. ChatML 태그를 직접 쓰지 않아도 자동으로 변환 저장됩니다.',
                'summary',
                settings.summarizationPrompt,
                parseHypaPromptBlocks(settings.summarizationPrompt, 'summary'),
                closedBlocks,
            )}${renderPromptBlockEditor(
                '재요약 프롬프트 (Re-Summarization)',
                '기존 요약을 다시 요약할 때 사용하는 블록 순서입니다.',
                'resummary',
                settings.reSummarizationPrompt,
                parseHypaPromptBlocks(settings.reSummarizationPrompt, 'resummary'),
                closedBlocks,
            )}</div>`

        return html`<div class="flex flex-col w-full">${header}${presetBar}${tabs}${body}</div>`
    })
}
