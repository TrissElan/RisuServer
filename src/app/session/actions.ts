// 동작 틀. 원본의 이벤트 핸들러 하나가 서버의 동작 하나이다.
//
// 규약
// - 이름: '<원본 파일 경로>#<핸들러 이름>' (경로는 reference/src 아래. 예: 'lib/Others/AlertComp.svelte#confirmYes', 'App.svelte#toggleGrid').
//   요소에 달리는 data-act 값이 이 이름이다. 이름은 /^[A-Za-z0-9_./$-]+#[A-Za-z0-9_$]+$/ 모양이어야 한다.
// - 등록: registry.register({ name, parseArgs?, parseInput?, run(ctx) }). 같은 이름을 두 번 등록하면 오류이다.
//   run 은 { session, args, input } 을 받는다. args 는 요소에 달린 인자(parseArgs 가 검사한 값), input 은 브라우저가 보낸 입력값(parseInput 이 검사한 값)이다.
//   parseArgs·parseInput 을 주지 않으면 JSON 으로 표현되는 값(깊이 8까지)만 받는다. 검사에서 던지면 거절이다.
// - 실행: registry.start(session, 이름, 인자, 입력값). 브라우저가 보낸 값은 믿지 않는다. 등록되지 않은 이름, 모양이 틀린 인자와 입력값은 거절하고 동작을 시작하지 않는다.
//   받아들이면 동작을 바로 시작하고(첫 await 까지 동기로 돈다) 끝났을 때 이행하는 done 을 돌려준다. done 은 거절로 끝나지 않는다.
// - 오래 걸리는 동작(채팅 보내기)이 도는 동안에도 같은 세션의 다른 동작이 들어올 수 있다. 세션마다 줄을 세우지 않는다.
//   동작이 도는 동안 세션은 '바쁨'이라 치워지지 않는다.
// - DB 를 고치는 동작은 ctx.notifyDatabaseChanged(필드) 를 부른다(필드를 모르면 필드 없이). 모든 세션의 화면이 바뀐 DB 를 다시 그린다.
// - DB 를 고치지 않는 동작(알림 답, 탭 바꾸기 등 세션의 화면 상태만 바꾸는 것)은 touchesDatabase: false 로 등록한다. 적지 않으면 고친다고 본다.
//   start 의 'started' 결과에 touchesDatabase 가 실려, 조립이 끝난 뒤의 저장 시점 올리기와 모든 세션 알림을 이 값이 참일 때만 한다.
//   깃발이 맞는지는 createActionRegistry 의 databaseCheck(withActionDatabaseCheck)가 실행 전후의 DB 를 견주어 확인한다(시험·조립 시험에서 켠다).
// - 동작 안에서 난 예외: 원본에서 이벤트 핸들러의 예외는 콘솔에만 남았다. 서버판은 서버 기록에 남기고 끝낸다(사용자에게 알리지 않는다).
import type { Logger } from '../../ports/logger'
import type { Session } from './session'

export type ActionValue = null | boolean | number | string | ActionValue[] | { [key: string]: ActionValue }

// parseArgs·parseInput 이 모양이 틀린 값을 만났을 때 던진다.
export class ActionInputError extends Error {}

export interface ActionContext<A, I> {
    session: Session
    args: A
    input: I
    // 세션의 notifyDatabaseChanged 그대로
    notifyDatabaseChanged(field?: string): void
}

export interface ActionDef<A = ActionValue, I = ActionValue> {
    name: string
    parseArgs?: (raw: unknown) => A
    parseInput?: (raw: unknown) => I
    // 이 동작이 DB 를 고치지 않으면 false. 적지 않으면 고친다고 본다.
    touchesDatabase?: boolean
    run(ctx: ActionContext<A, I>): void | Promise<void>
}

export type ActionRejectReason = 'unknown_action' | 'invalid_args' | 'invalid_input'

export type ActionStartResult =
    | { status: 'started', done: Promise<void>, touchesDatabase: boolean }
    | { status: 'rejected', reason: ActionRejectReason }

export interface ActionRegistry {
    register<A = ActionValue, I = ActionValue>(def: ActionDef<A, I>): void
    has(name: string): boolean
    names(): string[]
    start(session: Session, name: unknown, rawArgs: unknown, rawInput: unknown): ActionStartResult
}

const NAME_PATTERN = /^[A-Za-z0-9_./$-]+#[A-Za-z0-9_$]+$/
const MAX_DEPTH = 8

// JSON 으로 표현되는 값인지 검사한다(깊이 8까지). undefined 는 null 로 본다.
export function parseJsonValue(raw: unknown, depth = 0): ActionValue {
    if (raw === undefined || raw === null) {
        return null
    }
    if (typeof raw === 'boolean' || typeof raw === 'string') {
        return raw
    }
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) {
            throw new ActionInputError('숫자가 아니다')
        }
        return raw
    }
    if (depth >= MAX_DEPTH) {
        throw new ActionInputError('너무 깊다')
    }
    if (Array.isArray(raw)) {
        return raw.map((v) => parseJsonValue(v, depth + 1))
    }
    if (typeof raw === 'object') {
        const proto = Object.getPrototypeOf(raw)
        if (proto !== Object.prototype && proto !== null) {
            throw new ActionInputError('객체가 아니다')
        }
        const out: { [key: string]: ActionValue } = Object.create(null)
        for (const [k, v] of Object.entries(raw as object)) {
            if (k === '__proto__') {
                throw new ActionInputError('허용하지 않는 키')
            }
            out[k] = parseJsonValue(v, depth + 1)
        }
        return out
    }
    throw new ActionInputError('JSON 값이 아니다')
}

// 원본에는 없다. AGENTS.md 화면을 만드는 방식 > 동작의 DB 깃발
// DB 전체를 견줄 수 있는 결정적 글로 뜬다. 값이 같으면 글이 같고, 한 바이트·키 순서·빈 칸·-0 이 달라도 글이 달라진다.
// 같은 객체가 두 자리에 있는 것은 순환이 아니다. 지금 걷는 경로에 같은 객체가 다시 나오면 경로를 적은 오류를 던진다.
export function snapshotDatabase(value: unknown): string {
    const ancestors = new Set<object>()
    const hex = (bytes: Uint8Array): string => {
        let out = ''
        for (let i = 0; i < bytes.length; i++) {
            out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16)
        }
        return out
    }
    const encode = (v: unknown, path: string): string => {
        switch (typeof v) {
            case 'undefined': return 'u;'
            case 'boolean': return v ? 'b1;' : 'b0;'
            case 'number': return Object.is(v, -0) ? 'd-0;' : Number.isNaN(v) ? 'dNaN;' : `d${v};`
            case 'bigint': return `i${v};`
            case 'string': return `s${JSON.stringify(v)};`
            case 'symbol': return `y${JSON.stringify(String(v))};`
            case 'function': return 'f;'
        }
        if (v === null) {
            return 'n;'
        }
        const obj = v as object
        if (ancestors.has(obj)) {
            throw new Error(`DB 에 순환이 있다: ${path}`)
        }
        ancestors.add(obj)
        try {
            if (ArrayBuffer.isView(obj)) {
                const bytes = new Uint8Array(obj.buffer, obj.byteOffset, obj.byteLength)
                return `v${JSON.stringify(obj.constructor?.name ?? '')}:${obj.byteOffset}:${obj.byteLength}:${hex(bytes)};`
            }
            if (obj instanceof ArrayBuffer) {
                return `B${obj.byteLength}:${hex(new Uint8Array(obj))};`
            }
            if (Array.isArray(obj)) {
                let out = `a${obj.length}[`
                for (let i = 0; i < obj.length; i++) {
                    out += i in obj ? encode(obj[i], `${path}[${i}]`) : 'h;'
                }
                return out + ']'
            }
            if (obj instanceof Map) {
                let out = `m${obj.size}{`
                let i = 0
                for (const [k, val] of obj) {
                    out += encode(k, `${path}.<map key ${i}>`) + encode(val, `${path}.<map value ${i}>`)
                    i++
                }
                return out + '}'
            }
            if (obj instanceof Set) {
                let out = `t${obj.size}{`
                let i = 0
                for (const item of obj) {
                    out += encode(item, `${path}.<set item ${i}>`)
                    i++
                }
                return out + '}'
            }
            if (obj instanceof Date) {
                return `D${obj.getTime()};`
            }
            let out = 'o{'
            for (const key of Object.keys(obj)) {
                out += `${JSON.stringify(key)}:${encode((obj as Record<string, unknown>)[key], `${path}.${key}`)}`
            }
            return out + '}'
        } finally {
            ancestors.delete(obj)
        }
    }
    return encode(value, '$')
}

export interface ActionDatabaseCheck {
    snapshot(): string
    // touchesDatabase: false 인 동작이 DB 를 고친 것이 드러났을 때 부른다(동작마다 한 번).
    onViolation?(actionName: string): void
}

// 원본에는 없다. AGENTS.md 화면을 만드는 방식 > 동작의 DB 깃발
// start 를 감싸 touchesDatabase: false 인 동작이 실행 전후에 DB 를 고쳤는지 견준다.
// 견주는 때: inner.start 가 돌아온 바로 뒤(run 의 동기 부분이 끝난 직후)와 done 이 끝난 뒤.
// 두 번째는 그 동작이 도는 동안 이 감싸개를 지난 다른 동작이 돌았거나 시작됐으면 하지 않는다(다른 동작이 고친 DB 를 이 동작 탓으로 보지 않기 위해서다).
// 틀린 깃발은 서버 기록에 남기고 onViolation 으로 알린다. done 은 거절하지 않는다.
export function withActionDatabaseCheck(registry: ActionRegistry, check: ActionDatabaseCheck, logger: Logger): ActionRegistry {
    // 도는 동작마다 하나. overlapped 는 도는 동안 다른 동작과 겹쳤는지이다.
    const active = new Set<{ overlapped: boolean }>()

    return {
        register: (def) => registry.register(def),
        has: (name) => registry.has(name),
        names: () => registry.names(),
        start(session, name, rawArgs, rawInput) {
            let before: string | null = null
            try {
                before = check.snapshot()
            } catch (error) {
                logger.error('동작 시작 전 DB 를 뜨지 못했다', error)
            }
            const result = registry.start(session, name, rawArgs, rawInput)
            if (result.status !== 'started') {
                return result
            }
            const record = { overlapped: active.size > 0 }
            for (const other of active) {
                other.overlapped = true
            }
            active.add(record)

            const watch = result.touchesDatabase === false && before !== null
            let reported = false
            const compare = (): void => {
                if (reported) {
                    return
                }
                try {
                    if (check.snapshot() === before) {
                        return
                    }
                    reported = true
                    logger.error(`동작 ${String(name)} 은 touchesDatabase: false 로 등록됐는데 DB 를 고쳤다`)
                    check.onViolation?.(String(name))
                } catch (error) {
                    reported = true
                    logger.error(`동작 ${String(name)} 의 DB 견주기에서 오류`, error)
                }
            }
            if (watch) {
                compare()
            }
            const done = (async () => {
                try {
                    await result.done
                } finally {
                    active.delete(record)
                }
                if (watch && !record.overlapped) {
                    compare()
                }
            })()
            return { status: 'started', done, touchesDatabase: result.touchesDatabase }
        },
    }
}

export function createActionRegistry(deps: { logger: Logger, databaseCheck?: ActionDatabaseCheck }): ActionRegistry {
    const registry = createPlainActionRegistry(deps)
    return deps.databaseCheck ? withActionDatabaseCheck(registry, deps.databaseCheck, deps.logger) : registry
}

function createPlainActionRegistry(deps: { logger: Logger }): ActionRegistry {
    const defs = new Map<string, ActionDef<any, any>>()

    return {
        register(def) {
            if (typeof def.name !== 'string' || !NAME_PATTERN.test(def.name)) {
                throw new Error(`동작 이름 모양이 틀렸다: ${String(def.name)}`)
            }
            if (defs.has(def.name)) {
                throw new Error(`이미 등록된 동작이다: ${def.name}`)
            }
            defs.set(def.name, def)
        },
        has: (name) => defs.has(name),
        names: () => [...defs.keys()],
        start(session, name, rawArgs, rawInput) {
            if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
                return { status: 'rejected', reason: 'unknown_action' }
            }
            const def = defs.get(name)
            if (!def) {
                return { status: 'rejected', reason: 'unknown_action' }
            }
            let args: unknown
            try {
                args = def.parseArgs ? def.parseArgs(rawArgs) : parseJsonValue(rawArgs)
            } catch {
                return { status: 'rejected', reason: 'invalid_args' }
            }
            let input: unknown
            try {
                input = def.parseInput ? def.parseInput(rawInput) : parseJsonValue(rawInput)
            } catch {
                return { status: 'rejected', reason: 'invalid_input' }
            }

            session.markUsed()
            const end = session.beginAction()
            const done = (async () => {
                try {
                    await def.run({ session, args, input, notifyDatabaseChanged: (field) => session.notifyDatabaseChanged(field) })
                } catch (error) {
                    deps.logger.error(`동작 ${name} 에서 오류`, error)
                } finally {
                    end()
                }
            })()
            return { status: 'started', done, touchesDatabase: def.touchesDatabase !== false }
        },
    }
}
