import type { MultiModal } from '../../domain/chat'
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import type { InlayReadAsset } from '../contracts/inlay'

export interface MessageInlayDeps {
    // 원본: getInlayAsset (reference/src/ts/process/files/inlays.ts:207)
    getInlayAsset: InlayReadAsset
    // 원본: getModelInfo(DBState.db.aiModel).flags.includes(LLMFlags.hasImageInput)
    modelHasImageInput: boolean
}

export interface MessageInlayResult {
    formatedChat: string
    multimodal: MultiModal[]
}

// 채팅 한 줄(msg)의 인레이 문법을 찾아 본문에서 지우고 AI 요청의 멀티모달 내용으로 바꾼다.
// 원본: reference/src/ts/process/index.svelte.ts:920-978 (인레이를 찾는 부분 920-940, 멀티모달로 바꾸는 부분 942-978)
export async function extractMessageInlays(
    deps: MessageInlayDeps,
    role: string,
    chat: string,
): Promise<MessageInlayResult> {
    let formatedChat = chat
    const inlays: string[] = []
    if (role === 'char') {
        formatedChat = formatedChat.replace(/{{(inlay|inlayed|inlayeddata)::(.+?)}}/g, (
            match: string,
            p1: string,
            p2: string
        ) => {
            if (p2 && p1 === 'inlayeddata') {
                inlays.push(p2)
            }
            return ''
        })
    }
    else {
        const inlayMatch = formatedChat.match(/{{(inlay|inlayed|inlayeddata)::(.+?)}}/g)
        if (inlayMatch) {
            for (const inlay of inlayMatch) {
                inlays.push(inlay)
            }
        }
    }

    const multimodal: MultiModal[] = []
    if (inlays.length > 0) {
        for (const inlay of inlays) {
            const inlayName = inlay.replace('{{inlayed::', '').replace('{{inlay::', '').replace('}}', '').replace('{{inlayeddata::', '')
            const inlayData = await deps.getInlayAsset(inlayName)
            if (inlayData?.type === 'image') {
                if (deps.modelHasImageInput) {
                    multimodal.push({
                        type: 'image',
                        base64: inlayData.data,
                        width: inlayData.width,
                        height: inlayData.height
                    })
                }
                else {
                    // 원본: reference/src/ts/process/index.svelte.ts:957-959 (runImageEmbedding). AGENTS.md 제외 기능(이미지 캡션 모델)이라 지원하지 않는 기능 오류로 끝낸다. 원본은 이 자리에서 알림을 띄우지 않으므로 던지기만 한다.
                    throw new UnsupportedFeatureError('imageCaption', '지원하지 않는 기능: 그림을 받지 못하는 모델에 그림 인레이를 보내면 원본은 브라우저 안 이미지 캡션 모델로 설명 글을 붙입니다. 서버판은 이 모델을 쓸 수 없습니다. 그림 입력을 받는 모델을 고르세요.')
                }
            }
            if (inlayData?.type === 'video' || inlayData?.type === 'audio') {
                if (multimodal.length === 0) {
                    multimodal.push({
                        type: inlayData.type,
                        base64: inlayData.data
                    })
                }
            }
            if (inlayData?.type === 'signature') {
                multimodal.push({
                    type: 'signature',
                    base64: inlayData.data
                })
            }
            formatedChat = formatedChat.replace(inlay, '')
        }
    }

    return { formatedChat, multimodal }
}
