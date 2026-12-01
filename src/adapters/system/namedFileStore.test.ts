// 이름이 정해진 파일 저장소. 시험 폴더는 node_modules/.tmp/UA4/ 안에만 만들고 끝나면 지운다.
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createNamedFileStore } from './namedFileStore'

const tmpRoot = path.resolve('node_modules/.tmp/UA4/namedFileStore')
const dir = path.join(tmpRoot, 'save')

describe('createNamedFileStore', () => {
    beforeAll(async () => {
        await rm(tmpRoot, { recursive: true, force: true })
        await mkdir(tmpRoot, { recursive: true })
    })
    afterAll(async () => {
        await rm(tmpRoot, { recursive: true, force: true })
    })

    it('허용한 이름을 파일 이름 그대로 읽고 쓰고 지운다', async () => {
        const store = createNamedFileStore(dir, ['__password', '__known_public_key_hashes.json'])
        expect(await store.get('__password')).toBeNull()
        expect(await store.keys()).toEqual([])
        await store.set('__password', new TextEncoder().encode('abc'))
        expect(await readFile(path.join(dir, '__password'), 'utf8')).toBe('abc')
        expect(new TextDecoder().decode((await store.get('__password'))!)).toBe('abc')
        await store.set('__known_public_key_hashes.json', new TextEncoder().encode('[]'))
        expect(await store.keys()).toEqual(['__password', '__known_public_key_hashes.json'])
        expect(await store.keys('__known')).toEqual(['__known_public_key_hashes.json'])
        await store.remove('__password')
        expect(existsSync(path.join(dir, '__password'))).toBe(false)
        await store.remove('__password')
        expect(await store.get('__password')).toBeNull()
    })

    it('크기가 0 인 파일은 없는 것으로 본다', async () => {
        const store = createNamedFileStore(dir, ['__password'])
        await writeFile(path.join(dir, '__password'), '')
        expect(await store.get('__password')).toBeNull()
    })

    it('허용 밖 이름과 경로를 벗어나는 이름은 던진다', async () => {
        const store = createNamedFileStore(dir, ['__password'])
        await expect(store.get('other')).rejects.toThrow('허용하지 않은 파일 이름')
        await expect(store.set('../escape', new Uint8Array([1]))).rejects.toThrow('허용하지 않은 파일 이름')
        await expect(store.remove('..\escape')).rejects.toThrow('허용하지 않은 파일 이름')
        // 허용 목록에 경로가 든 이름을 잘못 넣어도 폴더 밖으로 나가지 않는다
        const bad = createNamedFileStore(dir, ['../escape'])
        await expect(bad.set('../escape', new Uint8Array([1]))).rejects.toThrow('허용하지 않은 파일 이름')
        expect(existsSync(path.join(tmpRoot, 'escape'))).toBe(false)
    })
})
