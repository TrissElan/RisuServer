// 이름이 정해진 파일 몇 개만 다루는 BlobStore. 로그인 정보(비밀번호 해시, 로그인한 브라우저 목록)를 저장 폴더에 원본과 같은 파일 이름 그대로 둔다.
// 원본: reference/server/node/server.cjs:59-62,1192-1226 (save/__password), 84-88,1183-1184 (save/__known_public_key_hashes.json)
// 앱 저장소(fileBlobStore)의 keys() 는 16진수 이름만 키로 돌려주므로(fileBlobStore.ts 의 storedNameRegex) 이 파일들은 백업에 섞이지 않는다.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { BlobStore } from '../../ports/blobStore'

export function createNamedFileStore(dir: string, names: readonly string[]): BlobStore {
    const root = path.resolve(dir)
    const allowed = new Set(names)

    // 허용한 이름만, 그 이름 그대로 파일 이름이 된다. 허용 목록에 없으면(경로 문자가 들어간 이름 포함) 던진다.
    const fileOf = (key: string): string => {
        if (!allowed.has(key)) {
            throw new Error(`허용하지 않은 파일 이름: ${key}`)
        }
        const full = path.resolve(root, key)
        if (path.dirname(full) !== root) {
            throw new Error(`허용하지 않은 파일 이름: ${key}`)
        }
        return full
    }

    return {
        // 없거나 크기가 0 이면 null
        async get(key) {
            const full = fileOf(key)
            let data: Buffer
            try {
                data = await readFile(full)
            } catch (error) {
                if ((error as { code?: string }).code === 'ENOENT') {
                    return null
                }
                throw error
            }
            return data.length === 0 ? null : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        },
        // 원본처럼 writeFile 로 바로 쓴다
        async set(key, data) {
            const full = fileOf(key)
            await mkdir(root, { recursive: true })
            await writeFile(full, data)
        },
        async remove(key) {
            await rm(fileOf(key), { force: true })
        },
        // 파일이 있는 허용 이름
        async keys(prefix) {
            const found: string[] = []
            for (const name of names) {
                if (prefix && !name.startsWith(prefix)) {
                    continue
                }
                if ((await this.get(name)) !== null) {
                    found.push(name)
                }
            }
            return found
        },
    }
}
