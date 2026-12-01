import { promises as fs } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createFileBlobStore } from './fileBlobStore'

// 임시 폴더는 프로젝트 안(node_modules/.tmp)에만, 이 테스트 파일 몫으로 하나 만든다
let base = ''
let counter = 0
let dir = ''

beforeAll(async () => {
    base = await fs.mkdtemp(path.resolve(__dirname, '../../../node_modules/.tmp/fileBlobStore-'))
})

beforeEach(() => {
    dir = path.join(base, `case-${++counter}`, 'save')
})

afterAll(async () => {
    await fs.rm(base, { recursive: true, force: true })
})

const bytes = (...n: number[]) => new Uint8Array(n)

// 기대값 근거: 원본 reference/src/ts/storage/nodeStorage.ts:164 (파일 이름 = 키의 UTF-8 16진수),
// reference/server/node/server.cjs:1229-1308 (읽기·목록·지우기), 1330-1337 (폴더 밖 금지)
describe('createFileBlobStore', () => {
    it('저장 폴더가 없으면 처음 쓸 때 만든다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('a', bytes(1))
        expect(await fs.readdir(dir)).toEqual(['61'])
    })

    it('저장하고 그대로 읽는다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('database/database.bin', bytes(1, 2, 3))
        expect(Array.from((await store.get('database/database.bin'))!)).toEqual([1, 2, 3])
    })

    it('파일 이름은 키의 UTF-8 16진수다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('database/database.bin', bytes(9))
        expect(await fs.readdir(dir)).toEqual(['64617461626173652f64617461626173652e62696e'])
        await store.set('가', bytes(9))
        expect(await fs.readdir(dir)).toContain('eab080')
    })

    it('없는 키는 null 이고 크기가 0 인 파일도 null 이다', async () => {
        const store = createFileBlobStore(dir)
        expect(await store.get('none')).toBeNull()
        await store.set('empty', new Uint8Array(0))
        expect(await store.get('empty')).toBeNull()
    })

    it('같은 키에 다시 쓰면 덮어쓴다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('k', bytes(1, 1, 1, 1))
        await store.set('k', bytes(2))
        expect(Array.from((await store.get('k'))!)).toEqual([2])
    })

    it('키 목록은 키로 되돌려 주고 prefix 로 거른다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('assets/a.png', bytes(1))
        await store.set('assets/b.png', bytes(1))
        await store.set('database/database.bin', bytes(1))
        expect((await store.keys()).sort()).toEqual(['assets/a.png', 'assets/b.png', 'database/database.bin'])
        expect((await store.keys('assets/')).sort()).toEqual(['assets/a.png', 'assets/b.png'])
    })

    it('저장 폴더에 있는 16진수가 아닌 파일은 목록에 나오지 않는다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('a', bytes(1))
        await fs.writeFile(path.join(dir, 'readme.txt'), 'x')
        await fs.writeFile(path.join(dir, '61.tmp'), 'x')
        expect(await store.keys()).toEqual(['a'])
    })

    it('저장소를 처음 쓰기 전에 이 저장소가 만든 임시 파일(16진수 짝수 자리 + .tmp)만 지운다', async () => {
        // 원본에 없는 동작이라 기대값은 이 저장소의 임시 파일 이름 규칙(키 이름의 16진수 + .tmp)에서 구한다
        await fs.mkdir(dir, { recursive: true })
        for (const name of ['6b.tmp', 'ab12.tmp', '6b', 'abc.tmp', 'note.txt']) {
            await fs.writeFile(path.join(dir, name), 'x')
        }
        const store = createFileBlobStore(dir)
        expect(await store.keys()).toEqual(['k'])
        expect((await fs.readdir(dir)).sort()).toEqual(['6b', 'abc.tmp', 'note.txt'])
    })

    it('지우면 없어지고, 없는 키를 지워도 오류가 아니다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('k', bytes(1))
        await store.remove('k')
        expect(await store.get('k')).toBeNull()
        await expect(store.remove('k')).resolves.toBeUndefined()
        expect(await store.keys()).toEqual([])
    })

    it('폴더 밖을 가리키는 키도 저장 폴더 안의 파일 하나일 뿐이다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('../outside', bytes(1))
        await store.set('..\\x\\y', bytes(1))
        await store.set('/etc/passwd', bytes(1))
        const names = await fs.readdir(dir)
        expect(names.every((n) => /^[0-9a-f]+$/.test(n))).toBe(true)
        expect(names).toHaveLength(3)
        await expect(fs.stat(path.join(path.dirname(dir), 'outside'))).rejects.toThrow()
        expect((await store.keys()).sort()).toEqual(['../outside', '..\\x\\y', '/etc/passwd'].sort())
    })

    it('빈 키는 거부한다', async () => {
        const store = createFileBlobStore(dir)
        await expect(store.set('', bytes(1))).rejects.toThrow('File path required')
        await expect(store.get('')).rejects.toThrow('File path required')
        await expect(store.remove('')).rejects.toThrow('File path required')
    })

    it('쓰기가 실패해도 원래 파일은 그대로고 임시 파일이 남지 않는다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('k', bytes(7, 7))
        // 이름 바꾸기가 실패하도록 목적지를 폴더로 바꿔 둔다
        const name = '6b'
        await fs.rm(path.join(dir, name))
        await fs.mkdir(path.join(dir, name))
        await expect(store.set('k', bytes(1))).rejects.toThrow(/Node storage setItem failed\.\nKey: k\nSize: 1 bytes\nServer: Failed to write storage item \| /)
        expect((await fs.readdir(dir)).sort()).toEqual([name])
    })

    it('쓰기 오류 문구에 서버의 절대 경로를 드러내지 않는다', async () => {
        const store = createFileBlobStore(dir)
        await store.set('k', bytes(7))
        await fs.rm(path.join(dir, '6b'))
        await fs.mkdir(path.join(dir, '6b'))
        const error = await store.set('k', bytes(1)).catch((e) => e as Error)
        expect((error as Error).message).not.toContain(dir)
    })

    it('같은 키에 겹친 쓰기는 차례로 처리돼 마지막에 요청한 값이 남는다', async () => {
        const store = createFileBlobStore(dir)
        const writes: Promise<void>[] = []
        for (let i = 0; i < 30; i++) {
            writes.push(store.set('k', new Uint8Array(1000).fill(i)))
        }
        await Promise.all(writes)
        const got = (await store.get('k'))!
        expect(got.length).toBe(1000)
        expect(new Set(got)).toEqual(new Set([29]))
        expect(await fs.readdir(dir)).toEqual(['6b'])
    })

    it('다른 키의 쓰기는 서로 막지 않는다', async () => {
        const store = createFileBlobStore(dir)
        await Promise.all(Array.from({ length: 20 }, (_, i) => store.set(`k${i}`, bytes(i))))
        expect((await store.keys()).length).toBe(20)
        for (let i = 0; i < 20; i++) {
            expect(Array.from((await store.get(`k${i}`))!)).toEqual([i])
        }
    })
})
