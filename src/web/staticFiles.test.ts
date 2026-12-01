import { promises as fs } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mimeTypeFor, resolveStaticFile, statStaticFile } from './staticFiles'
import { TMP_ROOT } from './web.testkit'

const root = path.join(TMP_ROOT, `static-${process.pid}`)
const pub = path.join(root, 'pub')

beforeAll(async () => {
    await fs.mkdir(path.join(pub, 'dir'), { recursive: true })
    await fs.writeFile(path.join(pub, 'a.txt'), 'A')
    await fs.writeFile(path.join(pub, 'dir', 'b.png'), 'B')
    await fs.writeFile(path.join(pub, '한글 이름.txt'), 'K')
    await fs.writeFile(path.join(root, 'outside.txt'), 'O')
    try {
        // 폴더 밖을 가리키는 링크(만들 권한이 없는 환경에서는 건너뛴다)
        await fs.symlink(path.join(root, 'outside.txt'), path.join(pub, 'link.txt'), 'file')
    } catch {
        /* 링크를 못 만들면 그 시험만 건너뛴다 */
    }
})

afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true })
})

describe('정적 파일 경로 풀기', () => {
    it('폴더 안의 파일을 찾는다(퍼센트 인코딩 포함)', async () => {
        expect((await resolveStaticFile(pub, '/a.txt'))?.size).toBe(1)
        expect((await resolveStaticFile(pub, 'a.txt'))?.size).toBe(1)
        expect((await resolveStaticFile(pub, '/dir/b.png'))?.size).toBe(1)
        expect((await resolveStaticFile(pub, `/${encodeURIComponent('한글 이름.txt')}`))?.size).toBe(1)
        expect((await resolveStaticFile(pub, '/dir//b.png'))?.size).toBe(1)
    })

    it('밖을 가리키거나 파일이 아니면 null', async () => {
        for (const bad of ['', '/', '/dir', '/dir/', '/nope', '/..', '/../outside.txt', '/dir/../../outside.txt', '/%2e%2e/outside.txt', '/%2E%2E%2Foutside.txt',
            '/..%2foutside.txt', '/dir/%2e%2e/%2e%2e/outside.txt', '/a.txt%00', '/a.txt\0', '/dir\\..\\..\\outside.txt', '/..%5coutside.txt', '/C:/x', '/a.txt:stream', '/%', '/%E0%A4%A', '/./a.txt']) {
            expect(await resolveStaticFile(pub, bad), bad).toBeNull()
        }
    })

    it('링크가 폴더 밖 파일을 가리키면 거절한다', async () => {
        const linked = await fs.lstat(path.join(pub, 'link.txt')).then(() => true, () => false)
        if (!linked) {
            return
        }
        expect(await resolveStaticFile(pub, '/link.txt')).toBeNull()
    })

    it('경로가 정해진 파일 하나의 정보를 읽는다', async () => {
        expect((await statStaticFile(path.join(pub, 'a.txt')))?.size).toBe(1)
        expect(await statStaticFile(path.join(pub, 'dir'))).toBeNull()
        expect(await statStaticFile(path.join(pub, 'none'))).toBeNull()
    })
})

describe('형식', () => {
    it('확장자로 정하고 모르면 octet-stream', () => {
        expect(mimeTypeFor('a.PNG')).toBe('image/png')
        expect(mimeTypeFor('x.js')).toBe('text/javascript; charset=utf-8')
        expect(mimeTypeFor('x.css')).toBe('text/css; charset=utf-8')
        expect(mimeTypeFor('x.webp')).toBe('image/webp')
        expect(mimeTypeFor('x.avif')).toBe('image/avif')
        expect(mimeTypeFor('x.unknown')).toBe('application/octet-stream')
        expect(mimeTypeFor('noext')).toBe('application/octet-stream')
    })
})
