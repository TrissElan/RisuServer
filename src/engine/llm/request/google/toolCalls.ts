// 모델이 부른 도구를 실행하고, 다음 요청에 붙일 functionResponse 를 만든다.
// 원본: reference/src/ts/process/request/google.ts:835-898 (requestGoogle)과 1150-1209 (wrapToolStream)에 같은 코드가 두 벌 있었다.
import type { RPCToolCallTextContent } from '../../../contracts/tools'
import type { GeminiChat, GeminiFunctionCall, GeminiPart, GoogleArg, GoogleRequestDeps } from './types'

// 원본: reference/src/ts/process/request/google.ts:829-833, 1145-1149
// If the last part is a model response, merge it with the previous model response
export function mergeTrailingModelTurn(chat: GeminiChat[]) {
    if(chat[chat.length - 2]?.role === 'model') {
        chat[chat.length - 2].parts = chat[chat.length - 2].parts.concat(chat[chat.length - 1].parts)
        chat.pop()
    }
}

// 원본: reference/src/ts/process/request/google.ts:808-821, 1112-1125
// simplifiedToolUse 일 때 모델 응답에는 functionCall 만 넣는다.
export function simplifiedModelTurn(calls: GeminiFunctionCall[]): GeminiChat {
    return {
        role: 'model',
        parts: calls.map((call) => {
            return {
                functionCall: {
                    name: call.name,
                    args: call.args
                }
            } as GeminiPart
        })
    }
}

// 원본: reference/src/ts/process/request/google.ts:835-898 (parts 는 원본의 functionParts)
export async function runToolCalls(calls: GeminiFunctionCall[], arg: GoogleArg, deps: GoogleRequestDeps): Promise<{
    parts: GeminiPart[]
    callCodes: string[]
}> {
    const functionParts: GeminiPart[] = []
    const callCodes: string[] = []
    const tools = arg?.tools ?? []

    // Handle tool calls
    for(const call of calls){
        const functionName = call.name
        const functionArgs = call.args

        const tool = tools.find((t) => t.name === functionName)
        if(tool){
            const result = (await deps.tools.callTool(tool.name, functionArgs)).filter((r): r is RPCToolCallTextContent => {
                return r.type === 'text'
            })
            if(result.length === 0){
                functionParts.push({
                    functionResponse: {
                        name: call.name,
                        response: 'No response from tool.'
                    }
                })
            }

            // Store the encoded tool call history for later use
            if(arg.rememberToolUsage){
                callCodes.push(await deps.tools.encodeToolCall({
                    call: {
                        id: call.id as string,
                        name: call.name,
                        arg: call.args
                    },
                    response: result
                }))
            }

            for(let i=0;i<result.length;i++){
                let response:any = result[i].text
                try {
                    //try json parse
                    response = {
                        data: JSON.parse(response)
                    }
                } catch (error) {
                    response = {
                        data: response
                    }
                }
                functionParts.push({
                    functionResponse: {
                        name: call.name,
                        response
                    }
                })
            }
        }
        else{
            functionParts.push({
                functionResponse: {
                    name: call.name,
                    response: `Tool ${call.name} not found.`
                }
            })
        }
    }

    return { parts: functionParts, callCodes }
}
