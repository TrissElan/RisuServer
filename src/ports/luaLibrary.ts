// 원본: reference/src/ts/process/scriptings.ts:1233-1245 (fetch('/lua/' + name) 로 받던 Lua 라이브러리 파일)
// 없으면 null, 읽기 실패는 reject
export interface LuaLibrarySource { read(name: string): Promise<string | null> }
