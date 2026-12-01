import { LuaFactory } from 'wasmoon'
import type { LuaFactoryProvider } from '../../ports/luaRuntime'

// 원본: reference/src/ts/process/scriptings.ts:1232 (new LuaFactory(), 인자 없음. Node 에서는 wasmoon 이 패키지 안 glue.wasm 을 읽는다)
export function createWasmoonFactoryProvider(): LuaFactoryProvider {
    return { createFactory: () => new LuaFactory() }
}
