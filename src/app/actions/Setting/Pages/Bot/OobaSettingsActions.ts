// Ooba 설정 칸(원본 reference/src/lib/Setting/Pages/OobaSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Ooba Mode select 의 bind:value (23행)                                                  → setField
//   OptionalInput 의 bind:value (reverseProxyOobaArgs 의 칸. 31-125행)                      → setField
//   '사용자 지정 중단 글' 체크 칸의 onChange (129-136행)                                      → toggleStopStrings
//   중단 글 더하기·지우기 단추 (141-145, 154-158행)와 글 칸의 bind:value (152행)               → addStopString, removeStopString, setField
// 원본 BotSettings.svelte 의 같은 모양 핸들러와 다른 컴포넌트의 것이라 동작을 따로 둔다.
import type { Database } from '../../../../../domain/database'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseNone } from '../../../core/args'
import { registerFieldAction } from './fieldAction'
import type { FieldRule } from './fieldAction'

// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte
export const OOBA_SETTINGS = 'lib/Setting/Pages/OobaSettings.svelte'

// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte
export const OOBA_SETTINGS_ACTION = {
    setField: `${OOBA_SETTINGS}#setField`,
    toggleStopStrings: `${OOBA_SETTINGS}#toggleStopStrings`,
    addStopString: `${OOBA_SETTINGS}#addStopString`,
    removeStopString: `${OOBA_SETTINGS}#removeStopString`,
} as const

// 원본 OptionalInput 의 종류별 칸(원본 31-125행의 순서)
export const OOBA_INSTRUCT_TEXT_FIELDS = ['name1_instruct', 'name2_instruct', 'context_instruct', 'system_message'] as const
// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte:42-47 (chat 모드의 OptionalInput)
export const OOBA_CHAT_TEXT_FIELDS = ['name1', 'name2', 'context', 'greeting'] as const
// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte:63-111 (numberMode OptionalInput)
export const OOBA_NUMBER_FIELDS = [
    'min_p', 'top_k', 'repetition_penalty', 'repetition_penalty_range', 'typical_p', 'tfs', 'top_a', 'epsilon_cutoff', 'eta_cutoff', 'guidance_scale', 'penalty_alpha',
    'mirostat_mode', 'mirostat_tau', 'mirostat_eta', 'encoder_repetition_penalty', 'no_repeat_ngram_size', 'min_length', 'num_beams', 'length_penalty', 'truncation_length', 'max_tokens_second',
] as const
// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte:61-62, 113-120 (글 OptionalInput)
export const OOBA_PLAIN_TEXT_FIELDS = ['tokenizer', 'negative_prompt', 'custom_token_bans', 'grammar_string'] as const
// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte:122-135 (boolMode OptionalInput)
export const OOBA_BOOL_FIELDS = [
    'temperature_last', 'do_sample', 'early_stopping', 'auto_max_new_tokens', 'ban_eos_token', 'add_bos_token', 'skip_special_tokens',
] as const

const P = 'reverseProxyOobaArgs.'
const oobaRules: FieldRule[] = [
    { path: P + 'mode', kind: 'enum', options: ['instruct', 'chat', 'chat-instruct'] },
    ...OOBA_INSTRUCT_TEXT_FIELDS.map((f): FieldRule => ({ path: P + f, kind: 'optText' })),
    ...OOBA_CHAT_TEXT_FIELDS.map((f): FieldRule => ({ path: P + f, kind: 'optText' })),
    { path: P + 'chat_instruct_command', kind: 'optText' },
    ...OOBA_PLAIN_TEXT_FIELDS.map((f): FieldRule => ({ path: P + f, kind: 'optText' })),
    ...OOBA_NUMBER_FIELDS.map((f): FieldRule => ({ path: P + f, kind: 'optNumber' })),
    ...OOBA_BOOL_FIELDS.map((f): FieldRule => ({ path: P + f, kind: 'optBool' })),
    { path: 'localStopStrings.#', kind: 'text' },
]

export interface OobaSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
}

// 원본: reference/src/lib/Setting/Pages/OobaSettings.svelte:22-160
export function registerOobaSettingsActions(registry: ActionRegistry, deps: OobaSettingsActionDeps): void {
    registerFieldAction(registry, { name: OOBA_SETTINGS_ACTION.setField, rules: oobaRules, getDatabase: deps.getDatabase, logger: deps.logger })

    registry.register<null, null>({
        name: OOBA_SETTINGS_ACTION.toggleStopStrings,
        parseArgs: parseNone,
        parseInput: () => null,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!db.localStopStrings) {
                db.localStopStrings = []
            } else {
                // 원본은 null 을 넣는다("쓰지 않음"). 데이터 모델의 타입이 null 을 담지 않아 넓혀 쓴다.
                ;(db as { localStopStrings: string[] | null }).localStopStrings = null
            }
            notifyDatabaseChanged('localStopStrings')
        },
    })

    registry.register<null, null>({
        name: OOBA_SETTINGS_ACTION.addStopString,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!db.localStopStrings) {
                return
            }
            db.localStopStrings.push('')
            notifyDatabaseChanged('localStopStrings')
        },
    })

    registry.register<{ index: number }, null>({
        name: OOBA_SETTINGS_ACTION.removeStopString,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
                throw new ActionInputError('번호가 틀렸다')
            }
            return { index: raw.index }
        },
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!db.localStopStrings || args.index >= db.localStopStrings.length) {
                return
            }
            db.localStopStrings.splice(args.index, 1)
            notifyDatabaseChanged('localStopStrings')
        },
    })
}
