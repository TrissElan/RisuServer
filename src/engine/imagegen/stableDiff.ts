import type { character } from '../../domain/character'
import type { OpenAIChat } from '../../domain/chat'
import { generateAIImage } from './generateAIImage'
import type { RequestChatData } from '../contracts/llmRequest'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:12-62 (stableDiff)
// 채팅 글(prompt)에서 AI(부 모델)로 그림 프롬프트를 뽑고, 캐릭터의 newGenData.prompt 의 {{slot}} 자리에 넣어 그림을 만든다.
export async function stableDiff(ctx: ImageGenContext, requestChat: RequestChatData, currentChar: character, prompt: string): Promise<string | false> {
    if (ctx.db.sdProvider === '') {
        ctx.dialog.alertError("Stable diffusion is not set in settings.")
        return false
    }

    const promptItem = `Chat:\n${prompt}`

    const promptbody: OpenAIChat[] = [
        {
            role: 'system',
            content: currentChar.newGenData!.instructions
        },
        {
            role: 'user',
            content: promptItem
        },
    ]

    const rq = await requestChat({
        formated: promptbody,
        currentChar: currentChar,
        temperature: 0.2,
        maxTokens: 300,
        bias: {},
        useStreaming: false,
        noMultiGen: true
    }, 'submodel')

    if (rq.type === 'fail') {
        ctx.dialog.alertError(rq.result)
        return false
    }
    if (rq.type === 'streaming' || rq.type === 'multiline') {
        ctx.dialog.alertError('Unexpected response type')
        return false
    }

    const r = rq.result.replace(/<Thoughts>[\s\S]*?<\/Thoughts>/g, '').trim()

    const genPrompt = currentChar.newGenData!.prompt.replaceAll('{{slot}}', r)
    const neg = currentChar.newGenData!.negative

    return await generateAIImage(ctx, genPrompt, currentChar, neg, '')
}
