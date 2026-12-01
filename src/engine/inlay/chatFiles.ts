import { BrowserBuffer } from '../../shared/browserBuffer'
import { BufferToText } from '../../shared/text'
import type { PdfTextExtractor } from '../../ports/pdf'
import type { Logger } from '../../ports/logger'
import type { InlayFileIndex, InlayFileIndexFactory } from '../contracts/inlay'
import { sendPofile, type PoTranslateDeps, type SendFileArg } from './poTranslate'

// 원본: reference/src/ts/process/files/multisend.ts:180-195
export type PostFileResultAsset = {
    data: string,
    type: 'asset',
}

export type PostFileResultVoid = {
    type: 'void',
}

export type PostFileResultText = {
    data: string,
    type: 'text',
    name: string
}

export type PostFileResult = PostFileResultAsset | PostFileResultVoid | PostFileResultText

export interface ChatFileInput {
    name: string
    data: Uint8Array
}

export interface ChatFileDeps extends PoTranslateDeps {
    // 원본: selectMultipleFile (reference/src/ts/util.ts:71-99). 파일 선택은 연결하는 쪽이 한다. 고르지 않았으면 null.
    selectMultipleFile(ext: string[]): Promise<ChatFileInput[] | null>
    // 원본: postInlayAsset (reference/src/ts/process/files/inlays.ts:35)
    postInlayAsset(img: ChatFileInput): Promise<string | null>
    // 원본: new HypaProcesser() (reference/src/ts/process/files/multisend.ts:126,144,159). addText 와 similaritySearch 를 따로 부른다.
    createFileIndex: InlayFileIndexFactory
    // addText 가 거부될 때 남기는 곳. 원본은 처리되지 않은 거부가 브라우저 콘솔에 찍힌다.
    logger: Pick<Logger, 'error'>
    // 원본: pdfjs-dist 의 getDocument({data}) 뒤 모든 쪽의 getTextContent().items[].str 을 쪽 순서대로 모은 것
    // (reference/src/ts/process/files/multisend.ts:111-125). 연결하는 쪽이 src/adapters/pdf 의 구현을 넘긴다.
    extractPdfText: PdfTextExtractor['extractPdfText']
    // 원본: new DOMParser().parseFromString(xml, 'text/xml').getElementsByTagName('*') 의 각 노드 textContent
    // (reference/src/ts/process/files/multisend.ts:160-166). 문서 순서.
    extractXmlNodeTexts(xml: string): string[]
}

// 원본: reference/src/ts/process/files/multisend.ts:196-225 (파일 고르기 창에 넘기는 확장자 목록)
export const chatFilePickerExts: string[] = [
    //image format
    'jpg',
    'jpeg',
    'png',
    'webp',
    'gif',
    'avif',

    //audio format
    'wav',
    'mp3',
    'ogg',
    'flac',

    //video format
    'mp4',
    'webm',
    'mpeg',
    'avi',

    //other format
    'po',
    // 'pdf',
    'txt'
]

// 원본: reference/src/ts/process/files/multisend.ts:111-178 에서 세 번 되풀이되는 마무리(유사도 검색, 앞 7개, base64)
async function searchAndWrap(deps: ChatFileDeps, index: InlayFileIndex, candidates: string[], query: string): Promise<string> {
    // 원본은 hypa.addText(...) 를 기다리지 않고 바로 similaritySearch 를 부른다(multisend.ts:127,145,167).
    // 그래서 후보 벡터가 저장소에 없으면 처음 호출은 빈 결과가 나오고, 뒤에서 도는 addText 가 벡터를 저장해 두므로 다음 호출부터 채워진다.
    // 원본은 처리되지 않은 거부가 브라우저 콘솔에 찍히지만 Node 에서는 처리되지 않은 거부가 프로세스를 죽이므로 잡아서 로그로 남긴다.
    index.addText(candidates).catch((e) => deps.logger.error(e))
    const result = await index.similaritySearch(query)
    let message = ''
    for (let i = 0; i < result.length; i++) {
        message += "\n" + result[i]
        if (i > 5) {
            break
        }
    }
    return BrowserBuffer.from(`<File>\n${message}\n</File>\n`).toString('base64')
}

// 원본: reference/src/ts/process/files/multisend.ts:111-138
async function sendPDFFile(deps: ChatFileDeps, arg: SendFileArg): Promise<string> {
    const texts = await deps.extractPdfText(arg.file)
    const index = deps.createFileIndex()
    return await searchAndWrap(deps, index, texts, arg.query)
}

// 원본: reference/src/ts/process/files/multisend.ts:140-156
async function sendTxtFile(deps: ChatFileDeps, arg: SendFileArg): Promise<string> {
    const lines = arg.file.split('\n').filter((a) => {
        return a !== ''
    })
    const index = deps.createFileIndex()
    return await searchAndWrap(deps, index, lines, arg.query)
}

// 원본: reference/src/ts/process/files/multisend.ts:158-178
async function sendXMLFile(deps: ChatFileDeps, arg: SendFileArg): Promise<string> {
    // 원본은 new HypaProcesser() 를 XML 해석보다 먼저 만든다(multisend.ts:159).
    const index = deps.createFileIndex()
    const nodeTexts = deps.extractXmlNodeTexts(arg.file)
    return await searchAndWrap(deps, index, nodeTexts, arg.query)
}

// 원본: reference/src/ts/process/files/multisend.ts:196-316
export async function postChatFile(deps: ChatFileDeps, query: string | ChatFileInput): Promise<PostFileResult[] | null> {
    const files = typeof (query) === 'string' ? (await deps.selectMultipleFile(chatFilePickerExts)) : [query]

    if (!files) {
        return null
    }

    const xquery = typeof (query) === 'string' ? query : ''
    const results: PostFileResult[] = []

    for (const file of files) {
        const extention = file.name.split('.').at(-1)

        switch (extention) {
            case 'po': {
                await sendPofile(deps, {
                    file: BufferToText(file.data),
                    query: xquery
                })
                results.push({
                    type: 'void'
                })
                break
            }
            case 'pdf': {
                results.push({
                    type: 'text',
                    data: await sendPDFFile(deps, {
                        file: BufferToText(file.data),
                        query: xquery
                    }),
                    name: file.name
                })
                break
            }
            case 'xml': {
                results.push({
                    type: 'text',
                    data: await sendXMLFile(deps, {
                        file: BufferToText(file.data),
                        query: xquery
                    }),
                    name: file.name
                })
                break
            }

            //image format
            case 'jpg':
            case 'jpeg':
            case 'png':
            case 'webp':
            case 'gif':
            case 'avif':

            //audio format
            case 'wav':
            case 'mp3':
            case 'ogg':
            case 'flac':

            //video format
            case 'mp4':
            case 'webm':
            case 'mpeg':
            case 'avi': {
                const postData = await deps.postInlayAsset(file)
                if (!postData) {
                    continue
                }
                results.push({
                    data: postData,
                    type: 'asset'
                })
                break
            }
            case 'txt': {
                results.push({
                    type: 'text',
                    data: await sendTxtFile(deps, {
                        file: BufferToText(file.data),
                        query: xquery
                    }),
                    name: file.name
                })
                break
            }
        }
    }

    return results
}
