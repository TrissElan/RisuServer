// PDF 에서 글을 뽑는 곳(구현 없음). 구현은 src/adapters/pdf.
export interface PdfTextExtractor {
    // 원본: reference/src/ts/process/dynamicutils/pdf.ts:45-65 (extractPdfText)
    // 모든 쪽의 글 조각(getTextContent().items[].str)을 쪽 순서대로 모아 돌려준다.
    // 원본은 ArrayBuffer 를 받는다. src/engine/inlay 는 원본 multisend.ts:111-125 처럼 문자열을 pdfjs 에 그대로 넘기므로 문자열도 받는다.
    extractPdfText(pdfBuffer: ArrayBuffer | string): Promise<string[]>
}
