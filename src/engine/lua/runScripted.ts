import type { Chat } from '../../domain/chat'
import type { LuaRunArg, LuaRunResult } from '../contracts/lua'
import { declareLuaApis } from './api'
import type { LuaApiScope, LuaRequestLimiter } from './api/scope'
import type { LuaFactoryHolder } from './factory'
import type { LuaEngineStore } from './engineStore'
import type { LuaCallEnv, LuaAccessKeys, LuaRuntimeDeps } from './types'
import { luaCodeWrapper } from './wrapper'

// runtime 이 만들어 넘기는 보관 객체 묶음(원본의 모듈 전역 21-26, 49-51 에 해당)
export interface LuaRuntimeParts {
    deps: LuaRuntimeDeps
    holder: LuaFactoryHolder
    keys: LuaAccessKeys
    store: LuaEngineStore
    limiter: LuaRequestLimiter
}

type LuaFunction = (...args: unknown[]) => unknown

// 원본: reference/src/ts/process/scriptings.ts:53-1229 (lua 갈래만. Python 갈래는 AGENTS.md 에 따라 옮기지 않는다)
export async function runScripted(rt: LuaRuntimeParts, code: string, arg: LuaRunArg, env: LuaCallEnv): Promise<LuaRunResult> {
    const { deps, keys } = rt
    // 원본: getCurrentCharacter / getCharacterByIndex (reference/src/ts/storage/database.svelte.ts:746-764)
    if (!env.db.characters) {
        env.db.characters = []
    }
    const selectedChar = env.db.characters[env.selectedCharID]
    const char = arg.char ?? selectedChar
    const data = arg.data ?? ''
    const setVar = arg.setVar ?? ((key: string, value: string) => env.defaultSetVar(key, value))
    const getVar = arg.getVar ?? ((key: string) => env.defaultGetVar(key))
    const meta = arg.meta ?? {}
    const mode = arg.mode ?? 'manual'

    // 원본 getCurrentChat 은 arg.char 가 아니라 선택된 캐릭터의 채팅이다
    let chat = (arg.chat ?? selectedChar?.chats?.[selectedChar.chatPage]) as Chat
    const flags = { stopSending: false }
    const lowLevelAccess = arg.lowLevelAccess ?? false

    const factory = await rt.holder.ensure()
    const state = await rt.store.getOrCreate(mode)

    return await state.mutex.runExclusive(async () => {
        state.chat = chat
        state.setVar = setVar
        state.getVar = getVar
        state.env = env
        if (code !== state.code) {
            deps.logger.info('Creating new Lua engine for mode:', mode)
            state.engine?.global.close()
            state.code = code
            state.engine = await factory.createEngine({ injectObjects: true, enableProxy: false })
            const luaEngine = state.engine
            const editListeners = new Set<string>()
            state.editListeners = editListeners
            luaEngine.global.set('__registerEditListener', (eventType: string) => {
                editListeners.add(eventType)
            })
            const scope: LuaApiScope = {
                state,
                keys,
                creation: { char: char, data, flags },
                deps,
                limiter: rt.limiter,
            }
            declareLuaApis((name: string, fn: Function) => {
                luaEngine.global.set(name, fn)
            }, scope)

            deps.logger.debug('Running Lua code:', code)
            await luaEngine.doString(luaCodeWrapper(code))
            state.code = code
        }
        const accessKey = deps.ids.uuid()
        if (mode === 'editDisplay') {
            keys.editDisplay.add(accessKey)
        } else {
            keys.safe.add(accessKey)
            if (lowLevelAccess) {
                keys.lowLevel.add(accessKey)
            }
        }
        let res: any
        const luaEngine = state.engine!
        try {
            switch (mode) {
                case 'input': {
                    const func = luaEngine.global.get('onInput') as LuaFunction
                    if (func) {
                        res = await func(accessKey)
                    }
                    break
                }
                case 'output': {
                    const func = luaEngine.global.get('onOutput') as LuaFunction
                    if (func) {
                        res = await func(accessKey)
                    }
                    break
                }
                case 'start': {
                    const func = luaEngine.global.get('onStart') as LuaFunction
                    if (func) {
                        res = await func(accessKey)
                    }
                    break
                }
                case 'onButtonClick': {
                    const func = luaEngine.global.get('onButtonClick') as LuaFunction
                    if (func) {
                        res = await func(accessKey, data)
                    }
                    break
                }
                case 'onFormSubmit': {
                    const func = luaEngine.global.get('onFormSubmit') as LuaFunction
                    if (func) {
                        res = await func(accessKey, data, JSON.stringify(meta))
                    }
                    break
                }
                case 'editRequest':
                case 'editDisplay':
                case 'editInput':
                case 'editOutput': {
                    if (!state.editListeners?.has(mode)) {
                        res = data
                        break
                    }
                    const func = luaEngine.global.get('callListenMain') as LuaFunction
                    if (func) {
                        // editDisplay takes a raw string, and must output a raw string
                        const directString = mode === 'editDisplay'
                        const value = directString ? data : JSON.stringify(data)
                        const serializedMeta = JSON.stringify(meta)

                        res = await func(mode, accessKey, value, serializedMeta)
                        if (!directString) {
                            res = JSON.parse(res)
                        }
                    }
                    break
                }
                default: {
                    const func = luaEngine.global.get(mode) as LuaFunction
                    if (func) {
                        res = await func(accessKey)
                    }
                    break
                }
            }
            if (res === false) {
                flags.stopSending = true
            }
        } catch (error) {
            deps.logger.error(error)
        }
        // editDisplay 의 키는 지우지 않는다(원본 결함이지만 그대로)
        keys.safe.delete(accessKey)
        keys.lowLevel.delete(accessKey)
        chat = state.chat as Chat

        return {
            stopSending: flags.stopSending, chat, res,
        }
    })
}
