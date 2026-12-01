// Mistral 형식 모델의 요청: 역할이 번갈아 가도록 채팅을 고쳐 Mistral 주소로 보낸다.
import { applyParameters } from '../../params/shared'
import type { OpenAIChatExtra, OpenAIChatFull, requestDataResponse } from '../types'
import { getLocalNetworkRequestOptions } from './localNetworkOptions'
import type { OpenAIArg, OpenAIRequestDeps, OpenAISettings } from './types'

// 원본: reference/src/ts/process/request/openAI/requests.ts:232-345 (requestOpenAI 의 Mistral 갈래)
export async function requestMistral(
    deps: Pick<OpenAIRequestDeps, 'http' | 'messages'>,
    db: OpenAISettings,
    arg: OpenAIArg,
    formatedChat: OpenAIChatExtra[],
    requestModel: string,
): Promise<requestDataResponse> {
    const reformatedChat: OpenAIChatExtra[] = []

    for (let i = 0; i < formatedChat.length; i++) {
        const chat = formatedChat[i]
        if (i === 0) {
            if (chat.role === 'user' || chat.role === 'system') {
                reformatedChat.push({
                    role: chat.role,
                    content: chat.content
                })
            }
            else {
                reformatedChat.push({
                    role: 'system',
                    content: chat.role + ':' + chat.content
                })
            }
        }
        else {
            const prevChat = reformatedChat[reformatedChat.length - 1]
            if (prevChat?.role === chat.role) {
                // 원본: content 가 글자 목록이면 문자열 덧셈으로 이어 붙는다
                (reformatedChat[reformatedChat.length - 1].content as string) += '\n' + chat.content
                continue
            }
            else if (chat.role === 'system') {
                if (prevChat?.role === 'user') {
                    (reformatedChat[reformatedChat.length - 1].content as string) += '\nSystem:' + chat.content
                }
                else {
                    reformatedChat.push({
                        role: 'user',
                        content: 'System:' + chat.content
                    })
                }
            }
            else if (chat.role === 'function') {
                reformatedChat.push({
                    role: 'user',
                    content: chat.content
                })
            }
            else {
                reformatedChat.push({
                    role: chat.role,
                    content: chat.content
                })
            }
        }
    }

    const requestURL = arg.customURL ?? "https://api.mistral.ai/v1/chat/completions"
    const networkOptions = getLocalNetworkRequestOptions(requestURL, db, false)

    const targs = {
        body: applyParameters(db, {
            model: requestModel,
            messages: reformatedChat,
            safe_prompt: false,
            max_tokens: arg.maxTokens,
        }, ['temperature', 'presence_penalty', 'frequency_penalty', 'top_p'], {}, arg.mode, {
            modelId: arg.modelInfo.id
        }),
        headers: {
            "Authorization": "Bearer " + (arg.key ?? db.mistralKey),
        },
        abortSignal: arg.abortSignal,
        chatId: arg.chatId,
        interceptor: 'mistral',
        networkRoute: networkOptions.networkRoute,
        requestTimeoutMs: networkOptions.requestTimeoutMs
    } as const

    if (arg.previewBody) {
        return {
            type: 'success',
            result: JSON.stringify({
                url: requestURL,
                body: targs.body,
                headers: targs.headers
            })
        }
    }

    const res = await deps.http.globalFetch(requestURL, targs)

    const dat = res.data as any
    if (res.ok) {
        try {
            const msg: OpenAIChatFull = (dat.choices[0].message)
            return {
                type: 'success',
                result: msg.content ?? ''
            }
        } catch (error) {
            return {
                type: 'fail',
                result: (deps.messages.httpError + `${JSON.stringify(dat)}`)
            }
        }
    }
    else {
        if (dat.error && dat.error.message) {
            return {
                type: 'fail',
                result: (deps.messages.httpError + `${dat.error.message}`)
            }
        }
        else {
            return {
                type: 'fail',
                result: (deps.messages.httpError + `${JSON.stringify(res.data)}`)
            }
        }
    }
}
