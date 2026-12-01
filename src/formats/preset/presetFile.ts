// 프리셋 파일 형식(.risup, .risupreset, JSON)과 다른 앱의 프리셋 JSON 가져오기. 바이트와 botPreset 사이의 변환만 한다.
// 파일 선택·다운로드·알림창·화면 갱신·전역 상태 대입은 하지 않는다.
import { BrowserBuffer } from '../../shared/browserBuffer'
import { encode as encodeMsgpack, decode as decodeMsgpack } from '../../shared/msgpack'
import * as fflate from 'fflate'
import { decryptBuffer, encryptBuffer } from '../../shared/crypto'
import { decodeRPack, encodeRPack } from '../../shared/rpack'
import { safeStructuredClone } from '../../shared/clone'
import type { botPreset } from '../../domain/botpreset'
import { prebuiltPresets } from '../../domain/presetTemplates'
import { normalizePromptTemplate } from '../../domain/prompt'

export interface PresetFileInput {
    name: string
    data: Uint8Array
}

export interface PresetExportResult {
    // 키·주소를 비운 프리셋 복제본
    data: botPreset
    // 파일 바이트
    buf: Uint8Array
    // 내려받을 때의 파일 이름
    fileName: string
}

// 원본: reference/src/ts/storage/database.svelte.ts:2339-2346 (downloadPreset 의 복제와 키 비우기)
export function sanitizePresetForExport(preset: botPreset): botPreset {
    let pres = safeStructuredClone(preset)
    pres.openAIKey = ''
    pres.forceReplaceUrl = ''
    pres.forceReplaceUrl2 = ''
    pres.proxyKey = ''
    pres.textgenWebUIStreamURL = ''
    pres.textgenWebUIBlockingURL = ''
    return pres
}

// 원본: reference/src/ts/storage/database.svelte.ts:2348-2350 (type === 'json')
// 호출하는 쪽이 먼저 saveCurrentPreset 을 해서 현재 설정을 프리셋에 반영해 둔다(원본 2337줄).
export function exportPresetJson(preset: botPreset): PresetExportResult {
    const pres = sanitizePresetForExport(preset)
    return {
        data: pres,
        buf: BrowserBuffer.from(JSON.stringify(pres, null, 2)),
        fileName: pres.name + "_preset.json"
    }
}

// 원본: reference/src/ts/storage/database.svelte.ts:2351-2372 (type === 'risupreset' 또는 'return')
// now: 원본에서 fflate 가 gzip 머리에 적던 Date.now()(밀리초). 원본: reference/src/ts/storage/database.svelte.ts:2352
export async function exportPresetRisup(preset: botPreset, now: number): Promise<PresetExportResult> {
    const pres = sanitizePresetForExport(preset)
    const buf = fflate.compressSync(encodeMsgpack({
        presetVersion: 2,
        type: 'preset',
        preset: await encryptBuffer(
            encodeMsgpack(pres),
            'risupreset'
        )
    }), { mtime: now })

    const buf2 = await encodeRPack(buf)

    return {
        data: pres,
        buf: buf2,
        fileName: pres.name + "_preset.risup"
    }
}

// 원본: reference/src/ts/storage/database.svelte.ts:2395-2410
// 파일 이름 끝으로 갈래를 정한다. .risup/.risupreset 이 아니면 JSON 이다.
// 프리셋 틀은 얕은 펼침({...presetTemplate, ...읽은 값})으로 합친다. 읽은 값에 없는 필드는 틀의 같은 객체를 그대로 가리킨다.
// .risup/.risupreset 인데 presetVersion·type 이 맞지 않으면 원본처럼 undefined 를 돌려준다.
export async function parsePresetFile(f: PresetFileInput, presetTemplate: botPreset): Promise<any> {
    let pre: any
    if (f.name.endsWith('.risupreset') || f.name.endsWith('.risup')) {
        let data = f.data
        if (f.name.endsWith('.risup')) {
            data = await decodeRPack(data)
        }
        const decoded = await decodeMsgpack(fflate.decompressSync(data))
        if ((decoded.presetVersion === 0 || decoded.presetVersion === 2) && decoded.type === 'preset') {
            pre = { ...presetTemplate, ...decodeMsgpack(BrowserBuffer.from(await decryptBuffer(decoded.preset ?? decoded.pres, 'risupreset'))) }
        }
    }
    else {
        pre = { ...presetTemplate, ...(JSON.parse(BrowserBuffer.from(f.data).toString('utf-8'))) }
    }
    return pre
}

// 원본: reference/src/ts/storage/database.svelte.ts:2411-2548 (importPreset 의 변환 부분)
// 돌려준 프리셋을 db.botPresets 뒤에 붙이는 것은 부르는 쪽이 한다(원본 2435, 2541, 2548줄).
// 원본 2545-2547줄의 botPresets 가 배열이 아니면 빈 배열로 바꾸는 것도 부르는 쪽 몫이다.
// pre 가 undefined 이면 원본처럼 TypeError 가 난다.
export function convertImportedPreset(pre: any, presetTemplate: botPreset): botPreset {
    if (pre?.promptTemplate !== undefined) {
        pre.promptTemplate = normalizePromptTemplate(pre.promptTemplate)
    }
    if (pre.presetVersion && pre.presetVersion >= 3) {
        //NAI preset
        const pr: any = safeStructuredClone(prebuiltPresets.NAI)
        pr.temperature = pre.parameters.temperature * 100
        pr.maxResponse = pre.parameters.max_length
        pr.NAISettings.topK = pre.parameters.top_k
        pr.NAISettings.topP = pre.parameters.top_p
        pr.NAISettings.topA = pre.parameters.top_a
        pr.NAISettings.typicalp = pre.parameters.typical_p
        pr.NAISettings.tailFreeSampling = pre.parameters.tail_free_sampling
        pr.NAISettings.repetitionPenalty = pre.parameters.repetition_penalty
        pr.NAISettings.repetitionPenaltyRange = pre.parameters.repetition_penalty_range
        pr.NAISettings.repetitionPenaltySlope = pre.parameters.repetition_penalty_slope
        pr.NAISettings.frequencyPenalty = pre.parameters.repetition_penalty_frequency
        pr.NAISettings.repostitionPenaltyPresence = pre.parameters.repetition_penalty_presence
        pr.PresensePenalty = pre.parameters.repetition_penalty_presence * 100
        pr.NAISettings.cfg_scale = pre.parameters.cfg_scale
        pr.NAISettings.mirostat_lr = pre.parameters.mirostat_lr
        pr.NAISettings.mirostat_tau = pre.parameters.mirostat_tau
        pr.name = pre.name ?? "Imported"
        return pr
    }

    if (Array.isArray(pre?.prompt_order?.[0]?.order) && Array.isArray(pre?.prompts)) {
        //ST preset
        const pr: any = safeStructuredClone(presetTemplate)
        pr.promptTemplate = []

        function findPrompt(identifier: number) {
            return pre.prompts.find((p: any) => p.identifier === identifier)
        }
        pr.temperature = (pre.temperature ?? 0.8) * 100
        pr.frequencyPenalty = (pre.frequency_penalty ?? 0.7) * 100
        pr.PresensePenalty = (pre.presence_penalty * 0.7) * 100
        pr.top_p = pre.top_p ?? 1

        for (const prompt of pre.prompt_order[0].order) {
            if (!prompt?.enabled) {
                continue
            }
            const p = findPrompt(prompt?.identifier ?? '')
            if (p) {
                switch (p.identifier) {
                    case 'main': {
                        pr.promptTemplate.push({
                            type: 'plain',
                            type2: 'main',
                            text: p.content ?? "",
                            role: p.role ?? "system"
                        })
                        break
                    }
                    case 'jailbreak':
                    case 'nsfw': {
                        pr.promptTemplate.push({
                            type: 'jailbreak',
                            type2: 'normal',
                            text: p.content ?? "",
                            role: p.role ?? "system"
                        })
                        break
                    }
                    case 'dialogueExamples':
                    case 'charPersonality':
                    case 'scenario': {
                        break //ignore
                    }
                    case 'chatHistory': {
                        pr.promptTemplate.push({
                            type: 'chat',
                            rangeEnd: 'end',
                            rangeStart: 0
                        })
                        break
                    }
                    case 'worldInfoBefore': {
                        pr.promptTemplate.push({
                            type: 'lorebook'
                        })
                        break
                    }
                    case 'worldInfoAfter': {
                        break
                    }
                    case 'charDescription': {
                        pr.promptTemplate.push({
                            type: 'description'
                        })
                        break
                    }
                    case 'personaDescription': {
                        pr.promptTemplate.push({
                            type: 'persona'
                        })
                        break
                    }
                    default: {
                        pr.promptTemplate.push({
                            type: 'plain',
                            type2: 'normal',
                            text: p.content ?? "",
                            role: p.role ?? "system"
                        })
                    }
                }
            }
        }
        if (pre?.assistant_prefill) {
            pr.promptTemplate.push({
                type: 'postEverything'
            })
            pr.promptTemplate.push({
                type: 'plain',
                type2: 'main',
                text: `{{#if {{prefill_supported}}}}${pre?.assistant_prefill}{{/if}}`,
                role: 'bot'
            })
        }
        pr.promptTemplate = normalizePromptTemplate(pr.promptTemplate)
        pr.name = "Imported ST Preset"
        return pr
    }
    pre.name ??= "Imported"
    return pre
}

// 원본: reference/src/ts/storage/database.svelte.ts:2385-2549 (importPreset 전체. parsePresetFile -> convertImportedPreset)
export async function importPresetFile(f: PresetFileInput, presetTemplate: botPreset): Promise<botPreset> {
    const pre = await parsePresetFile(f, presetTemplate)
    return convertImportedPreset(pre, presetTemplate)
}
