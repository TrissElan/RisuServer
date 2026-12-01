// 만들어진 주소·본문·머리로 Google 에 요청을 보내고 응답(일반·스트림·도구 호출)을 처리한다.
// 원본: reference/src/ts/process/request/google.ts:584-954 (requestGoogle)
import { LLMFormat } from '../../../../domain/llm'
import type { requestDataResponse } from '../types'
import { mergeTrailingModelTurn, runToolCalls, simplifiedModelTurn } from './toolCalls'
import { textifyReadableStream } from '../../../../shared/textifyReadableStream'
import { getTranStream } from './transformStream'
import { wrapToolStream } from './toolStream'
import type { GeminiChat, GeminiFunctionCall, GeminiPart, GoogleArg, GoogleRequestDeps } from './types'

export type RequestGoogle = (url:string, body:any, headers:{[key:string]:string}, arg:GoogleArg) => Promise<requestDataResponse>

// 원본: reference/src/ts/process/request/google.ts:584-954
export function createRequestGoogle(deps: GoogleRequestDeps): RequestGoogle {

    async function requestGoogle(url:string, body:any, headers:{[key:string]:string}, arg:GoogleArg):Promise<requestDataResponse> {

        const db = deps.getDatabase()

        const fallBackGemini = async (originalError:string):Promise<requestDataResponse> => {
            if(!db.antiServerOverloads){
                return {
                    type: 'fail',
                    result: originalError,
                    failByServerError: true
                }
            }

            if(arg?.abortSignal?.aborted){
                return {
                    type: 'fail',
                    result: originalError,
                    failByServerError: true
                }
            }
            if(arg.modelInfo.format === LLMFormat.VertexAIGemini){
                return {
                    type: 'fail',
                    result: originalError,
                    failByServerError: true
                }
            }

            return requestGoogle(url, body, headers, arg)
        }

        // process the text parts into a single text response
        const processTextResponse = (rDatas: {text: string, thought?: boolean}[]) => {
            if(arg.extractJson && (db.jsonSchemaEnabled || arg.schema)){
                for(let i=0;i<rDatas.length;i++){
                    const extracted = deps.extractJSON(rDatas[i].text, arg.extractJson)
                    rDatas[i].text = extracted
                }
            }
            const thoughtsArr: string[] = []
            const contentArr: string[] = []
            for (const d of rDatas) {
                if (d.thought) {
                    thoughtsArr.push(d.text)
                } else {
                    contentArr.push(d.text)
                }
            }
            const thoughts = thoughtsArr.join('\n\n')
            const content = contentArr.join('\n\n')
            return (thoughts ? `<Thoughts>\n\n${thoughts}\n\n</Thoughts>\n\n` : '') + content
        }

        if((arg.modelInfo.format === LLMFormat.GoogleCloud || arg.modelInfo.format === LLMFormat.VertexAIGemini) && arg.useStreaming){

            if(arg.previewBody){
                return {
                    type: 'success',
                    result: JSON.stringify({
                        url: url,
                        body: body,
                        headers: headers
                    })
                }
            }

            const f = await deps.http.fetchNative(url, {
                headers: headers,
                body: JSON.stringify(body),
                method: 'POST',
                chatId: arg.chatId,
                signal: arg.abortSignal,
                interceptor: 'gemini_base_stream'
            })

            if(f.status !== 200){
                const text = await textifyReadableStream(f.body!)
                if(text.includes('RESOURCE_EXHAUSTED')){
                    return fallBackGemini(text)
                }
                return {
                    type: 'fail',
                    result: text
                }
            }

            const transtream = getTranStream(deps, {
                modelInfo: arg.modelInfo,
                saveSignature: arg.saveSignatures ?? false
            })

            // 원본은 pipeTo 의 결과를 기다리지 않았다. 처리하지 않은 reject 를 막으려고 오류만 삼킨다(오류는 readable 쪽으로 전해진다).
            f.body!.pipeTo(transtream.writable).catch(() => {})

            return {
                type: 'streaming',
                result: wrapToolStream(deps, transtream.readable, body, headers, url, arg)
            }
        }

        const res = await deps.http.fetchNative(url, {
            headers: headers,
            body: JSON.stringify(body),
            method: 'POST',
            chatId: arg.chatId,
            signal: arg.abortSignal,
            interceptor: 'gemini_base'
        })


        if(!res.ok){
            const data = await res.text()
            const text = JSON.stringify(data)
            if(text.includes('RESOURCE_EXHAUSTED')){
                return fallBackGemini(text)
            }
            return {
                type: 'fail',
                result: `${text} (status: ${res.status})`
            }
        }

        let rDatas:{text: string, thought?: boolean}[] = []
        const processDataItem = async (data:any):Promise<GeminiPart[]> => {
            const parts = data?.candidates?.[0]?.content?.parts as GeminiPart[]

            if(parts){

                for(let i=0;i<parts.length;i++){
                    const part = parts[i]

                    if(part.text){
                        rDatas.push({
                            text: part.text,
                            thought: part.thought
                        })
                    }

                    if(part.thoughtSignature && arg.saveSignatures){
                        const sigId = deps.ids.uuid()
                        await deps.inlay.saveInlayedSignature(sigId, {
                            source: arg.modelInfo.internalID || arg.modelInfo.id,
                            sourceFormat: arg.modelInfo.format,
                            signatures: [{
                                type: 'text',
                                content: part.text as string,
                            }]
                        })
                        rDatas[rDatas.length - 1].text = `{{inlayeddata::${sigId}}}\n\n` + rDatas[rDatas.length - 1].text
                    }

                    if(part.inlineData){
                        const id = deps.ids.uuid()

                        if(part.inlineData.mimeType.startsWith('image/')){

                            // 원본은 브라우저의 Image 로 그림을 읽어 저장했다. 그릴 수 없는 그림이면 reject 되어 오류로 끝난다.
                            await deps.inlay.writeInlayImage(`data:${part.inlineData.mimeType};base64,${part.inlineData.data}`, {
                                id: id
                            })
                            rDatas.push({
                                text: `{{inlayeddata::${id}}}`
                            })
                        }
                        else{
                            const id = deps.ids.uuid()
                            await deps.inlay.setInlayAsset(id, {
                                name: 'gemini-audio',
                                type: 'audio',
                                data: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
                                height: 0,
                                width: 0,
                                ext: part.inlineData.mimeType.split('/')[1],
                            })
                        }
                    }

                }
            }

            if(data?.usageMetadata){

                for (const interceptor of deps.bodyInterceptors()) {
                    try {
                        await interceptor.callback({
                            usageMetadata: data.usageMetadata,
                            modelStatus: data.modelStatus,
                            promptFeedback: data.promptFeedback
                        }, 'meta_gemini')
                    }
                    catch (e) {
                        deps.logger?.error(e)
                    }
                }
            }
            return parts
        }

        // traverse responded data if it contains multipart contents
        let parts:GeminiPart[] = []
        const resData = await res.json()
        if(Array.isArray(resData)){
            for(const data of resData){
                const p = await processDataItem(data)
                parts = parts.concat(p)
            }
        }
        else{
            const p = await processDataItem(resData)
            parts = parts.concat(p)
        }
        parts = parts.filter((p) => p)

        const calls: GeminiFunctionCall[] = []
        for (const p of parts) {
            if (p?.functionCall) {
                calls.push(p.functionCall as GeminiFunctionCall)
            }
        }

        // If there are function calls, handle calls and send next request
        if(calls.length > 0){
            const chat = body.contents as GeminiChat[]

            // Add the model response part to the request content (only function calls if simplifiedToolUse is enabled)
            if(db.simplifiedToolUse){
                chat.push(simplifiedModelTurn(calls))
            }
            // Add the model response part to the request content (text response and function calls)
            else{
                chat.push({
                    role: 'model',
                    parts: parts.filter((p) => !p.thought)
                })
            }
            // If the last part is a model response, merge it with the previous model response
            mergeTrailingModelTurn(chat)

            const { parts: functionParts, callCodes } = await runToolCalls(calls, arg, deps)

            // Add the user response part to the request content (function responses)
            chat.push({
                parts: functionParts
            })

            body.contents = chat

            // Send the next request recursively
            let resRec
            let attempt = 0
            do {
                attempt++
                resRec = await requestGoogle(url, body, headers, arg)

                if (resRec.type != 'fail') {
                    break
                }
            } while (attempt <= db.requestRetrys) // Retry up to db.requestRetrys times

            // Does not include the text response if simplifiedToolUse is enabled
            const result = (db.simplifiedToolUse ? '' : processTextResponse(rDatas) + '\n\n') + callCodes.join('\n\n')

            // If the next request fails, only the responses so far are returned
            if(resRec.type === 'fail'){
                deps.userDialog.alertError(`Failed to fetch model response after tool execution`)
                return {
                    type: 'success',
                    result: result
                }
            } else if(resRec.type === 'success'){
                return {
                    type: 'success',
                    result: result + '\n\n' + resRec.result
                }
            }

            return resRec
        }

        const result = processTextResponse(rDatas)

        // fail if the result is empty
        if(!result) {
            return {
                type: 'fail',
                result: `Got empty response: ${JSON.stringify(resData)}`
            }
        }

        return {
            type: 'success',
            result: result
        }
    }

    return requestGoogle
}
