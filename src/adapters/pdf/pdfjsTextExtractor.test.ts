import { describe, expect, test } from 'vitest'
import { createPdfjsTextExtractor } from './pdfjsTextExtractor'

// 글 조각들로 쪽마다 글을 그린 작은 PDF 를 바이트로 조립한다. pages[i] 는 i 쪽에 그릴 글 조각들이다.
function buildPdf(pages: string[][]): Uint8Array {
    const objects: string[] = []
    // 1: 목록, 2: 쪽 목록, 3: 글꼴, 그 뒤 쪽마다 (쪽, 내용) 두 개
    const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
    objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    pages.forEach((texts, i) => {
        const pageNo = 4 + i * 2
        const stream = 'BT /F1 18 Tf ' + texts.map((t, k) => `1 0 0 1 72 ${700 - k * 40} Tm (${t}) Tj`).join(' ') + ' ET'
        objects[pageNo] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageNo + 1} 0 R >>`
        objects[pageNo + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    })
    let out = '%PDF-1.4\n'
    const offsets: number[] = []
    for (let n = 1; n < objects.length; n++) {
        offsets[n] = out.length
        out += `${n} 0 obj\n${objects[n]}\nendobj\n`
    }
    const xref = out.length
    out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
    for (let n = 1; n < objects.length; n++) out += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`
    out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
    return new TextEncoder().encode(out)
}

describe('createPdfjsTextExtractor', () => {
    const extractor = createPdfjsTextExtractor()

    test('모든 쪽의 글 조각을 쪽 순서대로 모은다(ArrayBuffer)', async () => {
        const bytes = buildPdf([['Hello', 'World'], ['Second page']])
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        expect(await extractor.extractPdfText(buf)).toEqual(['Hello', 'World', 'Second page'])
    })

    test('src/engine/inlay 가 넘기는 문자열(바이트마다 한 글자)도 받는다', async () => {
        const bytes = buildPdf([['Alpha'], ['Beta'], ['Gamma']])
        const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join('')
        expect(await extractor.extractPdfText(binary)).toEqual(['Alpha', 'Beta', 'Gamma'])
    })

    test('글이 없는 쪽은 아무것도 더하지 않는다', async () => {
        const bytes = buildPdf([[], ['Only']])
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        expect(await extractor.extractPdfText(buf)).toEqual(['Only'])
    })

    test('PDF 가 아니면 거절한다', async () => {
        const bytes = new TextEncoder().encode('not a pdf')
        await expect(extractor.extractPdfText(bytes.buffer as ArrayBuffer)).rejects.toThrow()
    })
})
