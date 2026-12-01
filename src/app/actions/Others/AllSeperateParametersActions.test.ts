import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { createFakeDb, createTestSession } from '../../session/session.testkit'
import { CLAUDE_THINKING_ACTION, registerClaudeThinkingSeparateParamsActions } from '../Setting/Pages/Bot/ClaudeThinkingSeparateParamsActions'
import { ALL_SEPARATE_PARAMETERS_ACTION, registerAllSeparateParametersActions } from './AllSeperateParametersActions'

// 기대값은 원본 reference/src/lib/Others/AllSeperateParameters.svelte 의 핸들러와 $effect 를 읽어 구했다(동작 파일 머리 주석의 대응표).
// 모델 정보는 시험이 정한 값만 준다(parameters 와 flags).
const NOW = 1_700_000_000_000

function modelInfo(id?: string | null) {
    const parameters: string[] = ['temperature', 'reasoning_effort', 'verbosity']
    if (id === 'xhigh-model') parameters.push('reasoning_effort_xhigh')
    if (id === 'minmedium-model') parameters.push('reasoning_effort_min_medium')
    return { keyIdentifier: id ?? '', parameters, flags: [] } as never
}

function setup(seperateParameters: Record<string, unknown>, extra: Record<string, unknown> = {}) {
    const t = createTestSession({ db: createFakeDb({ seperateParametersEnabled: true, subModel: 'plain', seperateModelsForAxModels: false, seperateModels: {}, seperateParameters, ...extra } as never) })
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    const downloaded: { name: string, text: string }[] = []
    const picked: { name: string, data: Uint8Array }[] = []
    // 칸이 열릴 때의 mount 는 Claude 생각 칸의 mount 를 부르므로 함께 등록한다(registerBotPageActions 가 둘 다 등록한다)
    registerClaudeThinkingSeparateParamsActions(registry, { logger: t.logger, getDatabase: () => t.db, getModelInfo: modelInfo })
    registerAllSeparateParametersActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getModelInfo: modelInfo,
        getFiles: () => ({
            downloadFile: async (file) => { downloaded.push({ name: file.name, text: new TextDecoder().decode(file.data) }) },
            pickFiles: async () => picked,
        }),
        clock: { now: () => NOW },
    })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    const sp = () => (t.db as unknown as { seperateParameters: Record<string, Record<string, unknown>> }).seperateParameters
    return { t, run, sp, downloaded, picked }
}

describe('AllSeperateParameters setField', () => {
    it('세 마디 경로(seperateParameters.<키>.<칸>)의 숫자 칸을 쓴다', async () => {
        const s = setup({ memory: {}, overrides: {} })
        const result = await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'memory', 'temperature'] }, 42)
        expect(result.status).toBe('started')
        expect(s.sp().memory.temperature).toBe(42)
    })

    it('네 마디 경로(seperateParameters.overrides.<모델>.<칸>)는 그 모델의 값에 쓴다', async () => {
        const s = setup({ memory: {}, overrides: { plain: { top_k: 3 } } })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'overrides', 'plain', 'top_k'] }, 9)
        expect((s.sp().overrides as unknown as Record<string, Record<string, unknown>>).plain.top_k).toBe(9)
    })

    it('칸 목록에 없는 경로는 거절된다(다른 칸을 고칠 수 없다)', async () => {
        const s = setup({ memory: { temperature: 1 } })
        const result = await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'memory', 'thinking_type'] }, 'budget')
        expect(result.status).toBe('rejected')
        expect(s.sp().memory.thinking_type).toBeUndefined()
    })

    it('그 위치의 값 객체가 DB 에 없으면 아무것도 쓰지 않는다', async () => {
        const s = setup({ memory: {}, overrides: {} })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'overrides', 'nope', 'temperature'] }, 5)
        expect((s.sp().overrides as Record<string, unknown>).nope).toBeUndefined()
    })

    it('seperateParameters.overrides 자리는 한 칸 값 객체가 아니므로 세 마디 경로로 쓸 수 없다', async () => {
        const s = setup({ memory: {}, overrides: { plain: { top_k: 3 } } })
        const result = await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'overrides', 'temperature'] }, 42)
        expect(result.status).toBe('started')
        expect((s.sp().overrides as Record<string, unknown>).temperature).toBeUndefined()
        expect((s.sp().overrides as unknown as Record<string, Record<string, unknown>>).plain).toEqual({ top_k: 3 })
    })

    it('xhigh 를 못 받는 모델에서 reasoning_effort 3 은 2 로 되돌린다(원본 63-65행)', async () => {
        const s = setup({ memory: { reasoning_effort: 1 } }, { subModel: 'plain' })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'memory', 'reasoning_effort'] }, 3)
        expect(s.sp().memory.reasoning_effort).toBe(2)
    })

    it('min_medium 모델에서 reasoning_effort 0 은 1 로 올린다(원본 66-68행)', async () => {
        const s = setup({ overrides: { 'minmedium-model': { reasoning_effort: 2 } }, memory: {} })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'overrides', 'minmedium-model', 'reasoning_effort'] }, 0)
        expect((s.sp().overrides as unknown as Record<string, Record<string, unknown>>)['minmedium-model'].reasoning_effort).toBe(1)
    })

    it('xhigh 를 받는 모델에서는 3 을 그대로 둔다', async () => {
        const s = setup({ overrides: { 'xhigh-model': {} }, memory: {} })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.setField, { path: ['seperateParameters', 'overrides', 'xhigh-model', 'reasoning_effort'] }, 3)
        expect((s.sp().overrides as unknown as Record<string, Record<string, unknown>>)['xhigh-model'].reasoning_effort).toBe(3)
    })
})

describe('AllSeperateParameters mount', () => {
    it('칸이 열리면 Claude 생각 칸의 mount 를 먼저 부르고(select 기본값), 이 칸의 reasoning_effort 보정을 한다', async () => {
        const s = setup({ memory: { thinking_type: undefined, reasoning_effort: 3 } })
        const result = await s.run(ALL_SEPARATE_PARAMETERS_ACTION.mount, { key: 'memory' })
        expect(result.status).toBe('started')
        expect(s.sp().memory.thinking_type).toBe('off')
        // plain 모델은 xhigh 를 받지 않으므로 mount 에서 3 을 2 로 되돌린다(원본 63-65행의 첫 실행)
        expect(s.sp().memory.reasoning_effort).toBe(2)
    })

    it('Claude mount 의 이름은 원본 ClaudeThinkingSeparateParams 의 것을 그대로 쓴다', () => {
        expect(CLAUDE_THINKING_ACTION.mount).toBe('lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte#mount')
    })
})

describe('AllSeperateParameters 내보내기·가져오기', () => {
    it('내보내기는 값을 2칸 들여쓰기 JSON 으로 parameters-<시각>.json 에 내려준다(DB 를 고치지 않는다)', async () => {
        const s = setup({ memory: { temperature: 7 } })
        const started = await s.run(ALL_SEPARATE_PARAMETERS_ACTION.download, { key: 'memory', override: false })
        expect(started.status).toBe('started')
        expect(s.downloaded).toEqual([{ name: `parameters-${NOW}.json`, text: JSON.stringify({ temperature: 7 }, null, 2) }])
    })

    it('가져오기는 고른 JSON 을 그 자리에 그대로 넣는다', async () => {
        const s = setup({ memory: { temperature: 7 } })
        s.picked.push({ name: 'p.json', data: new TextEncoder().encode('{"temperature":12,"top_k":4}') })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.upload, { key: 'memory', override: false })
        // 가져온 뒤 Claude 생각 칸의 select 기본값(thinking_type 없음 -> 'off')이 원본처럼 되써 넣어진다
        expect(s.sp().memory).toEqual({ temperature: 12, top_k: 4, thinking_type: 'off' })
    })

    it('JSON 이 아니면 아무것도 쓰지 않는다', async () => {
        const s = setup({ memory: { temperature: 7 } })
        s.picked.push({ name: 'p.json', data: new TextEncoder().encode('not json') })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.upload, { key: 'memory', override: false })
        expect(s.sp().memory).toEqual({ temperature: 7 })
    })

    it('key 가 overrides 인 위치(모델별 상자 전체)로는 가져오지 못한다', async () => {
        const s = setup({ memory: {}, overrides: { plain: { top_k: 3 } } })
        s.picked.push({ name: 'p.json', data: new TextEncoder().encode('{"temperature":1}') })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.upload, { key: 'overrides', override: false })
        expect(s.sp().overrides).toEqual({ plain: { top_k: 3 } })
    })

    it('없는 위치로 가져오면 아무것도 쓰지 않는다', async () => {
        const s = setup({ memory: {} })
        s.picked.push({ name: 'p.json', data: new TextEncoder().encode('{"temperature":1}') })
        await s.run(ALL_SEPARATE_PARAMETERS_ACTION.upload, { key: 'missing', override: false })
        expect((s.t.db as unknown as { seperateParameters: Record<string, unknown> }).seperateParameters.missing).toBeUndefined()
    })

    it('내보내기 동작은 DB 를 고치지 않는다고 밝힌다', async () => {
        const s = setup({ memory: {} })
        const result = await s.run(ALL_SEPARATE_PARAMETERS_ACTION.download, { key: 'memory', override: false })
        expect(result.status === 'started' && result.touchesDatabase).toBe(false)
    })
})
