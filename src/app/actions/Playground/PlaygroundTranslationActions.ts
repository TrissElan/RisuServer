// 원본: reference/src/lib/Playground/PlaygroundTranslation.svelte
//
// 원본 핸들러 → 동작: 입력·언어·Bulk·Keep Context 의 bind → setInput, setSourceLang, setOutputLang, setBulk, setKeepContext.
// Translate 단추 → translate, Clear Cache 단추 → clearCache. 번역 요청은 translate 를 눌렀을 때만 나간다.
import type { RunTranslator } from '../../../engine/contracts/translate'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { parseBoolean, parseNone, parseText } from '../core/args'

export const PLAYGROUND_TRANSLATION = 'lib/Playground/PlaygroundTranslation.svelte'
export const PLAYGROUND_TRANSLATION_ACTION = {
    setInput: `${PLAYGROUND_TRANSLATION}#setInput`,
    setSourceLang: `${PLAYGROUND_TRANSLATION}#setSourceLang`,
    setOutputLang: `${PLAYGROUND_TRANSLATION}#setOutputLang`,
    setBulk: `${PLAYGROUND_TRANSLATION}#setBulk`,
    setKeepContext: `${PLAYGROUND_TRANSLATION}#setKeepContext`,
    translate: `${PLAYGROUND_TRANSLATION}#translate`,
    clearCache: `${PLAYGROUND_TRANSLATION}#clearCache`,
} as const

export function preferredTranslationLanguage(browserLanguage: string): string {
    return browserLanguage.split('-')[0]
}

export function playgroundTranslationLocalState(local: LocalStateAccess, browserLanguage = 'en') {
    return {
        r: local.store(PLAYGROUND_TRANSLATION, 'r', () => ''),
        sourceLang: local.store(PLAYGROUND_TRANSLATION, 'sourceLang', () => 'en'),
        output: local.store(PLAYGROUND_TRANSLATION, 'output', () => ''),
        outputLang: local.store(PLAYGROUND_TRANSLATION, 'outputLang', () => preferredTranslationLanguage(browserLanguage)),
        loading: local.store(PLAYGROUND_TRANSLATION, 'loading', () => false),
        bulk: local.store(PLAYGROUND_TRANSLATION, 'bulk', () => false),
        keepContext: local.store(PLAYGROUND_TRANSLATION, 'keepContext', () => false),
        bulkProgressText: local.store(PLAYGROUND_TRANSLATION, 'bulkProgressText', () => ''),
    }
}

export interface PlaygroundTranslationActionDeps {
    runTranslator: RunTranslator
    clearLLMCache(): Promise<void>
    tokenize(data: string): Promise<number>
}

export function registerPlaygroundTranslationActions(registry: ActionRegistry, deps: PlaygroundTranslationActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_TRANSLATION_ACTION.setInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundTranslationLocalState(session.local, session.clientInfo().language).r.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_TRANSLATION_ACTION.setSourceLang,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundTranslationLocalState(session.local, session.clientInfo().language).sourceLang.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_TRANSLATION_ACTION.setOutputLang,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundTranslationLocalState(session.local, session.clientInfo().language).outputLang.set(input)
        },
    })

    registry.register<null, boolean>({
        name: PLAYGROUND_TRANSLATION_ACTION.setBulk,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input }) {
            playgroundTranslationLocalState(session.local, session.clientInfo().language).bulk.set(input)
        },
    })

    registry.register<null, boolean>({
        name: PLAYGROUND_TRANSLATION_ACTION.setKeepContext,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input }) {
            playgroundTranslationLocalState(session.local, session.clientInfo().language).keepContext.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_TRANSLATION_ACTION.translate,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundTranslationLocalState(session.local, session.clientInfo().language)
            state.bulkProgressText.set('')
            if (state.bulk.get()) {
                if (state.loading.get()) {
                    return
                }
                state.loading.set(true)
                const preContexts: string[] = []
                const translatedChunks: string[] = []
                let preChunks: string[] = []
                let jsonMode = false
                const format = () => {
                    if (jsonMode) {
                        const d = JSON.parse(state.r.get())
                        for (let i = 0; i < d.length; i++) {
                            if (translatedChunks[i]) {
                                d[i].text = translatedChunks[i]
                            }
                        }
                        state.output.set(JSON.stringify(d, null, 2))
                        return
                    }
                    state.output.set(translatedChunks.join('\n\n'))
                }
                try {
                    const d = JSON.parse(state.r.get().trim())
                    if (Array.isArray(d)) {
                        preChunks = d.map((x: { text: string }) => x?.text ?? '')
                    }
                    jsonMode = true
                } catch {
                    preChunks = state.r.get().split('\n\n')
                    jsonMode = false
                }
                const previousNote = 'Previous Content is the content that was translated before the current content. This is used to keep the context of the translation. do not retranslate or return it.'
                for (let i = 0; i < preChunks.length; i++) {
                    try {
                        if (preChunks[i].trim().length === 0) {
                            translatedChunks.push(preChunks[i])
                            continue
                        }
                        state.bulkProgressText.set(`(${i + 1} of ${preChunks.length})`)
                        if (preContexts.length > 10) {
                            preContexts.shift()
                        }
                        const previous = preContexts.length > 0 ? preContexts.join('\n\n') : ''
                        if (previous) {
                            state.bulkProgressText.set(`${state.bulkProgressText.get()} (previous ${await deps.tokenize(previous)} tokens)`)
                        }
                        const translated = await deps.runTranslator(preChunks[i], false, state.sourceLang.get(), state.outputLang.get(), {
                            translatorNote: previous ? `<Previous Content>${previous.trim()}</Previous Content>\n${previousNote}` : '',
                        })
                        if (state.keepContext.get()) {
                            preContexts.push(`<Original>${preChunks[i]}</Original><Translated>${translated}</Translated>`)
                        }
                        translatedChunks.push(translated)
                    } catch {
                        translatedChunks.push(preChunks[i])
                    }
                    try {
                        format()
                    } catch {
                        // 원본도 중간 JSON 출력이 맞지 않으면 무시하고 다음 chunk 로 간다.
                    }
                }
                format()
                state.loading.set(false)
                return
            }

            try {
                if (state.loading.get()) {
                    return
                }
                state.loading.set(true)
                state.output.set(await deps.runTranslator(state.r.get(), false, state.sourceLang.get(), state.outputLang.get()))
                state.loading.set(false)
            } catch {
                state.loading.set(false)
            }
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_TRANSLATION_ACTION.clearCache,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run() {
            await deps.clearLLMCache()
        },
    })
}
