import { describe, expect, it } from 'vitest'
import { ActionInputError, createActionRegistry, parseJsonValue, snapshotDatabase } from './actions'
import type { ActionRegistry } from './actions'
import { createCheckedActionRegistry, createLogger, createTestSession, yieldTurn } from './session.testkit'

function make() {
    const logger = createLogger()
    const registry = createActionRegistry({ logger })
    const { session } = createTestSession()
    return { registry, logger, session }
}

describe('ActionRegistry', () => {
    it('등록한 동작을 이름으로 실행하고 인자와 입력값을 받는다', async () => {
        const { registry, session } = make()
        const calls: unknown[] = []
        registry.register({
            name: 'lib/Others/AlertComp.svelte#confirmYes',
            run: (ctx) => { calls.push([ctx.session === session, ctx.args, ctx.input]) },
        })
        const r = registry.start(session, 'lib/Others/AlertComp.svelte#confirmYes', [1, 'a'], { v: 'x' })
        expect(r.status).toBe('started')
        if (r.status === 'started') {
            await r.done
        }
        expect(calls).toEqual([[true, [1, 'a'], { v: 'x' }]])
    })

    it('등록되지 않은 이름과 모양이 틀린 이름은 거절한다', () => {
        const { registry, session } = make()
        expect(registry.start(session, 'App.svelte#nothing', [], null)).toEqual({ status: 'rejected', reason: 'unknown_action' })
        expect(registry.start(session, 'no hash', [], null)).toEqual({ status: 'rejected', reason: 'unknown_action' })
        expect(registry.start(session, 42, [], null)).toEqual({ status: 'rejected', reason: 'unknown_action' })
        expect(registry.start(session, '__proto__', [], null)).toEqual({ status: 'rejected', reason: 'unknown_action' })
    })

    it('이름 규칙에 맞지 않는 등록과 중복 등록은 오류이다', () => {
        const { registry } = make()
        expect(() => registry.register({ name: 'bad name', run: () => {} })).toThrow()
        registry.register({ name: 'App.svelte#a', run: () => {} })
        expect(() => registry.register({ name: 'App.svelte#a', run: () => {} })).toThrow()
        expect(registry.has('App.svelte#a')).toBe(true)
        expect(registry.names()).toEqual(['App.svelte#a'])
    })

    it('모양이 틀린 인자와 입력값은 거절하고 동작을 시작하지 않는다', () => {
        const { registry, session } = make()
        let started = 0
        registry.register<number, string>({
            name: 'App.svelte#typed',
            parseArgs: (raw) => {
                if (typeof raw !== 'number') {
                    throw new ActionInputError('number')
                }
                return raw
            },
            parseInput: (raw) => {
                if (typeof raw !== 'string') {
                    throw new ActionInputError('string')
                }
                return raw
            },
            run: () => { started++ },
        })
        expect(registry.start(session, 'App.svelte#typed', 'x', 'y')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(session, 'App.svelte#typed', 1, 2)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(started).toBe(0)
        expect(registry.start(session, 'App.svelte#typed', 1, 'y').status).toBe('started')
        expect(started).toBe(1)
    })

    it('기본 검사는 JSON 값만 받는다', () => {
        const { registry, session } = make()
        registry.register({ name: 'App.svelte#plain', run: () => {} })
        expect(registry.start(session, 'App.svelte#plain', () => 1, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(session, 'App.svelte#plain', [], new Map())).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(registry.start(session, 'App.svelte#plain', [NaN], null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(session, 'App.svelte#plain', undefined, undefined).status).toBe('started')
    })

    it('오래 걸리는 동작이 도는 동안 같은 세션의 다른 동작이 들어온다', async () => {
        const { registry, session } = make()
        const log: string[] = []
        let release!: () => void
        const gate = new Promise<void>((resolve) => { release = resolve })
        registry.register({
            name: 'process/index.svelte.ts#sendChat',
            run: async () => {
                log.push('chat:start')
                await gate
                log.push('chat:end')
            },
        })
        registry.register({
            name: 'process/index.svelte.ts#abort',
            run: () => { log.push('abort') },
        })
        const chat = registry.start(session, 'process/index.svelte.ts#sendChat', [], null)
        expect(session.runningActions()).toBe(1)
        expect(session.isBusy()).toBe(true)
        const abort = registry.start(session, 'process/index.svelte.ts#abort', [], null)
        if (abort.status === 'started') {
            await abort.done
        }
        expect(log).toEqual(['chat:start', 'abort'])
        release()
        if (chat.status === 'started') {
            await chat.done
        }
        expect(log).toEqual(['chat:start', 'abort', 'chat:end'])
        expect(session.runningActions()).toBe(0)
        expect(session.isBusy()).toBe(false)
    })

    it('동작 안의 예외는 서버 기록에 남기고 done 은 이행한다', async () => {
        const { registry, session, logger } = make()
        registry.register({ name: 'App.svelte#boom', run: () => { throw new Error('x') } })
        registry.register({ name: 'App.svelte#boomAsync', run: async () => { await yieldTurn(); throw new Error('y') } })
        for (const name of ['App.svelte#boom', 'App.svelte#boomAsync']) {
            const r = registry.start(session, name, [], null)
            expect(r.status).toBe('started')
            if (r.status === 'started') {
                await expect(r.done).resolves.toBeUndefined()
            }
        }
        expect(logger.errors.length).toBe(2)
        expect(String(logger.errors[0][0])).toContain('App.svelte#boom')
        expect(session.runningActions()).toBe(0)
    })
})

describe('parseJsonValue', () => {
    it('깊이 8을 넘으면 거절한다', () => {
        let v: unknown = 1
        for (let i = 0; i < 9; i++) {
            v = [v]
        }
        expect(() => parseJsonValue(v)).toThrow(ActionInputError)
    })

    it('__proto__ 키를 거절한다', () => {
        expect(() => parseJsonValue(JSON.parse('{"__proto__": 1}'))).toThrow(ActionInputError)
    })
})

describe('ActionContext.notifyDatabaseChanged', () => {
    it('세션의 notifyDatabaseChanged 를 그대로 부른다(필드가 있으면 DBState.필드)', async () => {
        const { registry, session } = make()
        const seen: string[] = []
        session.subscribe((c) => seen.push(...c.names))
        registry.register({
            name: 'App.svelte#touchDb',
            run: ({ notifyDatabaseChanged }) => {
                notifyDatabaseChanged()
                notifyDatabaseChanged('characters')
            },
        })
        const r = registry.start(session, 'App.svelte#touchDb', null, null)
        if (r.status === 'started') {
            await r.done
        }
        await yieldTurn()
        expect(seen).toEqual(['DBState', 'DBState.characters'])
    })
})

describe('snapshotDatabase', () => {
    const differs = (a: unknown, b: unknown) => expect(snapshotDatabase(a)).not.toBe(snapshotDatabase(b))

    it('같은 값은 같은 글이다', () => {
        const make = () => ({ a: [1, 'x', null, undefined, true], m: new Map([[1, { z: 1 }]]), s: new Set(['q']), d: new Date(5), b: new Uint8Array([1, 2]), n: 10n })
        expect(snapshotDatabase(make())).toBe(snapshotDatabase(make()))
    })

    it('바이트 배열 한 바이트가 달라지면 다른 글이다', () => {
        differs({ b: new Uint8Array([1, 2, 3]) }, { b: new Uint8Array([1, 2, 4]) })
    })

    it('바이트 배열은 종류와 byteOffset 도 지킨다', () => {
        const buf = new Uint8Array([1, 2, 3, 4]).buffer
        differs(new Uint8Array(buf, 0, 2), new Uint8Array(buf, 1, 2))
        differs(new Uint8Array([1, 2]), new Int8Array([1, 2]))
        differs(new Uint8Array([1, 2]).buffer, new Uint8Array([1, 3]).buffer)
    })

    it('키에 undefined 를 넣어 없던 키를 만들면 다른 글이다', () => {
        const a: Record<string, unknown> = { x: 1 }
        const b: Record<string, unknown> = { x: 1 }
        b.y = undefined
        differs(a, b)
    })

    it('같은 키들의 순서가 바뀌면(지우고 다시 넣기) 다른 글이다', () => {
        const a: Record<string, number> = { x: 1, y: 2 }
        const b: Record<string, number> = { x: 1, y: 2 }
        delete b.x
        b.x = 1
        expect(Object.keys(b)).toEqual(['y', 'x'])
        differs(a, b)
    })

    it('배열의 빈 칸과 undefined 는 다르다', () => {
        // eslint-disable-next-line no-sparse-arrays
        differs([1, , 3], [1, undefined, 3])
        differs([1], [1, undefined])
    })

    it('-0 과 0, NaN 과 null 을 구별한다', () => {
        differs({ v: -0 }, { v: 0 })
        differs({ v: NaN }, { v: null })
        differs({ v: 1 }, { v: '1' })
        differs({ v: 1n }, { v: 1 })
    })

    it('Map·Set 은 넣은 순서대로, Date 는 시각으로 견준다', () => {
        differs(new Map([[1, 'a'], [2, 'b']]), new Map([[2, 'b'], [1, 'a']]))
        differs(new Set([1, 2]), new Set([2, 1]))
        differs(new Date(1), new Date(2))
        differs(new Set([1]), [1])
    })

    it('같은 객체가 두 자리에 있는 것은 순환이 아니다', () => {
        const shared = { k: 1 }
        expect(() => snapshotDatabase({ a: shared, b: [shared, shared] })).not.toThrow()
    })

    it('순환을 만나면 경로를 적은 오류를 던진다', () => {
        const loop: Record<string, unknown> = { child: {} }
        ;(loop.child as Record<string, unknown>).back = loop
        expect(() => snapshotDatabase({ root: loop })).toThrow('$.root.child.back')
    })
})

describe('withActionDatabaseCheck(createActionRegistry 의 databaseCheck)', () => {
    // 던지지 않고 기록만 하는 가짜 check
    function makeChecked(db: Record<string, unknown> = {}) {
        const t = createTestSession()
        const violations: string[] = []
        const registry = createActionRegistry({
            logger: t.logger,
            databaseCheck: { snapshot: () => snapshotDatabase(db), onViolation: (name) => { violations.push(name) } },
        })
        return { ...t, db, registry, violations }
    }
    async function run(registry: ActionRegistry, session: Parameters<ActionRegistry['start']>[0], name: string) {
        const r = registry.start(session, name, null, null)
        expect(r.status).toBe('started')
        if (r.status === 'started') {
            await expect(r.done).resolves.toBeUndefined()
        }
    }

    it('false 인 동작이 DB 를 고치면 서버 기록에 동작 이름이 든 글이 하나 남고 onViolation 이 한 번 불린다', async () => {
        const { registry, session, logger, db, violations } = makeChecked()
        registry.register({ name: 'actions.test.ts#liar', touchesDatabase: false, run() { db.x = 1 } })
        await run(registry, session, 'actions.test.ts#liar')
        expect(logger.errors).toHaveLength(1)
        expect(String(logger.errors[0][0])).toContain('actions.test.ts#liar')
        expect(violations).toEqual(['actions.test.ts#liar'])
    })

    it('깃발이 없거나 true 인 동작은 DB 를 고쳐도 기록이 없다', async () => {
        const { registry, session, logger, db, violations } = makeChecked()
        registry.register({ name: 'actions.test.ts#plain', run() { db.x = 1 } })
        registry.register({ name: 'actions.test.ts#yes', touchesDatabase: true, run() { db.y = 1 } })
        await run(registry, session, 'actions.test.ts#plain')
        await run(registry, session, 'actions.test.ts#yes')
        expect(logger.errors).toHaveLength(0)
        expect(violations).toEqual([])
    })

    it('false 이고 고치지 않으면 기록이 없다', async () => {
        const { registry, session, logger, violations } = makeChecked({ a: [1] })
        registry.register({ name: 'actions.test.ts#screen', touchesDatabase: false, run() {} })
        registry.register({ name: 'actions.test.ts#screenAsync', touchesDatabase: false, async run() { await yieldTurn() } })
        await run(registry, session, 'actions.test.ts#screen')
        await run(registry, session, 'actions.test.ts#screenAsync')
        expect(logger.errors).toHaveLength(0)
        expect(violations).toEqual([])
    })

    it('async run 이 await 뒤에 고쳐도 잡힌다', async () => {
        const { registry, session, db, violations } = makeChecked()
        registry.register({ name: 'actions.test.ts#late', touchesDatabase: false, async run() { await yieldTurn(); db.late = true } })
        await run(registry, session, 'actions.test.ts#late')
        expect(violations).toEqual(['actions.test.ts#late'])
    })

    it('한 동작에서 한 번만 알린다', async () => {
        const { registry, session, logger, db, violations } = makeChecked()
        registry.register({ name: 'actions.test.ts#twice', touchesDatabase: false, async run() { db.a = 1; await yieldTurn(); db.b = 2 } })
        await run(registry, session, 'actions.test.ts#twice')
        expect(violations).toEqual(['actions.test.ts#twice'])
        expect(logger.errors).toHaveLength(1)
    })

    it('다른 동작이 도는 동안 끝난 false 동작은 두 번째 견주기를 하지 않는다', async () => {
        const { registry, session, logger, db, violations } = makeChecked()
        let release!: () => void
        const gate = new Promise<void>((resolve) => { release = resolve })
        registry.register({ name: 'actions.test.ts#long', async run() { await gate } })
        registry.register({ name: 'actions.test.ts#other', async run() { await yieldTurn(); db.byOther = 1 } })
        registry.register({ name: 'actions.test.ts#screen', touchesDatabase: false, async run() { await yieldTurn(); await yieldTurn() } })
        const long = registry.start(session, 'actions.test.ts#long', null, null)
        // 오래 걸리는 동작이 도는 사이에 화면 동작이 돌고, 그 사이 다른 동작이 DB 를 고친다
        const screen = registry.start(session, 'actions.test.ts#screen', null, null)
        const other = registry.start(session, 'actions.test.ts#other', null, null)
        for (const r of [screen, other]) {
            if (r.status === 'started') {
                await r.done
            }
        }
        expect(db.byOther).toBe(1)
        expect(logger.errors).toHaveLength(0)
        expect(violations).toEqual([])
        release()
        if (long.status === 'started') {
            await long.done
        }
    })

    it('화면 동작이 도는 동안 새로 시작된 다른 동작이 고친 DB 도 이 동작 탓으로 보지 않는다', async () => {
        const { registry, session, db, violations } = makeChecked()
        registry.register({ name: 'actions.test.ts#screen', touchesDatabase: false, async run() { await yieldTurn(); await yieldTurn() } })
        registry.register({ name: 'actions.test.ts#other', async run() { db.byOther = 1 } })
        const screen = registry.start(session, 'actions.test.ts#screen', null, null)
        await run(registry, session, 'actions.test.ts#other')
        if (screen.status === 'started') {
            await screen.done
        }
        expect(violations).toEqual([])
    })

    it('databaseCheck 를 주지 않으면 고쳐도 기록이 없다', async () => {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        const db: Record<string, unknown> = {}
        registry.register({ name: 'actions.test.ts#liar', touchesDatabase: false, run() { db.x = 1 } })
        await run(registry, t.session, 'actions.test.ts#liar')
        expect(t.logger.errors).toHaveLength(0)
    })

    it('거절된 동작은 그대로 거절이고, done 은 동작 안 예외에도 거절하지 않는다', async () => {
        const { registry, session, logger, violations } = makeChecked()
        registry.register({ name: 'actions.test.ts#boom', touchesDatabase: false, run() { throw new Error('x') } })
        expect(registry.start(session, 'actions.test.ts#nothing', null, null)).toEqual({ status: 'rejected', reason: 'unknown_action' })
        await run(registry, session, 'actions.test.ts#boom')
        expect(logger.errors).toHaveLength(1)
        expect(violations).toEqual([])
    })

    it('DB 를 뜨다 오류가 나도 done 은 거절하지 않고 서버 기록에 남긴다(순환)', async () => {
        const db: Record<string, unknown> = {}
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger, databaseCheck: { snapshot: () => snapshotDatabase(db) } })
        registry.register({ name: 'actions.test.ts#cycle', touchesDatabase: false, run() { db.self = db } })
        await run(registry, t.session, 'actions.test.ts#cycle')
        expect(t.logger.errors).toHaveLength(1)
        expect(String(t.logger.errors[0][0])).toContain('actions.test.ts#cycle')
    })

    it('시험 도우미 createCheckedActionRegistry 는 잘못된 깃발을 잡히지 않는 오류로 낸다', async () => {
        const t = createTestSession()
        const registry = createCheckedActionRegistry(t)
        const db = t.db as unknown as Record<string, unknown>
        registry.register({ name: 'actions.test.ts#screen', touchesDatabase: false, run() {} })
        await run(registry, t.session, 'actions.test.ts#screen')
        registry.register({ name: 'actions.test.ts#liar', touchesDatabase: false, run() { db.x = 1 } })
        const uncaught: Error[] = []
        const listener = (error: Error) => { uncaught.push(error) }
        const previous = process.listeners('uncaughtException')
        process.removeAllListeners('uncaughtException')
        process.on('uncaughtException', listener)
        try {
            await run(registry, t.session, 'actions.test.ts#liar')
            await yieldTurn()
        } finally {
            process.removeListener('uncaughtException', listener)
            for (const l of previous) {
                process.on('uncaughtException', l)
            }
        }
        expect(uncaught.map((e) => e.message)).toEqual(['touchesDatabase: false 인 동작 actions.test.ts#liar 이 DB 를 고쳤다'])
    })
})

describe('touchesDatabase', () => {
    it('적지 않으면 true, false 로 등록하면 false 가 started 결과에 실린다', async () => {
        const { registry, session } = make()
        registry.register({ name: 'actions.test.ts#plain', run() {} })
        registry.register({ name: 'actions.test.ts#explicitTrue', touchesDatabase: true, run() {} })
        registry.register({ name: 'actions.test.ts#screenOnly', touchesDatabase: false, run() {} })
        const results = ['plain', 'explicitTrue', 'screenOnly'].map((n) => registry.start(session, `actions.test.ts#${n}`, null, null))
        expect(results.map((r) => (r.status === 'started' ? r.touchesDatabase : null))).toEqual([true, true, false])
        for (const r of results) {
            if (r.status === 'started') {
                await r.done
            }
        }
    })
})
