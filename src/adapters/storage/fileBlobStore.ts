// BlobStore 의 파일 시스템 구현. 키 하나가 저장 폴더 안의 파일 하나다.
// 원본 Node 서버(reference/server/node/server.cjs)의 /api/read, /api/write, /api/list, /api/remove 와 같은 규칙을 쓴다.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { BlobStore } from '../../ports/blobStore'
import { Mutex } from '../../shared/mutex'

// 원본: reference/server/node/server.cjs:91 (hexRegex), 125-127 (isHex)
const hexRegex = /^[0-9a-fA-F]+$/
// 파일 이름은 키를 UTF-8 로 바꾼 바이트의 16진수다(원본: reference/src/ts/storage/nodeStorage.ts:164 의 Buffer.from(key, 'utf-8').toString('hex'))
const storedNameRegex = /^(?:[0-9a-fA-F]{2})+$/
const tempSuffix = '.tmp'
// 이 저장소가 만드는 임시 파일의 모양(키 이름의 16진수 + .tmp)
const tempNameRegex = /^(?:[0-9a-fA-F]{2})+\.tmp$/

function keyToFileName(key: string): string {
    if (typeof key !== 'string' || key === '') {
        // 원본: reference/server/node/server.cjs:1234-1240 (File path required)
        throw new Error('File path required')
    }
    return Buffer.from(key, 'utf-8').toString('hex')
}

function fileNameToKey(name: string): string {
    return Buffer.from(name, 'hex').toString('utf-8')
}

// 원본: reference/src/ts/storage/nodeStorage.ts:7-21
function formatStorageValueSize(byteLength: number) {
    if (byteLength < 1024) {
        return `${byteLength} bytes`
    }
    const units = ['KiB', 'MiB', 'GiB']
    let size = byteLength
    let unitIndex = -1
    do {
        size /= 1024
        unitIndex += 1
    } while (size >= 1024 && unitIndex < units.length - 1)
    return `${byteLength} bytes (${size.toFixed(2)} ${units[unitIndex]})`
}

// 원본: reference/src/ts/storage/nodeStorage.ts:83-85
function getSetItemContext(key: string, byteLength: number) {
    return `Key: ${key}\nSize: ${formatStorageValueSize(byteLength)}`
}

// 원본: reference/server/node/server.cjs:1310-1364 (쓰기 실패 때 서버가 돌려주는 error·code·message 를 클라이언트가 한 문장으로 모은 것)
function writeError(error: unknown, key: string, byteLength: number, storageFilePath: string, displayPath: string): Error {
    const code = typeof (error as { code?: unknown })?.code === 'string' ? (error as { code: string }).code : 'WRITE_FAILED'
    const message = error instanceof Error ? error.message : String(error)
    const clientMessage = message.split(storageFilePath).join(displayPath)
    const detail = ['Failed to write storage item', code, clientMessage].join(' | ')
    const wrapped = new Error(`Node storage setItem failed.\n${getSetItemContext(key, byteLength)}\nServer: ${detail}`)
    ;(wrapped as { code?: string }).code = code
    return wrapped
}

/**
 * 저장 폴더 `dir` 안에 키마다 파일 하나를 두는 BlobStore 를 만든다.
 * - 파일 이름은 키의 UTF-8 16진수다. 그래서 키가 어떤 문자를 담아도 폴더 밖을 가리킬 수 없다.
 * - 쓰기는 같은 폴더의 임시 파일에 쓰고 이름을 바꾼다. 중간에 죽어도 원래 파일이 그대로거나 새 파일이 완전히 쓰인 상태다.
 * - 같은 키의 쓰기·삭제는 차례로 처리한다.
 */
// 원본: reference/server/node/server.cjs:1229-1364
export function createFileBlobStore(dir: string): BlobStore {
    const root = path.resolve(dir)
    const locks = new Map<string, { mutex: Mutex, users: number }>()
    let ensured: Promise<void> | null = null

    function ensureDir(): Promise<void> {
        // 원본: reference/server/node/server.cjs:54-57 (저장 폴더가 없으면 만든다)
        // 원본에 없음(원본 서버는 바로 쓴다). 쓰다 프로세스가 죽어 남은, 이 저장소가 만든 임시 파일만 첫 쓰기 전에 지운다
        ensured ??= fs.mkdir(root, { recursive: true }).then(async () => {
            const names = await fs.readdir(root)
            await Promise.all(names.filter((n) => tempNameRegex.test(n)).map((n) => fs.rm(path.resolve(root, n), { force: true })))
        })
        ensured.catch(() => { ensured = null })
        return ensured
    }

    function resolveInside(name: string): string {
        // 원본: reference/server/node/server.cjs:1242-1247, 1330-1337
        if (!hexRegex.test(name)) {
            throw new Error('Invaild Path')
        }
        const full = path.resolve(root, name)
        if (!full.startsWith(`${root}${path.sep}`)) {
            throw new Error('Invaild Path')
        }
        return full
    }

    async function withKeyLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
        let entry = locks.get(name)
        if (!entry) {
            entry = { mutex: new Mutex(), users: 0 }
            locks.set(name, entry)
        }
        entry.users += 1
        try {
            return await entry.mutex.runExclusive(fn)
        } finally {
            entry.users -= 1
            if (entry.users === 0) {
                locks.delete(name)
            }
        }
    }

    return {
        // 없으면 null. 크기가 0 인 파일도 null (원본: reference/src/ts/storage/nodeStorage.ts:204-207)
        async get(key) {
            const name = keyToFileName(key)
            const full = resolveInside(name)
            // 쓰기 도중의 읽기가 중간 상태를 보지 않도록 이름 바꾸기만 쓰므로 잠금 없이 읽는다
            let data: Buffer
            try {
                data = await fs.readFile(full)
            } catch (error) {
                if ((error as { code?: string }).code === 'ENOENT') {
                    return null
                }
                throw error
            }
            if (data.length === 0) {
                return null
            }
            return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        },
        async set(key, data) {
            const name = keyToFileName(key)
            const full = resolveInside(name)
            const tempPath = path.resolve(root, name + tempSuffix)
            const displayPath = `.${path.sep}${path.basename(root)}${path.sep}${name}`
            await withKeyLock(name, async () => {
                try {
                    await ensureDir()
                    const handle = await fs.open(tempPath, 'w')
                    try {
                        await handle.writeFile(data)
                        await handle.sync()
                    } finally {
                        await handle.close()
                    }
                    await fs.rename(tempPath, full)
                } catch (error) {
                    await fs.rm(tempPath, { force: true }).catch(() => undefined)
                    throw writeError(error, key, data.byteLength, full, displayPath)
                }
            })
        },
        // 없는 키를 지워도 오류가 아니다(원본의 서버는 없는 파일을 지우면 오류 응답을 낸다)
        async remove(key) {
            const name = keyToFileName(key)
            const full = resolveInside(name)
            await withKeyLock(name, async () => {
                await fs.rm(full, { force: true })
            })
        },
        // 원본: reference/server/node/server.cjs:1293-1308 (폴더의 모든 파일 이름을 키로 되돌린다)
        async keys(prefix) {
            await ensureDir()
            const names = await fs.readdir(root)
            const all = names.filter((n) => storedNameRegex.test(n)).map(fileNameToKey)
            return prefix ? all.filter((k) => k.startsWith(prefix)) : all
        },
    }
}
