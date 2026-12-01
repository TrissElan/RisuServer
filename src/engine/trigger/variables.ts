// 트리거 한 번 실행의 변수 읽기·쓰기(지역 변수 범위 포함).
import type { Chat } from '../../domain/chat'
import type { TriggerRunArg } from '../contracts/trigger'
import { getCurrentCharacter, storeAssign, type StoreViews } from './dbWrite'
import type { TriggerContext } from './types'

export interface TriggerVariables {
    getVar(key: string): string
    setVar(key: string, value: string): boolean
    declareLocalVar(key: string, value: string, indent: number): void
    clearLocalVarsAtIndent(indent: number): void
    setCurrentIndent(n: number): void
    readonly varChanged: boolean
}

export interface TriggerVariablesOptions {
    ctx: TriggerContext
    // 이 실행이 DB 에 넣은 보기 객체의 추적(dbWrite.ts)
    store: StoreViews
    arg: TriggerRunArg
    defaultVariables: [string, string][]
    tempVars: Record<string, string>
    // 원본 reference/src/ts/process/triggers.ts:1075 에서 시작할 때 잡은 getCurrentChat()
    currentChat: Chat | undefined
    // 지금의 chat. runtrigger, triggerlua 가 바꾸므로 함수로 받는다.
    getChat(): Chat
}

// 원본: reference/src/ts/process/triggers.ts:1102-1232
export function createTriggerVariables(opts: TriggerVariablesOptions): TriggerVariables {
    const { ctx, store, arg, defaultVariables, tempVars, currentChat } = opts

    let varChanged = false
    let localVarScopes: Record<number, Record<string, string>>[] = [{}]
    let currentIndent = 0

    // 원본: 1108-1123
    function getLocalVar(key: string): string | null {
        if (!localVarScopes || localVarScopes.length === 0) {
            return null
        }
        const currentScope = localVarScopes[localVarScopes.length - 1]
        if (!currentScope) {
            return null
        }
        for (let indent = currentIndent; indent >= 0; indent--) {
            if (currentScope[indent] && currentScope[indent][key] !== undefined) {
                const value = currentScope[indent][key]
                return value
            }
        }
        return null
    }

    // 원본: 1125-1156
    function setLocalVar(key: string, value: string, indent: number): boolean {
        if (!localVarScopes || localVarScopes.length === 0) {
            localVarScopes = [{}]
        }
        const currentScope = localVarScopes[localVarScopes.length - 1]
        if (!currentScope) {
            return false
        }

        const finalValue = (value === null || value === undefined) ? 'null' : value

        let foundIndent = -1
        for (let i = indent; i >= 0; i--) {
            if (currentScope[i] && currentScope[i][key] !== undefined) {
                foundIndent = i
                break
            }
        }

        const targetIndent = foundIndent !== -1 ? foundIndent : indent

        if (!currentScope[targetIndent]) {
            currentScope[targetIndent] = {}
        }

        if (currentScope[targetIndent][key] === finalValue) {
            return false
        }

        currentScope[targetIndent][key] = finalValue
        return true
    }

    // 원본: 1158-1160
    function declareLocalVar(key: string, value: string, indent: number): void {
        setLocalVar(key, value, indent)
    }

    // 원본: 1162-1179
    function clearLocalVarsAtIndent(indent: number): void {
        if (!localVarScopes || localVarScopes.length === 0) {
            return
        }
        const currentScope = localVarScopes[localVarScopes.length - 1]
        if (!currentScope) {
            return
        }
        const indentsToDelete: string[] = []
        for (const scopeIndent in currentScope) {
            if (Number(scopeIndent) >= indent) {
                indentsToDelete.push(scopeIndent)
            }
        }
        indentsToDelete.forEach(indentKey => {
            delete (currentScope as Record<string, Record<string, string>>)[indentKey]
        })
    }

    // 원본: 1181-1201
    function getVar(key: string): string {
        const localVar = getLocalVar(key)
        if (localVar !== null) {
            return localVar
        }

        const state = opts.getChat().scriptstate?.['$' + key]
        if (state === undefined || state === null) {
            const findResult = defaultVariables.find((f) => {
                return f[0] === key
            })
            if (findResult) {
                return findResult[1]
            }
            if (arg.displayMode) {
                return tempVars[key] ?? 'null'
            }
            return 'null'
        }
        return state.toString()
    }

    // 원본: 1203-1232
    function setVar(key: string, value: string): boolean {
        if (arg.displayMode) {
            if (tempVars[key] === value) {
                return false
            }
            tempVars[key] = value
            return true
        }

        const localVar = getLocalVar(key)
        if (localVar !== null) {
            return setLocalVar(key, value, currentIndent)
        }

        const selectedCharId = ctx.getSelectedCharIndex()
        const currentCharacter = getCurrentCharacter(ctx)
        const chat = opts.getChat()
        chat.scriptstate ??= {}
        const stateKey = '$' + key
        if (chat.scriptstate[stateKey] === value) {
            return false
        }

        varChanged = true
        chat.scriptstate[stateKey] = value
        // 원본이 객체 하나를 세 군데에 대입하던 자리. 원본의 $state proxy 에서는 대입마다 따로 감싸므로 따로 보기 객체를 만든다(dbWrite.ts).
        storeAssign(store, currentChat!, 'scriptstate', chat.scriptstate)
        storeAssign(store, currentCharacter.chats[currentCharacter.chatPage], 'scriptstate', chat.scriptstate)
        storeAssign(store, ctx.db.characters[selectedCharId].chats[currentCharacter.chatPage], 'scriptstate', chat.scriptstate)
        return true
    }

    return {
        getVar,
        setVar,
        declareLocalVar,
        clearLocalVarsAtIndent,
        setCurrentIndent(n: number) {
            currentIndent = n
        },
        get varChanged() {
            return varChanged
        },
    }
}
