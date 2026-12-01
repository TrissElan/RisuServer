// 사용자 지정 모델 목록(원본 reference/src/lib/Setting/Pages/Advanced/CustomModelsSettings.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   플래그 Button 의 onclick (customModels[index].flags 에 있으면 빼고 없으면 더한다. 15-26행)   → toggleFlag (인자 index, id, flag)
//   모델 머리 button 의 onclick (openedModels 에 넣고 뺀다. 32-40행)                            → toggleOpen (인자 id)
//   위로 Button 의 onclick (앞 모델과 자리를 바꾼다. 43-51행)                                    → moveUp (인자 index, id)
//   아래로 Button 의 onclick (뒤 모델과 자리를 바꾼다. 54-62행)                                  → moveDown (인자 index, id)
//   휴지통 Button 의 onclick (모델을 지우고 열린 목록에서도 뺀다. 65-72행)                        → remove (인자 index, id)
//   이름·요청 모델 이름·URL·키 TextInput 의 bind:value (80, 82, 84, 127행)                       → setText (인자 index, id, field)
//   추가 매개변수 TextAreaInput 의 bind:value (129행)                                            → setText (field params)
//   토크나이저 SelectInput 의 onchange (86-88행)                                                 → setTokenizer (인자 index, id. 입력 글)
//   형식 SelectInput 의 onchange (107-109행)                                                     → setFormat (인자 index, id. 입력 글)
//   '+' button 의 onclick (빈 모델을 더한다. 166-178행)                                          → add
// 원본의 handlers 는 목록 번호(index)로 모델을 찾는다. 서버판은 화면과 서버가 어긋난 채 눌린 단추를 가리려고 모델의 id 도 함께 받아, 그 번호의 모델 id 가 다르면 무시한다.
// openedModels($state)는 이 컴포넌트의 지역 상태이다(DB 를 고치지 않는다).
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../../../domain/llm'
import type { Database } from '../../../../../domain/database'
import type { IdGenerator } from '../../../../../ports/id'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import { isRecord, parseNone, parseText } from '../../../core/args'

export const CUSTOM_MODELS_SETTINGS = 'lib/Setting/Pages/Advanced/CustomModelsSettings.svelte'

export const CUSTOM_MODELS_SETTINGS_ACTION = {
    toggleFlag: `${CUSTOM_MODELS_SETTINGS}#toggleFlag`,
    toggleOpen: `${CUSTOM_MODELS_SETTINGS}#toggleOpen`,
    moveUp: `${CUSTOM_MODELS_SETTINGS}#moveUp`,
    moveDown: `${CUSTOM_MODELS_SETTINGS}#moveDown`,
    remove: `${CUSTOM_MODELS_SETTINGS}#remove`,
    setText: `${CUSTOM_MODELS_SETTINGS}#setText`,
    setTokenizer: `${CUSTOM_MODELS_SETTINGS}#setTokenizer`,
    setFormat: `${CUSTOM_MODELS_SETTINGS}#setFormat`,
    add: `${CUSTOM_MODELS_SETTINGS}#add`,
} as const

// 원본 CustomModelsSettings.svelte:86-105 의 토크나이저 선택지 [값, 글]
export const CUSTOM_MODEL_TOKENIZER_OPTIONS: readonly (readonly [number, string])[] = [
    [0, 'Unknown'], [1, 'tiktokenCl100kBase'], [2, 'tiktokenO200Base'], [3, 'Mistral'], [4, 'Llama'], [5, 'NovelAI'], [6, 'Claude'],
    [7, 'NovelList'], [8, 'Llama3'], [9, 'Gemma'], [10, 'GoogleCloud'], [11, 'Cohere'], [13, 'DeepSeek'], [14, 'DeepSeek V4'], [15, 'GLM4'], [16, 'GLM5'],
]

// 원본 CustomModelsSettings.svelte:107-125 의 형식 선택지 [값, 글]
export const CUSTOM_MODEL_FORMAT_OPTIONS: readonly (readonly [number, string])[] = [
    [0, 'OpenAICompatible'], [1, 'OpenAILegacyInstruct'], [2, 'Anthropic'], [3, 'AnthropicLegacy'], [4, 'Mistral'], [5, 'GoogleCloud'], [6, 'VertexAIGemini'],
    [7, 'NovelList'], [8, 'Cohere'], [9, 'NovelAI'], [11, 'OobaLegacy'], [13, 'Ooba'], [14, 'Kobold'], [17, 'AWSBedrockClaude'], [18, 'OpenAIResponseAPI'],
]

// 원본 CustomModelsSettings.svelte:136-159 의 플래그 단추 [글, 값]
export const CUSTOM_MODEL_FLAG_BUTTONS: readonly (readonly [string, number])[] = [
    ['hasImageInput', 0], ['hasImageOutput', 1], ['hasAudioInput', 2], ['hasAudioOutput', 3], ['hasPrefill', 4], ['hasCache', 5],
    ['hasFullSystemPrompt', 6], ['hasFirstSystemPrompt', 7], ['hasStreaming', 8], ['requiresAlternateRole', 9], ['mustStartWithUserInput', 10],
    ['hasVideoInput', 12], ['OAICompletionTokens', 13], ['DeveloperRole', 14], ['geminiThinking', 15], ['geminiBlockOff', 16],
    ['deepSeekPrefix', 17], ['deepSeekThinkingInput', 18], ['deepSeekThinkingOutput', 19], ['noCivilIntegrity', 20],
    ['claudeThinking', 21], ['claudeAdaptiveThinking', 22], ['claudeXHighEffort', 23], ['deepSeekThinkingToggle', 24],
]

// 값이 이 프로젝트의 열거형(LLMFlags 등)과 같은 번호인지 시험이 대조한다.
export const CUSTOM_MODEL_TEXT_FIELDS = ['name', 'internalId', 'url', 'key', 'params'] as const
export type CustomModelTextField = (typeof CUSTOM_MODEL_TEXT_FIELDS)[number]

// 원본 CustomModelsSettings.svelte:6 의 $state openedModels
export function customModelsLocalState(local: LocalStateAccess) {
    return {
        openedModels: local.store(CUSTOM_MODELS_SETTINGS, 'openedModels', () => new Set<string>()),
    }
}

export interface CustomModelsActionDeps {
    getDatabase: () => Database
    ids: IdGenerator
}

interface ModelArgs {
    index: number
    id: string
}

function parseModelArgs(raw: unknown): ModelArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0 || typeof raw.id !== 'string') {
        throw new ActionInputError('index 와 id 가 틀렸다')
    }
    return { index: raw.index, id: raw.id }
}

export function registerCustomModelsSettingsActions(registry: ActionRegistry, deps: CustomModelsActionDeps): void {
    const A = CUSTOM_MODELS_SETTINGS_ACTION

    // 그 번호의 모델이 화면이 가리킨 모델일 때만 돌려준다
    const modelAt = (args: ModelArgs) => {
        const model = deps.getDatabase().customModels[args.index]
        return model && model.id === args.id ? model : null
    }

    registry.register<ModelArgs & { flag: number }, null>({
        name: A.toggleFlag,
        parseArgs(raw) {
            const base = parseModelArgs(raw)
            const flag = (raw as Record<string, unknown>).flag
            if (!CUSTOM_MODEL_FLAG_BUTTONS.some((f) => f[1] === flag)) {
                throw new ActionInputError('플래그가 목록에 없다')
            }
            return { ...base, flag: flag as number }
        },
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const model = modelAt(args)
            if (!model) {
                return
            }
            const flag = args.flag as LLMFlags
            if (model.flags.includes(flag)) {
                model.flags = model.flags.filter((f) => f !== flag)
            } else {
                model.flags.push(flag)
            }
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<{ id: string }, null>({
        name: A.toggleOpen,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.id !== 'string') {
                throw new ActionInputError('id 가 틀렸다')
            }
            return { id: raw.id }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const { openedModels } = customModelsLocalState(session.local)
            const next = new Set(openedModels.get())
            if (next.has(args.id)) {
                next.delete(args.id)
            } else {
                next.add(args.id)
            }
            openedModels.set(next)
        },
    })

    registry.register<ModelArgs, null>({
        name: A.moveUp,
        parseArgs: parseModelArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            if (!modelAt(args) || args.index === 0) {
                return
            }
            const db = deps.getDatabase()
            const models = db.customModels
            const temp = models[args.index]
            models[args.index] = models[args.index - 1]
            models[args.index - 1] = temp
            db.customModels = models
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<ModelArgs, null>({
        name: A.moveDown,
        parseArgs: parseModelArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!modelAt(args) || args.index === db.customModels.length - 1) {
                return
            }
            const models = db.customModels
            const temp = models[args.index]
            models[args.index] = models[args.index + 1]
            models[args.index + 1] = temp
            db.customModels = models
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<ModelArgs, null>({
        name: A.remove,
        parseArgs: parseModelArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const model = modelAt(args)
            if (!model) {
                return
            }
            const db = deps.getDatabase()
            const models = db.customModels
            models.splice(args.index, 1)
            db.customModels = models
            const { openedModels } = customModelsLocalState(session.local)
            const next = new Set(openedModels.get())
            next.delete(model.id)
            openedModels.set(next)
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<ModelArgs & { field: CustomModelTextField }, string>({
        name: A.setText,
        parseArgs(raw) {
            const base = parseModelArgs(raw)
            const field = (raw as Record<string, unknown>).field
            if (!(CUSTOM_MODEL_TEXT_FIELDS as readonly unknown[]).includes(field)) {
                throw new ActionInputError('고칠 수 없는 칸이다')
            }
            return { ...base, field: field as CustomModelTextField }
        },
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            const model = modelAt(args)
            if (!model) {
                return
            }
            model[args.field] = input
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<ModelArgs, string>({
        name: A.setTokenizer,
        parseArgs: parseModelArgs,
        parseInput(raw) {
            const text = parseText(raw)
            if (!/^\d+$/.test(text) || !CUSTOM_MODEL_TOKENIZER_OPTIONS.some((o) => o[0] === parseInt(text))) {
                throw new ActionInputError('토크나이저가 선택지에 없다')
            }
            return text
        },
        run({ args, input, notifyDatabaseChanged }) {
            const model = modelAt(args)
            if (!model) {
                return
            }
            model.tokenizer = parseInt(input) as LLMTokenizer
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<ModelArgs, string>({
        name: A.setFormat,
        parseArgs: parseModelArgs,
        parseInput(raw) {
            const text = parseText(raw)
            if (!/^\d+$/.test(text) || !CUSTOM_MODEL_FORMAT_OPTIONS.some((o) => o[0] === parseInt(text))) {
                throw new ActionInputError('형식이 선택지에 없다')
            }
            return text
        },
        run({ args, input, notifyDatabaseChanged }) {
            const model = modelAt(args)
            if (!model) {
                return
            }
            model.format = parseInt(input) as LLMFormat
            notifyDatabaseChanged('customModels')
        },
    })

    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            deps.getDatabase().customModels.push({
                internalId: '',
                url: '',
                tokenizer: 0,
                format: 0,
                id: 'xcustom:::' + deps.ids.uuid(),
                key: '',
                name: '',
                params: '',
                flags: [],
            })
            notifyDatabaseChanged('customModels')
        },
    })
}
