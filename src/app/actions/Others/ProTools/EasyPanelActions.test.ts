import { describe, expect, it } from 'vitest'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../../session/session.testkit'
import type { Database } from '../../../../domain/database'
import { EASY_PANEL_ACTION as A, easyPanelLocalState, registerEasyPanelActions } from './EasyPanelActions'

// 기대값은 원본 reference/src/lib/Others/ProTools/EasyPanel.svelte 의 핸들러를 읽어 구했다(동작 파일 머리 대응표).
// 원본과 같은 모양인지는 parity/viewOthersEasyPanel.test.ts 가 원본을 mount 해 견준다.

function makeDb(extra: Record<string, unknown> = {}): Database {
    return {
        ...createFakeDb(),
        aiModel: 'gpt4o',
        subModel: 'gpt4o_mini',
        seperateModels: { memory: 'm1', translate: 't1', emotion: 'e1', otherAx: 'o1' },
        seperateParametersEnabled: false,
        doNotChangeSeperateModels: false,
        epEnabled: false,
        disableSeperateParameterChangeOnPresetChange: false,
        seperateParametersByModel: false,
        seperateParameters: {
            memory: { temperature: 50 },
            emotion: {},
            translate: {},
            otherAx: {},
            overrides: { gpt4o: { top_k: 7 } },
        },
        ...extra,
    } as unknown as Database
}

function setup(db: Database = makeDb()) {
    const t = createTestSession({ db })
    const registry = createCheckedActionRegistry({ logger: t.logger, db })
    registerEasyPanelActions(registry, { logger: t.logger, getDatabase: () => t.db })
    const start = (name: string, args: unknown, input: unknown = null) => registry.start(t.session, name, args, input)
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = start(name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, start, run }
}

describe('EasyPanel 동작: 닫기와 갈래 고르기', () => {
    it('close: easyPanelStore.open 을 끈다. DB 를 고치지 않는다(원본 30행)', async () => {
        const t = setup()
        t.session.stores.easyPanelStore.open = true
        const result = await t.run(A.close, null, null)
        expect(result.status).toBe('started')
        expect(t.session.stores.easyPanelStore.open).toBe(false)
    })

    it('selectOption: 네 갈래 가운데 하나만 받는다(원본 46-55행)', async () => {
        const t = setup()
        expect((await t.run(A.selectOption, null, 'settings')).status).toBe('started')
        expect(easyPanelLocalState(t.session.local).selectedOption.get()).toBe('settings')
        expect((await t.run(A.selectOption, null, 'bogus')).status).toBe('rejected')
        expect((await t.run(A.selectOption, null, 3)).status).toBe('rejected')
        expect(easyPanelLocalState(t.session.local).selectedOption.get()).toBe('settings')
    })

    it('selectParameterOption: 네 칸 가운데 하나만 받는다(원본 121-130행)', async () => {
        const t = setup()
        expect((await t.run(A.selectParameterOption, null, 'emotion')).status).toBe('started')
        expect(easyPanelLocalState(t.session.local).selectedParameterOption.get()).toBe('emotion')
        expect((await t.run(A.selectParameterOption, null, 'models')).status).toBe('rejected')
    })
})

describe('EasyPanel 동작: 조건 맞추기(원본 62-73행)', () => {
    it('다섯 값을 원본대로 쓰고 모델 칸은 그대로 둔다', async () => {
        const db = makeDb()
        const t = setup(db)
        await t.run(A.runRequirements, null, null)
        expect(db.seperateParametersEnabled).toBe(true)
        expect(db.doNotChangeSeperateModels).toBe(true)
        expect(db.seperateModels).toEqual({ memory: '', translate: '', emotion: '', otherAx: '' })
        expect(db.epEnabled).toBe(true)
        expect(db.disableSeperateParameterChangeOnPresetChange).toBe(true)
        expect(db.aiModel).toBe('gpt4o')
        expect(db.subModel).toBe('gpt4o_mini')
    })
})

describe('EasyPanel 동작: 모델 여섯 칸 쓰기(원본 81-102행)', () => {
    it('여섯 경로 각각 글을 쓴다', async () => {
        const db = makeDb()
        const t = setup(db)
        await t.run(A.setModel, { path: ['aiModel'], hook: null }, 'claude-x')
        await t.run(A.setModel, { path: ['subModel'], hook: null }, 'sub-x')
        await t.run(A.setModel, { path: ['seperateModels', 'memory'], hook: null }, 'mem-x')
        await t.run(A.setModel, { path: ['seperateModels', 'translate'], hook: null }, 'tr-x')
        await t.run(A.setModel, { path: ['seperateModels', 'emotion'], hook: null }, 'em-x')
        await t.run(A.setModel, { path: ['seperateModels', 'otherAx'], hook: null }, '')
        expect(db.aiModel).toBe('claude-x')
        expect(db.subModel).toBe('sub-x')
        expect(db.seperateModels).toEqual({ memory: 'mem-x', translate: 'tr-x', emotion: 'em-x', otherAx: '' })
    })

    it('여섯 칸 밖의 경로와 글이 아닌 값은 거절한다', async () => {
        const db = makeDb()
        const t = setup(db)
        expect((await t.run(A.setModel, { path: ['seperateParameters', 'memory'], hook: null }, 'x')).status).toBe('rejected')
        expect((await t.run(A.setModel, { path: ['seperateModels', 'bogus'], hook: null }, 'x')).status).toBe('rejected')
        // 글이 아닌 값은 칸의 종류(text)에 맞지 않아 쓰지 않는다(동작은 시작되고, 쓰는 단계에서 거른다)
        await t.run(A.setModel, { path: ['aiModel'], hook: null }, 12)
        expect(db.aiModel).toBe('gpt4o')
    })
})

describe('EasyPanel 동작: 매개변수 모델 고르기와 overrides(원본 111-114행)', () => {
    it('setParameterModel 은 지역 상태만 쓴다', async () => {
        const db = makeDb()
        const t = setup(db)
        expect((await t.run(A.setParameterModel, null, 'gpt4o')).status).toBe('started')
        expect(easyPanelLocalState(t.session.local).parameterModelSelection.get()).toBe('gpt4o')
        expect(db.seperateParameters.overrides).toEqual({ gpt4o: { top_k: 7 } })
    })

    it('ensureOverride: overrides ??= {}, overrides[모델] ??= {}. 있던 값은 그대로 둔다', async () => {
        const db = makeDb()
        const t = setup(db)
        await t.run(A.ensureOverride, null, 'claude-y')
        expect(db.seperateParameters.overrides['claude-y']).toEqual({})
        expect(db.seperateParameters.overrides.gpt4o).toEqual({ top_k: 7 })
    })

    it('ensureOverride: 객체 원형 이름은 받지 않는다', async () => {
        for (const name of ['__proto__', 'constructor', 'prototype']) {
            const db = makeDb()
            const t = setup(db)
            expect((await t.run(A.ensureOverride, null, name)).status).toBe('rejected')
            expect((await t.run(A.setParameterModel, null, name)).status).toBe('rejected')
            expect(Object.keys(db.seperateParameters.overrides)).toEqual(['gpt4o'])
        }
    })

    it('ensureOverride: 빈 모델 이름은 원본처럼 빈 키로 받는다', async () => {
        const db = makeDb()
        const t = setup(db)
        await t.run(A.ensureOverride, null, '')
        expect(db.seperateParameters.overrides['']).toEqual({})
    })
})

describe('EasyPanel 동작: 묶음 체크(원본 147행)', () => {
    it('seperateParametersByModel 을 참/거짓으로 쓴다', async () => {
        const db = makeDb()
        const t = setup(db)
        await t.run(A.setParametersByModel, { path: ['seperateParametersByModel'], hook: null }, true)
        expect(db.seperateParametersByModel).toBe(true)
        await t.run(A.setParametersByModel, { path: ['seperateParametersByModel'], hook: null }, false)
        expect(db.seperateParametersByModel).toBe(false)
        // 참/거짓이 아닌 값은 쓰지 않는다
        await t.run(A.setParametersByModel, { path: ['seperateParametersByModel'], hook: null }, 'yes')
        expect(db.seperateParametersByModel).toBe(false)
    })
})
