import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { PdfTextExtractor } from '../../ports/pdf'

// 원본은 브라우저용 worker 를 쓴다(reference/src/ts/process/dynamicutils/pdf.ts:1-4). Node 에서는 pdfjs-dist 의 legacy 판이 같은 코드를 worker 없이(fake worker) 돌린다.
// 원본이 cMapUrl 을 CDN 주소로 준 자리는 설치된 pdfjs-dist 의 cmaps 폴더로 돌린다(서버가 CDN 에 기대지 않는다).
// 원본: reference/src/ts/process/dynamicutils/pdf.ts:45-65
export function createPdfjsTextExtractor(): PdfTextExtractor {
    let loaded: Promise<{ pdfjs: typeof import('pdfjs-dist/legacy/build/pdf.mjs'), cMapUrl: string }> | null = null

    const load = () => {
        loaded ??= (async () => {
            const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
            const entry = fileURLToPath(import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs'))
            const cMapUrl = path.join(path.dirname(entry), '..', '..', 'cmaps') + path.sep
            return { pdfjs, cMapUrl }
        })()
        return loaded
    }

    return {
        async extractPdfText(pdfBuffer) {
            const { pdfjs, cMapUrl } = await load()
            const loadingTask = pdfjs.getDocument({
                data: pdfBuffer as ArrayBuffer,
                cMapUrl,
                cMapPacked: true,
                verbosity: 0,
            })
            try {
                const pdf = await loadingTask.promise
                const texts: string[] = []

                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i)
                    const content = await page.getTextContent()
                    const items = content.items as { str: string }[]

                    for (const item of items) {
                        texts.push(item.str)
                    }
                }

                return texts
            } finally {
                await loadingTask.destroy()
            }
        },
    }
}
