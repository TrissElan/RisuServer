// {{asset_prompt::}} 를 멀티모달 항목으로 바꾼다. 인레이는 deps.extractMessageInlays 가 한다.
import type { MultiModal } from '../../../domain/chat'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1010-1037
// {{asset_prompt::이름}} 을 지우고, 그 이름의 추가 에셋(없고 이름이 icon 이면 캐릭터 그림)을 멀티모달 이미지로 넣는다.
export async function applyAssetPrompts(state: SendChatState, deps: SendChatDeps, formatedChat: string, multimodal: MultiModal[]): Promise<string> {
    const currentChar = state.currentChar
    const assetPromises:Promise<void>[] = []
    formatedChat = formatedChat.replace(/\{\{asset_?prompt::(.+?)\}\}/gmsiu, (match, p1) => {
        const moduleAssets = deps.getModuleAssets()
        const assets = (currentChar.additionalAssets ?? []).concat(moduleAssets)
        const asset = assets.find(v => {
            return v[0] === p1
        })
        if(asset){
            assetPromises.push((async () => {
                const assetDataBuf = await deps.readImage(asset[1])
                multimodal.push({
                    type: "image",
                    base64: `data:image/png;base64,${BrowserBuffer.from(assetDataBuf).toString('base64')}`
                })
            })())
        }
        else if(p1 === 'icon'){
            assetPromises.push((async () => {
                const assetDataBuf = await deps.readImage(currentChar.image ?? '')
                multimodal.push({
                    type: "image",
                    base64: `data:image/png;base64,${BrowserBuffer.from(assetDataBuf).toString('base64')}`
                })
            })())
        }
        return ''
    })
    await Promise.all(assetPromises)
    return formatedChat
}
