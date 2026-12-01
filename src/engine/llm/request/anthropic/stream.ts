// Claude 스트리밍 응답(SSE)을 글 조각 스트림으로 바꾼다.
import { localeLowerCase } from '../../../../shared/locale'
import type { StreamResponseChunk } from '../types'
import type { AnthropicArg, AnthropicRequestDeps } from './types'

// 원본: reference/src/ts/process/request/anthropic.ts:926-1057 (requestClaudeHTTP 의 스트리밍 응답 처리)
export function streamClaudeResponse(
    deps: AnthropicRequestDeps,
    arg: AnthropicArg,
    res: Response,
): ReadableStream<StreamResponseChunk> {
    let thinking = false

    return new ReadableStream<StreamResponseChunk>({
        async start(controller){
            let text = ''
            let reader = (res.body as ReadableStream<Uint8Array>).getReader()
            let parserData = ''
            const decoder = new TextDecoder()
            const parseEvent = ((e:string) => {
                try {
                    const parsedData = JSON.parse(e)

                    if(parsedData?.type === 'content_block_delta'){
                        if(parsedData?.delta?.type === 'text' || parsedData.delta?.type === 'text_delta'){
                            if(thinking){
                                text += "</Thoughts>\n\n"
                                thinking = false
                            }
                            text += parsedData.delta?.text ?? ''
                        }

                        if(parsedData?.delta?.type === 'thinking' || parsedData.delta?.type === 'thinking_delta'){
                            if(!thinking){
                                text += "<Thoughts>\n"
                                thinking = true
                            }
                            text += parsedData.delta?.thinking ?? ''
                        }

                        if(parsedData?.delta?.type === 'redacted_thinking'){
                            if(!thinking){
                                text += "<Thoughts>\n"
                                thinking = true
                            }
                            text += '\n{{redacted_thinking}}\n'
                        }
                    }

                    if(parsedData?.type === 'error'){
                        const errormsg:string = parsedData?.error?.message
                        if(errormsg && localeLowerCase(errormsg, deps.language()).includes('overload')){
                            // 원본(anthropic.ts:967): 여기서 `db.antiServerOverloads` 를 읽는다. 그런데 이 함수의 `const db`
                            // (anthropic.ts:1061)는 스트리밍 분기가 return 한 뒤에 있어서 끝내 초기화되지 않는다.
                            // 그래서 ReferenceError 가 나고 아래 catch 가 삼킨다. 그 결과 과부하 오류는 재시도도 오류 글 추가도 없이 무시된다.
                            // (같은 분기 안의 재시도 코드는 원본에서도 실행되지 않는다.)
                            throw new ReferenceError("Cannot access 'db' before initialization")
                        }
                        text += "Error:" + parsedData?.error?.message

                    }

                }
                catch (error) {
                }
            })
            let breakWhile = false
            let i = 0;
            let prevText = ''
            while(true){
                try {
                    if(arg?.abortSignal?.aborted || breakWhile){
                        break
                    }
                    const {done, value} = await reader.read()
                    if(done){
                        break
                    }
                    parserData += decoder.decode(value, { stream: true })
                    let parts = parserData.split('\n')
                    for(;i<parts.length-1;i++){
                        prevText = text
                        if(parts?.[i]?.startsWith('data: ')){
                            parseEvent(parts[i].slice(6))
                        }
                    }
                    i--;
                    text = prevText

                    controller.enqueue({
                        "0": text
                    })

                } catch (error) {
                    await deps.sleep(1)
                }
            }
            if(thinking){
                text += "</Thoughts>\n\n"
                controller.enqueue({
                    "0": text
                })
            }
            controller.close()
        },
        cancel(){
        }
    })
}
