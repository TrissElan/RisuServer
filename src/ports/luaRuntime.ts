// Lua 실행기(wasmoon) 중 원본이 실제로 쓰는 모양만. 구현은 src/adapters/lua 에 있다.

// 원본: reference/src/ts/process/scriptings.ts:92 (createEngine 옵션)
export interface LuaEngineOptions { injectObjects: boolean; enableProxy: boolean }

// 원본: reference/src/ts/process/scriptings.ts:90-100,1118 (engine.global.set / get / close)
export interface LuaGlobalLike { set(name: string, value: unknown): void; get(name: string): unknown; close(): void }

// 원본: reference/src/ts/process/scriptings.ts:1095 (doString)
export interface LuaEngineLike { global: LuaGlobalLike; doString(script: string): Promise<unknown> }

// 원본: reference/src/ts/process/scriptings.ts:92,1232,1244 (new LuaFactory() 로 만든 것의 mountFile, createEngine)
export interface LuaFactoryLike { mountFile(path: string, content: string): Promise<void>; createEngine(options: LuaEngineOptions): Promise<LuaEngineLike> }

// 원본: reference/src/ts/process/scriptings.ts:1232 (new LuaFactory() 한 번에 해당)
export interface LuaFactoryProvider { createFactory(): LuaFactoryLike }
