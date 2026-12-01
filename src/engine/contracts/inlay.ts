// 인레이(채팅 본문에 끼워 넣는 그림·소리·영상·서명)를 다른 영역이 저장하고 읽을 때 쓰는 모양.
// 구현은 src/engine/inlay 에 있고, 연결하는 쪽이 그 함수를 이 타입으로 넘긴다.
import type { MultiModal } from '../../domain/chat'
import type { LLMFormat } from '../../domain/llm'

// 원본의 Blob 대신 쓰는 바이트 덩어리. type 은 Blob.type(MIME)이다.
export interface InlayBlob {
    data: Uint8Array
    type: string
}

// 원본: reference/src/ts/process/files/inlays.ts:8-16
// data 가 null 인 경우: 원본 writeInlayImage 는 가로나 세로가 0이면 canvas.toBlob 이 null 을 줘서 null 을 저장한다(inlays.ts:110, 117).
export interface InlayAsset {
    data: string | InlayBlob | null
    /** File extension */
    ext: string
    height?: number
    name: string
    type: 'image' | 'video' | 'audio' | 'signature'
    width?: number
}

// 원본: reference/src/ts/process/files/inlays.ts:161-168
export interface InlaySignature {
    signatures: {
        type: 'function' | 'text'
        content: string
    }[]
    sourceFormat: LLMFormat
    source: string
}

// 원본: reference/src/ts/process/files/inlays.ts:83 (writeInlayImage 의 arg)
export interface InlayWriteArg {
    name?: string
    ext?: string
    id?: string
}

// 원본: reference/src/ts/process/files/inlays.ts:207-221 (getInlayAsset). data 는 base64 data URI.
export type InlayAssetDataUri = Omit<InlayAsset, 'data'> & { data: string }

// 원본: reference/src/ts/process/files/inlays.ts:207-221
export type InlayReadAsset = (id: string) => Promise<InlayAssetDataUri | null>

// 원본: reference/src/ts/process/files/inlays.ts:224-240 (getInlayAssetBlob)
export type InlayReadAssetBlob = (id: string) => Promise<(Omit<InlayAsset, 'data'> & { data: InlayBlob | null }) | null>

// 원본: reference/src/ts/process/files/inlays.ts:251-253
export type InlayWriteAsset = (id: string, asset: InlayAsset) => Promise<void>

// 원본: reference/src/ts/process/files/inlays.ts:83-125 에 그림을 data URI 로 넣던 자리(img.src = ...; writeInlayImage(img)).
// 데이터 URI 가 아니거나 그릴 수 없는 그림이면 reject 한다(AGENTS.md '고치는 원본 결함').
export type InlayWriteFromSource = (src: string, arg?: InlayWriteArg) => Promise<string>

// 원본: reference/src/ts/process/files/inlays.ts:83-125 에 Blob 으로 감싼 바이트를 넣던 자리. 인레이 id 를 돌려준다.
export type InlayWriteFromBytes = (data: Uint8Array, arg?: InlayWriteArg) => Promise<string>

// 원본: reference/src/ts/process/files/inlays.ts:127-146
export type InlayCreateFromData = (data: Uint8Array | string, name?: string) => Promise<string>

// 원본: reference/src/ts/process/files/inlays.ts:170-178
export type InlaySaveSignature = (sigid: string, signature: InlaySignature) => Promise<string>

// 원본: reference/src/ts/process/memory/hypamemory.ts:38-58, 157-201 (new HypaProcesser() 뒤의 addText, similaritySearch)
// 원본 multisend.ts:127,145,167 은 addText 를 기다리지 않고 바로 similaritySearch 를 부른다. 그 순서를 낼 수 있게 두 단계를 따로 받는다.
export interface InlayFileIndex {
    addText(texts: string[]): Promise<void>
    similaritySearch(query: string): Promise<string[]>
}

// 원본: new HypaProcesser() (모델은 'auto': 설정의 hypaModel)
export type InlayFileIndexFactory = () => InlayFileIndex

// 원본: reference/src/ts/process/index.svelte.ts:920-978 (메시지 한 개의 인레이를 찾아 지우고 멀티모달로 바꾼다)
// 실제 구현: src/engine/inlay/messageInlays.ts 의 extractMessageInlays(deps, role, chat). 그림을 받지 못하는 모델에 그림 인레이가 오면 UnsupportedFeatureError('imageCaption') 를 던진다.
export type ExtractMessageInlays = (
    deps: { getInlayAsset: InlayReadAsset, modelHasImageInput: boolean },
    role: string,
    chat: string,
) => Promise<{ formatedChat: string, multimodal: MultiModal[] }>
