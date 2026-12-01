// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:997-1342 (긴 기억 칸: 기억 방식, HypaV3 설정과 프리셋, 임베딩)
//
// 원본과 다르게 가는 것(AGENTS.md 원본과 다르게 가는 것). 칸마다의 결정은 src/app/actions/Setting/Pages/OtherBot/otherBotSettingsModel.ts 머리 주석과 보고에 있다.
// - 기억 방식 select 는 None 과 HypaV3 만 있다(제외하는 기능 > HypaV3를 뺀 기억 방식). 원본 1041-1044행의 SupaMemory, HypaMemory V2, Hanurai 선택지와
//   그 갈래의 칸(1048-1072, 1276-1297행)은 그리지 않는다.
// - 임베딩 모델 select(1300-1320행)는 없다. 사용자 지정 칸(1327-1334행)은 늘 그린다(바꾸는 기능 > 임베딩 모델). OpenAI 키(1322-1325행)와 Voyage 키(1336-1339행) 칸은 그리지 않는다.
// - 요약 모델 select 에는 'subModel' 만 있다(1200-1204행의 web-llm 모델은 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능).
//
// 옮긴 방식
// - {#await getMaxMemoryRatio()} 는 지역 상태 maxMemoryRatio 를 읽는다(받은 값이 없으면 원본처럼 아무것도 그리지 않는다).
// - 프리셋 select 의 <option> 은 OptionInput 이 낸다(class 가 같다).
// - 'Advanced Settings' Accordion 은 원본처럼 열렸을 때만 안쪽을 만든다.
import { accordionLocalState } from '../../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../../app/actions/UI/model/modelArgs'
import { OTHER_BOT_SETTINGS_ACTION as A, currentHypaSettings, hypaSelectValueOf, hypaTypeOf } from '../../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import { EMPTY, act, html, icon } from '../../../core'
import type { Html } from '../../../core'
import { Help } from '../../../Others/Help'
import { Accordion } from '../../../UI/Accordion'
import { NumberInput } from '../../../UI/GUI/NumberInput'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../../UI/GUI/TextAreaInput'
import { accordion, createWidgets, field, label } from './common'
import type { OtherBotEnv } from './common'


const PRESET_BUTTON = 'mr-2 text-textcolor2 hover:text-green-500 cursor-pointer'
const PRESET_SELECT = 'risu-select border border-darkborderc focus:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200 text-md px-4 py-2 mb-1'

export async function longTermMemorySection(env: OtherBotEnv): Promise<Html> {
    return accordion(env, 'OtherBotSettings/longTermMemory', env.ctx.language.longTermMemory, () => longTermMemoryBody(env))
}

async function longTermMemoryBody(env: OtherBotEnv): Promise<Html> {
    const { ctx, db } = env
    const language = ctx.language
    const w = createWidgets(env)
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }
    const type = hypaTypeOf(db)
    // select 의 값과 선택지의 선택 여부는 원본 1001-1005행의 값으로 계산한다. 값이 hypaV2·supaMemory·hanuraiMemory 이면 어느 선택지도 고르지 않은 모습이 된다.
    const selected = hypaSelectValueOf(db)

    // 원본 999-1046행
    push(label('text-textcolor mt-4', language.type))
    push(await SelectInput({
        className: 'mb-4',
        value: selected,
        bind: { name: A.setHypaType },
        children: html`${await OptionInput({ value: 'none', bound: selected === 'none', children: html`None` }, ctx)}${await OptionInput({ value: 'hypaV3', bound: selected === 'hypaV3', children: html`${language.HypaMemory} V3` }, ctx)}`,
    }, ctx))

    // 원본 1073-1275행
    if (type === 'hypaV3') {
        push(await hypaV3Block(env))
    }

    // 원본 1299-1334행: 임베딩 선택은 없고 사용자 지정 칸만 있다.
    push(label('text-textcolor', html`${language.embedding} ${await Help({ key: 'embedding' }, ctx)}`))
    push(label('text-textcolor', 'URL'), await w.text(['hypaCustomSettings', 'url'], { size: 'sm', marginBottom: true }))
    push(label('text-textcolor', 'Key/Password'), await w.text(['hypaCustomSettings', 'key'], { size: 'sm', marginBottom: true }))
    push(label('text-textcolor', 'Request Model'), await w.text(['hypaCustomSettings', 'model'], { size: 'sm', marginBottom: true }))
    return html`${parts}`
}

// 원본 1073-1275행
async function hypaV3Block(env: OtherBotEnv): Promise<Html> {
    const { ctx, db, state } = env
    const language = ctx.language
    const L = language.hypaV3Settings
    const w = createWidgets(env)
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }
    const help = (key: Parameters<typeof Help>[0]['key']) => Help({ key }, ctx)

    push(label('max-w-full mb-6 text-sm text-wrap wrap-break-word text-textcolor2', L.descriptionLabel))
    push(label('text-textcolor', 'Preset'))
    const presetOptions: Html[] = []
    for (const [i, preset] of (db.hypaV3Presets ?? []).entries()) {
        presetOptions.push(await OptionInput({ value: i, bound: i === db.hypaV3PresetId, children: html`${preset.name}` }, ctx))
    }
    push(html`<select class="${PRESET_SELECT}"${act({ name: A.setHypaPresetId, event: 'change', value: 'self' })}>${presetOptions}</select>`)

    // 원본 1084-1192행
    const button = (name: string, iconName: string) => html`<button class="${PRESET_BUTTON}"${act({ name })}>${icon(iconName, { size: 24 })}</button>`
    push(html`<div class="flex items-center mb-8">${button(A.addHypaPreset, 'PlusIcon')}${button(A.renameHypaPreset, 'PencilIcon')}${button(A.removeHypaPreset, 'TrashIcon')}<div class="ml-2 mr-4 w-px h-full bg-darkborderc"></div>${button(A.exportHypaPreset, 'DownloadIcon')}${button(A.importHypaPreset, 'HardDriveUploadIcon')}</div>`)

    // 원본 1194-1273행
    const settings = currentHypaSettings(db)
    if (settings) {
        const base = ['hypaV3Presets', db.hypaV3PresetId, 'settings'] as const
        const at = (key: string) => [...base, key]
        const row = (name: string, content: Html, extra: Html | string = '') => html`${label('text-textcolor', html`${name} ${extra}`)}${content}`
        const checkRow = async (name: string, key: string, helpKey: Parameters<typeof Help>[0]['key']) =>
            html`<div class="mb-2 flex items-center">${await w.check(at(key), { name })}${await help(helpKey)}</div>`

        // 원본 1197-1205행: 요약 모델은 'subModel' 하나뿐이다.
        push(label('text-textcolor', `${language.SuperMemory} ${language.model}`), await w.select(at('summarizationModel'), [['subModel', language.submodel]], 'mb-4'))
        // 원본 1206-1213행
        push(label('text-textcolor', html`${language.summarizationPrompt} ${await help('summarizationPrompt')}`))
        push(html`<div class="mb-4">${await TextAreaInput({ size: 'sm', placeholder: L.supaMemoryPromptPlaceHolder, value: settings.summarizationPrompt, bind: field(at('summarizationPrompt')), instance: 'hypaV3SummarizationPrompt' }, ctx)}</div>`)
        push(label('text-textcolor', html`${language.reSummarizationPrompt} ${await help('reSummarizationPrompt')}`))
        push(html`<div class="mb-4">${await TextAreaInput({ size: 'sm', placeholder: L.supaMemoryPromptPlaceHolder, value: settings.reSummarizationPrompt, bind: field(at('reSummarizationPrompt')), instance: 'hypaV3ReSummarizationPrompt' }, ctx)}</div>`)
        // 원본 1214-1219행
        const ratio = state.maxMemoryRatio.get()
        if (ratio?.status === 'done') {
            push(label('text-textcolor', L.maxMemoryTokensRatioLabel), await NumberInput({ marginBottom: true, disabled: true, size: 'sm', value: ratio.value }, ctx))
        } else if (ratio?.status === 'error') {
            push(label('mb-4 text-red-400', L.maxMemoryTokensRatioError))
        }
        // 원본 1220-1235행
        push(await row(L.memoryTokensRatioLabel, await w.slider(at('memoryTokensRatio'), { marginBottom: true, min: 0, max: 1, step: 0.01, fixed: 2 }), await help('hypaV3MemoryTokensRatio')))
        push(await row(L.extraSummarizationRatioLabel, await w.slider(at('extraSummarizationRatio'), { marginBottom: true, min: 0, max: 1 - settings.memoryTokensRatio, step: 0.01, fixed: 2 }), await help('hypaV3ExtraSummarizationRatio')))
        push(await row(L.maxChatsPerSummaryLabel, await w.number(at('maxChatsPerSummary'), { marginBottom: true, size: 'sm', min: 1 }), await help('hypaV3MaxChatsPerSummary')))
        push(await row(L.queryChatCountLabel, await w.number(at('queryChatCount'), { marginBottom: true, size: 'sm', min: 1, max: 20 }), await help('hypaV3QueryChatCount')))
        push(await row(L.summaryChunkSeparatorLabel, await w.text(at('summaryChunkSeparator'), { marginBottom: true, size: 'sm' }), await help('hypaV3SummaryChunkSeparator')))
        push(await row(L.recentMemoryRatioLabel, await w.slider(at('recentMemoryRatio'), { marginBottom: true, min: 0, max: 1, step: 0.01, fixed: 2 }), await help('hypaV3RecentMemoryRatio')))
        push(await row(L.similarMemoryRatioLabel, await w.slider(at('similarMemoryRatio'), { marginBottom: true, min: 0, max: 1, step: 0.01, fixed: 2 }), await help('hypaV3SimilarMemoryRatio')))
        push(await row(L.randomMemoryRatioLabel, await NumberInput({
            marginBottom: true, disabled: true, size: 'sm', value: parseFloat((1 - settings.recentMemoryRatio - settings.similarMemoryRatio).toFixed(2)),
        }, ctx), await help('hypaV3RandomMemoryRatio')))
        // 원본 1236-1247행
        push(await checkRow(L.preserveOrphanedMemoryLabel, 'preserveOrphanedMemory', 'hypaV3PreserveOrphanedMemory'))
        push(await checkRow(L.applyRegexScriptWhenRerollingLabel, 'processRegexScript', 'hypaV3ProcessRegexScript'))
        push(await checkRow(L.doNotSummarizeUserMessageLabel, 'doNotSummarizeUserMessage', 'hypaV3DoNotSummarizeUserMessage'))
        // 원본 1248-1272행
        const open = accordionLocalState(ctx.local, instanceKey('OtherBotSettings/hypaAdvanced')).open.get()
        let advanced: Html = EMPTY
        if (open) {
            const inner: Html[] = [
                await checkRow('Use Experimental Implementation', 'useExperimentalImpl', 'hypaV3UseExperimentalImpl'),
                await checkRow('Always Toggle On', 'alwaysToggleOn', 'hypaV3AlwaysToggleOn'),
            ]
            if (settings.useExperimentalImpl) {
                inner.push(await row('Summarization Requests Per Minute', await w.number(at('summarizationRequestsPerMinute'), { marginBottom: true, size: 'sm', min: 1 }), await help('hypaV3SummarizationRequestsPerMinute')))
                inner.push(await row('Summarization Max Concurrent', await w.number(at('summarizationMaxConcurrent'), { marginBottom: true, size: 'sm', min: 1, max: 10 }), await help('hypaV3SummarizationMaxConcurrent')))
                inner.push(await row('Embedding Requests Per Minute', await w.number(at('embeddingRequestsPerMinute'), { marginBottom: true, size: 'sm', min: 1 }), await help('hypaV3EmbeddingRequestsPerMinute')))
                inner.push(await row('Embedding Max Concurrent', await w.number(at('embeddingMaxConcurrent'), { marginBottom: true, size: 'sm', min: 1, max: 10 }), await help('hypaV3EmbeddingMaxConcurrent')))
            } else {
                inner.push(await checkRow(L.enableSimilarityCorrectionLabel, 'enableSimilarityCorrection', 'hypaV3EnableSimilarityCorrection'))
            }
            advanced = html`${inner}`
        }
        push(await Accordion({ name: 'Advanced Settings', styled: true, instance: 'OtherBotSettings/hypaAdvanced', children: advanced }, ctx))
    }

    push(html`<div class="mb-8"></div>`)
    return html`${parts}`
}
