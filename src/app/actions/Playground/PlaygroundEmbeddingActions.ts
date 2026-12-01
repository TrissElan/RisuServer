// 원본: reference/src/lib/Playground/PlaygroundEmbedding.svelte
//
// 원본 핸들러 → 동작
//   query, data[i], DBState.db.hypaCustomSettings 의 bind:value → setQuery, setData, setCustomSetting
//   데이터 추가 단추 → addData, 실행 단추의 run → run
// AGENTS.md 바꾸는 기능 > 임베딩 모델: 모델 선택은 없고 custom 만 남긴다. 다른 모델과 OpenAI 키 칸은 두지 않는다.
import type { Database } from '../../../domain/database'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord, parseNone, parseText } from '../core/args'

export const PLAYGROUND_EMBEDDING = 'lib/Playground/PlaygroundEmbedding.svelte'
export const PLAYGROUND_EMBEDDING_ACTION = {
    setQuery: `${PLAYGROUND_EMBEDDING}#setQuery`,
    setData: `${PLAYGROUND_EMBEDDING}#setData`,
    setCustomSetting: `${PLAYGROUND_EMBEDDING}#setCustomSetting`,
    addData: `${PLAYGROUND_EMBEDDING}#addData`,
    run: `${PLAYGROUND_EMBEDDING}#run`,
} as const

export function playgroundEmbeddingLocalState(local: LocalStateAccess) {
    return {
        query: local.store(PLAYGROUND_EMBEDDING, 'query', () => ''),
        model: local.store(PLAYGROUND_EMBEDDING, 'model', () => 'custom'),
        customEmbeddingUrl: local.store(PLAYGROUND_EMBEDDING, 'customEmbeddingUrl', () => ''),
        data: local.store<string[]>(PLAYGROUND_EMBEDDING, 'data', () => []),
        dataresult: local.store<[string, number][]>(PLAYGROUND_EMBEDDING, 'dataresult', () => []),
        running: local.store(PLAYGROUND_EMBEDDING, 'running', () => false),
    }
}

export interface PlaygroundEmbeddingProcessor {
    addText(texts: string[]): Promise<void>
    similaritySearchScored(query: string): Promise<[string, number][]>
}

export interface PlaygroundEmbeddingActionDeps {
    getDatabase: () => Database
    // 원본의 new HypaProcesser(model, customEmbeddingUrl).
    createProcessor(model: string, customEmbeddingUrl: string): PlaygroundEmbeddingProcessor
}

interface IndexArgs { index: number }
interface CustomSettingArgs { field: 'url' | 'key' | 'model' }

function parseIndex(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { index: raw.index }
}

function parseCustomSetting(raw: unknown): CustomSettingArgs {
    if (!isRecord(raw) || (raw.field !== 'url' && raw.field !== 'key' && raw.field !== 'model')) {
        throw new ActionInputError('설정 이름이 틀렸다')
    }
    return { field: raw.field }
}

export function registerPlaygroundEmbeddingActions(registry: ActionRegistry, deps: PlaygroundEmbeddingActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_EMBEDDING_ACTION.setQuery,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundEmbeddingLocalState(session.local).query.set(input)
        },
    })

    registry.register<IndexArgs, string>({
        name: PLAYGROUND_EMBEDDING_ACTION.setData,
        touchesDatabase: false,
        parseArgs: parseIndex,
        parseInput: parseText,
        run({ session, args, input }) {
            const state = playgroundEmbeddingLocalState(session.local)
            const data = state.data.get()
            if (args.index >= data.length) {
                return
            }
            const next = data.slice()
            next[args.index] = input
            state.data.set(next)
        },
    })

    registry.register<CustomSettingArgs, string>({
        name: PLAYGROUND_EMBEDDING_ACTION.setCustomSetting,
        parseArgs: parseCustomSetting,
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            deps.getDatabase().hypaCustomSettings[args.field] = input
            notifyDatabaseChanged('hypaCustomSettings')
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_EMBEDDING_ACTION.addData,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundEmbeddingLocalState(session.local)
            state.data.set([...state.data.get(), ''])
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_EMBEDDING_ACTION.run,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundEmbeddingLocalState(session.local)
            if (state.running.get()) {
                return
            }
            state.running.set(true)
            const processor = deps.createProcessor(state.model.get(), state.customEmbeddingUrl.get())
            await processor.addText(state.data.get())
            state.dataresult.set(await processor.similaritySearchScored(state.query.get()))
            state.running.set(false)
        },
    })
}
