// 만든 요청 본문을 Anthropic API(또는 역프록시)로 보내고 응답을 해석한다. 스트리밍, 일반 응답, 도구 호출 반복을 맡는다.
import { localeLowerCase } from '../../../../shared/locale'
import type { requestDataResponse } from '../types'
import { joinClaudeContents } from './contentText'
import { streamClaudeResponse } from './stream'
import { textifyReadableStream } from '../../../../shared/textifyReadableStream'
import type { AnthropicArg, AnthropicRequestDeps, Claude3Chat, Claude3ContentBlock, Claude3ExtendedChat, Claude3ToolResponseBlock } from './types'

// 원본: reference/src/ts/process/request/anthropic.ts:907
export function createRequestClaudeHTTP(deps: AnthropicRequestDeps) {
    // 원본: reference/src/ts/process/request/anthropic.ts:907-1218
    return async function requestClaudeHTTP(replacerURL:string, headers:{[key:string]:string}, body:any, arg:AnthropicArg):Promise<requestDataResponse> {

        if(arg.useStreaming){

            const res = await deps.http.fetchNative(replacerURL, {
                body: JSON.stringify(body),
                headers: headers,
                method: "POST",
                chatId: arg.chatId,
                signal: arg.abortSignal,
                interceptor: 'anthropic_streaming'
            })

            if(res.status !== 200){
                return {
                    type: 'fail',
                    result: await textifyReadableStream(res.body as ReadableStream<Uint8Array>)
                }
            }

            return {
                type: 'streaming',
                result: streamClaudeResponse(deps, arg, res)
            }

        }

        const db = deps.getSettings()
        const res = await deps.http.globalFetch(replacerURL, {
            body: body,
            headers: headers,
            method: "POST",
            chatId: arg.chatId,
            interceptor: 'anthropic_http'
        })

        const isOverload = (text: string | undefined) => {
            return text === undefined ? undefined : localeLowerCase(text, deps.language()).includes('overload')
        }

        if(!res.ok){
            const stringlified = JSON.stringify(res.data)
            return {
                type: 'fail',
                result: stringlified,
                failByServerError: isOverload(stringlified)
            }
        }
        if(res.data.error){
            const stringlified = JSON.stringify(res.data.error)
            return {
                type: 'fail',
                result: stringlified,
                failByServerError: isOverload(stringlified)
            }
        }
        const contents = res?.data?.content
        if(!contents || contents.length === 0){
            return {
                type: 'fail',
                result: JSON.stringify(res.data)
            }
        }

        const hasToolUse = (contents as any[]).some((v) => v.type === 'tool_use')

        if(hasToolUse){

            const messages:Claude3ExtendedChat[] = body.messages
            const response:Claude3Chat = {
                role: 'user',
                content: []
            }

            for(const content of (contents as Claude3ContentBlock[])){
                if(messages[messages.length-1].role !== 'assistant'){
                    messages.push({
                        role: 'assistant',
                        content: []
                    })
                }
                if(typeof messages[messages.length-1].content === 'string'){
                    messages[messages.length-1].content = [{
                        type: 'text',
                        text: messages[messages.length-1].content as string
                    }]
                }

                if(content.type === 'tool_use'){
                    const used = await deps.tools.callTool(content.name, content.input)
                    const r:Claude3ToolResponseBlock = {
                        type: 'tool_result',
                        tool_use_id: content.id,
                        content: used.map((v) => {
                            switch(v.type){
                                case 'text':{
                                    return {
                                        type: 'text',
                                        text: v.text,
                                    }
                                }
                                case 'image':{
                                    return {
                                        type: 'image',
                                        source: {
                                            type: 'base64',
                                            media_type: v.mimeType,
                                            data: v.data
                                        }
                                    }
                                }
                                default:{
                                    return {
                                        type: 'text',
                                        text: `Unsupported tool response type: ${(v as any).type}`
                                    }
                                }
                            }
                        })
                    }
                    response.content.push(r)
                    if(arg.rememberToolUsage){
                        arg.additionalOutput ??= ''
                        arg.additionalOutput += await deps.tools.encodeToolCall({
                            call: {
                                id: content.id,
                                name: content.name,
                                arg: content.input
                            },
                            response: used
                        })
                    }
                }

                (messages[messages.length-1] as Claude3Chat).content.push(content)
            }

            messages.push(response)

            body.messages = messages
            body.stream = false

            return requestClaudeHTTP(replacerURL, headers, body, arg)
        }
        const resText = joinClaudeContents(contents)

        arg.additionalOutput ??= ""
        if(arg.extractJson && db.jsonSchemaEnabled){
            return {
                type: 'success',
                result: arg.additionalOutput + deps.extractJSON(resText, db.jsonSchema)
            }
        }
        return {
            type: 'success',
            result: arg.additionalOutput + resText
        }
    }
}
