// 원본에 시험은 없다. 기대값은 원본이 쓰는 Response.text() 의 정해진 동작(UTF-8 해석, 잘못된 바이트는 U+FFFD, 맨 앞 BOM 제거)에서 구한다.
import { describe, expect, it } from 'vitest'
import { textifyReadableStream } from './textifyReadableStream'

function streamOf(chunks: number[][]): ReadableStream<Uint8Array> {
    return new ReadableStream<Uint8Array>({
        start(controller) {
            for (const c of chunks) controller.enqueue(new Uint8Array(c))
            controller.close()
        },
    })
}

describe('textifyReadableStream', () => {
    it('여러 조각으로 나뉜 글을 이어 붙인다', async () => {
        const enc = new TextEncoder()
        const s = streamOf([[...enc.encode('ab')], [...enc.encode('cd')], [...enc.encode('e')]])
        expect(await textifyReadableStream(s)).toBe('abcde')
    })

    it('한 글자의 UTF-8 바이트가 두 조각에 걸쳐도 한 글자로 나온다', async () => {
        // '한' = ED 95 9C
        const s = streamOf([[0xed, 0x95], [0x9c]])
        expect(await textifyReadableStream(s)).toBe('한')
    })

    it('빈 스트림은 빈 글이다', async () => {
        expect(await textifyReadableStream(streamOf([]))).toBe('')
    })

    it('잘못된 바이트(0xFF)는 U+FFFD 가 된다', async () => {
        expect(await textifyReadableStream(streamOf([[0x61, 0xff, 0x62]]))).toBe('a\uFFFDb')
    })

    it('맨 앞 BOM(EF BB BF)은 지워진다', async () => {
        expect(await textifyReadableStream(streamOf([[0xef, 0xbb, 0xbf, 0x61]]))).toBe('a')
    })
})
