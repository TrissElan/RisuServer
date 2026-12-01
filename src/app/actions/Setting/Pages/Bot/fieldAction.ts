// 봇 설정 쪽(원본 reference/src/lib/Setting/Pages 의 BotSettings 와 딸린 컴포넌트)의 입력 칸 값 쓰기를 한 곳에서 받는 동작 틀.
//
// 원본 입력 칸은 bind:value={DBState.db.<경로>} 로 DB 의 한 칸에 묶여 있고, 입력이 오면 그 칸에 값을 바로 넣었다(oninput 이 있는 칸은 그 뒤에 그 일을 이어서 한다).
// 서버판은 칸마다 동작을 따로 만들지 않고, 컴포넌트마다 '쓸 수 있는 칸 목록(FieldRule)'을 가진 동작 하나(setField)를 둔다.
// 브라우저가 보낸 값은 믿지 않는다(AGENTS.md 화면을 만드는 방식 > 입력). 동작의 인자는 칸의 경로(path)뿐이고, 서버가 그 경로가 목록에 있는지, 값이 그 칸의 종류에 맞는지 확인한 뒤에만 DB 에 쓴다.
//   경로 한 마디: 글(DB 의 키 이름), 정수(배열 번호). 목록의 경로 모양은 '.' 로 이은 글이고, '#' 은 있는 배열 번호, '*' 는 아무 키(OaiCompAPIKeys 처럼 키가 값에 따라 다른 곳)이다.
//   칸의 종류: text 글 / number 숫자(칸이 비면 null) / boolean / enum 정해진 글 / intEnum 정해진 정수(select 가 글로 보낸 것을 정수로 바꾼다) / optText·optNumber·optBool 글·숫자·참거짓 또는 null.
//   원본 oninput 에서 하던 일은 hook 이름으로 고른다(목록에 적힌 것만 쓸 수 있다).
// DB 의 그 자리가 없으면(화면과 서버의 상태가 어긋난 채 눌린 경우) 아무것도 하지 않는다.
import type { Database } from '../../../../../domain/database'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError, parseJsonValue } from '../../../../session/actions'
import type { ActionContext, ActionRegistry, ActionValue } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import { isRecord } from '../../../core/args'

export type FieldKind = 'text' | 'number' | 'boolean' | 'enum' | 'intEnum' | 'optText' | 'optNumber' | 'optBool' | 'stringArray'

export interface FieldRule {
    path: string
    kind: FieldKind
    // enum, intEnum 의 허용 값
    options?: readonly (string | number)[]
    // 이 칸에서 쓸 수 있는 원본 oninput 일(이름)
    hooks?: readonly string[]
    // 값을 쓰기 전에 DB 의 상태가 이 칸을 받을 만한지 본다. false 면 무시한다.
    allow?: (db: Database, path: readonly (string | number)[]) => boolean
}

export type FieldPath = readonly (string | number)[]

const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype']

// 원본에는 없다(입력 칸의 경로 검사). AGENTS.md 화면을 만드는 방식
export function parseFieldPath(raw: unknown): (string | number)[] {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 4) {
        throw new ActionInputError('경로가 틀렸다')
    }
    return raw.map((seg) => {
        if (typeof seg === 'string' && seg !== '' && !FORBIDDEN_KEYS.includes(seg)) {
            return seg
        }
        if (typeof seg === 'number' && Number.isInteger(seg) && seg >= 0) {
            return seg
        }
        throw new ActionInputError('경로의 한 마디가 틀렸다')
    })
}

function matchesPattern(pattern: string, path: FieldPath): boolean {
    const tokens = pattern.split('.')
    if (tokens.length !== path.length) {
        return false
    }
    return tokens.every((token, i) => {
        const seg = path[i]
        if (token === '#') {
            return typeof seg === 'number'
        }
        if (token === '*') {
            return typeof seg === 'string'
        }
        return String(seg) === token
    })
}

// 원본에는 없다(입력 칸 목록에서 경로 찾기). AGENTS.md 화면을 만드는 방식
export function findFieldRule(rules: readonly FieldRule[], path: FieldPath): FieldRule | null {
    return rules.find((rule) => matchesPattern(rule.path, path)) ?? null
}

// 경로의 마지막 칸을 가진 객체(또는 배열)와 키. DB 에 그 자리가 없으면 null.
// 원본에는 없다(경로가 가리키는 DB 자리 찾기). AGENTS.md 화면을 만드는 방식
export function resolveFieldSlot(db: unknown, path: FieldPath): { parent: Record<string | number, unknown>, key: string | number } | null {
    let cur: unknown = db
    for (let i = 0; i < path.length - 1; i++) {
        if (typeof cur !== 'object' || cur === null) {
            return null
        }
        cur = (cur as Record<string | number, unknown>)[path[i]]
    }
    if (typeof cur !== 'object' || cur === null) {
        return null
    }
    const key = path[path.length - 1]
    if (Array.isArray(cur)) {
        if (typeof key !== 'number' || key >= cur.length) {
            return null
        }
    } else if (typeof key === 'number') {
        return null
    }
    return { parent: cur as Record<string | number, unknown>, key }
}

// 원본에는 없다(경로가 가리키는 DB 값 읽기). AGENTS.md 화면을 만드는 방식
export function readFieldValue(db: unknown, path: FieldPath): unknown {
    const slot = resolveFieldSlot(db, path)
    return slot ? slot.parent[slot.key] : undefined
}

// 입력을 그 칸의 값으로 바꾼다. 맞지 않으면 던진다.
// 원본에는 없다(입력을 칸의 종류에 맞는 값으로 바꾸기). AGENTS.md 화면을 만드는 방식
export function convertFieldInput(rule: FieldRule, input: unknown): string | number | boolean | string[] | null {
    const bad = () => new ActionInputError(`${rule.path} 칸에 맞지 않는 값이다`)
    switch (rule.kind) {
        case 'text':
            if (typeof input !== 'string') throw bad()
            return input
        case 'number':
            if (input === null) return null
            if (typeof input !== 'number' || !Number.isFinite(input)) throw bad()
            return input
        case 'boolean':
            if (typeof input !== 'boolean') throw bad()
            return input
        case 'enum':
            if (typeof input !== 'string' || !rule.options?.includes(input)) throw bad()
            return input
        case 'intEnum': {
            const n = typeof input === 'number' ? input : typeof input === 'string' && /^-?\d+$/.test(input) ? parseInt(input) : NaN
            if (!rule.options?.includes(n)) throw bad()
            return n
        }
        case 'optText':
            if (input !== null && typeof input !== 'string') throw bad()
            return input
        case 'optNumber':
            if (input !== null && (typeof input !== 'number' || !Number.isFinite(input))) throw bad()
            return input
        case 'optBool':
            if (input !== null && typeof input !== 'boolean') throw bad()
            return input
        case 'stringArray':
            if (!Array.isArray(input) || !input.every((item) => typeof item === 'string')) throw bad()
            return [...input]
    }
}

export interface FieldActionArgs {
    path: (string | number)[]
    hook: string | null
}

export interface FieldActionConfig<B> {
    // 동작 이름
    name: string
    rules: readonly FieldRule[]
    getDatabase: () => Database
    logger: Logger
    // 원본 oninput 이 하던 일. DB 에서 바뀐 최상위 필드 이름을 돌려준다.
    hooks?: Readonly<Record<string, (db: Database) => string[]>>
    // 값을 쓰기 전 DB 에서 읽어 둘 것(원본의 $effect 가 보던 값)
    before?: (db: Database) => B
    // 값을 쓴 뒤에 할 일(원본의 $effect). 바뀐 최상위 필드 이름을 돌려준다.
    after?: (ctx: { session: Session, db: Database, before: B, args: FieldActionArgs }) => string[] | Promise<string[]>
}

// 원본에는 없다(원본의 bind:value 한 칸 한 칸을 경로를 받는 동작 하나로 모은 것). AGENTS.md 화면을 만드는 방식
export function registerFieldAction<B = undefined>(registry: ActionRegistry, config: FieldActionConfig<B>): void {
    registry.register<FieldActionArgs, ActionValue>({
        name: config.name,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            const path = parseFieldPath(raw.path)
            const rule = findFieldRule(config.rules, path)
            if (!rule) {
                throw new ActionInputError('고칠 수 없는 칸이다')
            }
            let hook: string | null = null
            if (raw.hook !== undefined && raw.hook !== null) {
                if (typeof raw.hook !== 'string' || !rule.hooks?.includes(raw.hook)) {
                    throw new ActionInputError('이 칸에서 쓸 수 없는 일이다')
                }
                hook = raw.hook
            }
            return { path, hook }
        },
        parseInput: (raw) => parseJsonValue(raw),
        async run(ctx: ActionContext<FieldActionArgs, ActionValue>) {
            const { session, args, input, notifyDatabaseChanged } = ctx
            const db = config.getDatabase()
            const rule = findFieldRule(config.rules, args.path)
            if (!rule || (rule.allow && !rule.allow(db, args.path))) {
                return
            }
            const slot = resolveFieldSlot(db, args.path)
            if (!slot) {
                return
            }
            const value = convertFieldInput(rule, input)
            const before = config.before?.(db) as B
            slot.parent[slot.key] = value
            const changed = new Set<string>([String(args.path[0])])
            if (args.hook) {
                for (const field of config.hooks?.[args.hook]?.(db) ?? []) {
                    changed.add(field)
                }
            }
            if (config.after) {
                for (const field of await config.after({ session, db, before, args })) {
                    changed.add(field)
                }
            }
            for (const field of changed) {
                notifyDatabaseChanged(field)
            }
        },
    })
}
