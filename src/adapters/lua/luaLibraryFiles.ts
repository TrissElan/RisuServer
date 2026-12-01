import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { LuaLibrarySource } from '../../ports/luaLibrary'

// 원본: reference/src/ts/process/scriptings.ts:1233-1245 (/lua/ 아래 파일 읽기). dir 은 resources/lua 의 절대 경로.
export function createLuaLibraryFiles(dir: string): LuaLibrarySource {
    return {
        async read(name: string): Promise<string | null> {
            if (!/^[A-Za-z0-9_.-]+$/.test(name) || name.includes('..')) {
                return null
            }
            try {
                return await readFile(join(dir, name), 'utf8')
            } catch (error) {
                if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
                    return null
                }
                throw error
            }
        },
    }
}
