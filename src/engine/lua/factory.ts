import type { LuaFactoryLike } from '../../ports/luaRuntime'
import type { LuaRuntimeDeps } from './types'

// 원본: reference/src/ts/process/scriptings.ts:21,50,1231-1269 (luaFactory, luaFactoryPromise, makeLuaFactory, ensureLuaFactory)
export interface LuaFactoryHolder {
    // 원본은 기다린 뒤 luaFactory 를 다시 확인하지 않는다. 만들기에 실패했으면 undefined 가 돌아가고,
    // 부르는 쪽의 createEngine 에서 TypeError 가 난다(원본과 같은 결과).
    ensure(): Promise<LuaFactoryLike>
}

// 원본: reference/src/ts/process/scriptings.ts:1231-1269
export function createLuaFactoryHolder(deps: LuaRuntimeDeps): LuaFactoryHolder {
    let luaFactory: LuaFactoryLike | undefined
    let luaFactoryPromise: Promise<void> | null = null

    // 원본: reference/src/ts/process/scriptings.ts:1231-1249 (원본이 mount 하는 이름은 json.lua 하나뿐)
    async function makeLuaFactory(): Promise<void> {
        const _luaFactory = deps.factories.createFactory()
        async function mountFile(name: string) {
            let code = ''
            for (let i = 0; i < 3; i++) {
                try {
                    const res = await deps.libraries.read(name)
                    if (res !== null) {
                        code = res
                        break
                    }
                } catch (error) {}
            }
            await _luaFactory.mountFile(name, code)
        }

        await mountFile('json.lua')
        luaFactory = _luaFactory
    }

    // 원본: reference/src/ts/process/scriptings.ts:1251-1269
    async function ensureLuaFactory(): Promise<LuaFactoryLike> {
        if (luaFactory) return luaFactory

        if (luaFactoryPromise) {
            try {
                await luaFactoryPromise
            } catch (error) {
                luaFactoryPromise = null
            }
            return luaFactory as unknown as LuaFactoryLike
        }

        try {
            luaFactoryPromise = makeLuaFactory()
            await luaFactoryPromise
        } finally {
            luaFactoryPromise = null
        }
        return luaFactory as unknown as LuaFactoryLike
    }

    return { ensure: ensureLuaFactory }
}
