// CharConfig 의 입력 칸 값 쓰기를 한 곳에서 받는 동작 틀.
//
// 원본 입력 칸은 bind:value={DBState.db.characters[$selectedCharID].<경로>} 로 지금 선택된 캐릭터의 한 칸에 묶여 있다.
// 서버판은 칸마다 동작을 따로 만들지 않고, 조각마다 '쓸 수 있는 칸 목록(CharFieldRule)'을 가진 동작 하나(setField)를 둔다.
// 브라우저가 보낸 값은 믿지 않는다(AGENTS.md 화면을 만드는 방식 > 입력). 인자는 칸의 경로(path)뿐이고, 서버가 그 경로가 목록에 있는지,
// 값이 그 칸의 종류에 맞는지, 지금 캐릭터가 그 칸을 받을 만한지(allow) 확인한 뒤에만 DB 에 쓴다.
// 경로는 지금 선택된 캐릭터를 뿌리로 본다(원본의 DBState.db.characters[$selectedCharID] 자리). 목록의 경로 모양은 '.' 로 이은 글이고,
// '#' 은 있는 배열 번호, '*' 는 아무 키이다. 칸의 종류는 fieldAction.ts 의 FieldKind 그대로다.
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError, parseJsonValue } from '../../../session/actions'
import type { ActionRegistry, ActionValue } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { isRecord } from '../../core/args'
import { convertFieldInput, parseFieldPath, resolveFieldSlot } from '../../Setting/Pages/Bot/fieldAction'
import type { FieldKind, FieldRule } from '../../Setting/Pages/Bot/fieldAction'

export type CharFieldPath = readonly (string | number)[]

export interface CharFieldRule {
    path: string
    kind: FieldKind
    options?: readonly (string | number)[]
    hooks?: readonly string[]
    // 값을 쓰기 전에 지금 캐릭터가 이 칸을 받을 만한지 본다. false 면 무시한다.
    allow?: (char: character | groupChat, path: CharFieldPath) => boolean
}

function matchesPattern(pattern: string, path: CharFieldPath): boolean {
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

export function findCharRule(rules: readonly CharFieldRule[], path: CharFieldPath): CharFieldRule | null {
    return rules.find((rule) => matchesPattern(rule.path, path)) ?? null
}

export interface CharFieldActionArgs {
    path: (string | number)[]
    hook: string | null
}

export interface CharFieldActionConfig {
    name: string
    rules: readonly CharFieldRule[]
    getDatabase: () => Database
    logger: Logger
    // 원본 oninput 이 하던 일. 바뀐 최상위 필드 이름을 돌려준다.
    hooks?: Readonly<Record<string, (char: character | groupChat) => string[]>>
    // 값을 쓰기 전에 캐릭터에서 읽어 둘 것(원본의 $effect 가 보던 값)
    before?: (char: character | groupChat) => unknown
    // 값을 쓴 뒤에 할 일(원본의 $effect). 바뀐 최상위 필드 이름을 돌려준다.
    after?: (ctx: { session: Session, char: character | groupChat, before: unknown, args: CharFieldActionArgs }) => string[] | Promise<string[]>
}

// 원본에는 없다(원본의 bind:value 한 칸 한 칸을 경로를 받는 동작 하나로 모은 것). AGENTS.md 화면을 만드는 방식
export function registerCharFieldAction(registry: ActionRegistry, config: CharFieldActionConfig): void {
    registry.register<CharFieldActionArgs, ActionValue>({
        name: config.name,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            const path = parseFieldPath(raw.path)
            const rule = findCharRule(config.rules, path)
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
        async run({ session, args, input, notifyDatabaseChanged }) {
            const db = config.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            if (!char) {
                return
            }
            const rule = findCharRule(config.rules, args.path)
            if (!rule || (rule.allow && !rule.allow(char, args.path))) {
                return
            }
            const slot = resolveFieldSlot(char, args.path)
            if (!slot) {
                return
            }
            const value = convertFieldInput(rule as FieldRule, input)
            const before = config.before?.(char)
            slot.parent[slot.key] = value
            const changed = new Set<string>(['characters'])
            if (args.hook) {
                for (const field of config.hooks?.[args.hook]?.(char) ?? []) {
                    changed.add(field)
                }
            }
            if (config.after) {
                for (const field of await config.after({ session, char, before, args })) {
                    changed.add(field)
                }
            }
            for (const field of changed) {
                notifyDatabaseChanged(field)
            }
        },
    })
}
