// Claude 배치 API 요청. 요청을 올리고, 끝날 때까지 3초마다 상태를 확인해 결과를 스트림 하나로 돌려준다.
import type { requestDataResponse, StreamResponseChunk } from '../types'
import { joinClaudeContents } from './contentText'
import { textifyReadableStream } from '../../../../shared/textifyReadableStream'
import type { AnthropicArg, AnthropicRequestDeps } from './types'

// 원본: reference/src/ts/process/request/anthropic.ts:623-893 (db.claudeBatching && !ollamaCloudAnthropic 일 때)
export async function requestClaudeBatch(
    deps: AnthropicRequestDeps,
    arg: AnthropicArg,
    replacerURL: string,
    headers: {[key:string]:string},
    body: any,
): Promise<requestDataResponse> {
    if(body.stream !== undefined){
        delete body.stream
    }
    const id = deps.ids.uuid()
    const batchRequestUrl = replacerURL + '/batches'
    const batchRequestBody = {
        "requests": [{
            "custom_id": id,
            "params": body,
        }]
    }

    const resp = await deps.http.fetchNative(batchRequestUrl, {
        "body": JSON.stringify(batchRequestBody),
        "method": "POST",
        signal: arg.abortSignal,
        headers: headers,
        interceptor: 'anthropic_batching',
        logFetch: false
    })

    if(resp.status !== 200){
        const responseText = await textifyReadableStream(resp.body as ReadableStream<Uint8Array>)
        deps.fetchLog.addFetchLog({
            body: batchRequestBody,
            headers: headers,
            response: responseText,
            success: false,
            url: batchRequestUrl,
            chatId: arg.chatId,
            status: resp.status
        })
        return {
            type: 'fail',
            result: responseText
        }
    }

    const r = (await resp.json())

    if(!r.id){
        deps.fetchLog.addFetchLog({
            body: batchRequestBody,
            headers: headers,
            response: r,
            success: false,
            url: batchRequestUrl,
            chatId: arg.chatId,
            status: resp.status
        })
        return {
            type: 'fail',
            result: 'No results URL returned from Claude batch request'
        }
    }

    deps.fetchLog.addFetchLog({
        body: batchRequestBody,
        headers: headers,
        response: r,
        success: true,
        url: batchRequestUrl,
        chatId: arg.chatId,
        status: resp.status
    })

    const statusUrl = replacerURL + `/batches/${r.id}`
    const resultsUrl = replacerURL + `/batches/${r.id}/results`
    const cancelUrl = replacerURL + `/batches/${r.id}/cancel`
    const abortSignal = arg.abortSignal

    // Streaming is used in batch API to apply successful response even after abortSignal is fired
    // In order to do otherwise, `request.ts` and `index.svelte.ts` should be edited to bypass abort signal check
    const stream = new ReadableStream<StreamResponseChunk>({
        async start(controller){
            const batchStartTime = deps.clock.now()
            const BATCH_TIMEOUT = 24 * 60 * 60 * 1000 + 600 * 1000 // 24 hours + 10 minutes
            let cancelRequested = false

            while(true){
                try {
                    await deps.sleep(3000)
                    if(abortSignal?.aborted && !cancelRequested){
                        cancelRequested = true
                        try {
                            await deps.http.fetchNative(cancelUrl, {
                                "body": "{}",
                                "method": "POST",
                                "headers": headers,
                                "interceptor": 'anthropic_batching_cancel',
                                logFetch: false
                            })
                        } catch(e) {
                            // ignore cancel request errors
                        }
                    }
                    if(deps.clock.now() - batchStartTime > BATCH_TIMEOUT){
                        controller.error(new Error('Claude batch request timed out after 24 hours'))
                        return
                    }

                    const statusRes = await deps.http.fetchNative(statusUrl, {
                        "method": "GET",
                        "headers": headers,
                        "signal": cancelRequested ? undefined : abortSignal,
                        "interceptor": 'anthropic_batching_status',
                        logFetch: false
                    })

                    if(statusRes.status !== 200){
                        const statusResponseText = await textifyReadableStream(statusRes.body as ReadableStream<Uint8Array>)
                        deps.fetchLog.addFetchLog({
                            body: batchRequestBody,
                            headers: headers,
                            response: statusResponseText,
                            success: false,
                            url: statusUrl,
                            chatId: arg.chatId,
                            status: statusRes.status
                        })
                        controller.error(new Error(statusResponseText))
                        return
                    }

                    const statusData = await statusRes.json()

                    if(statusData.processing_status !== 'ended'){
                        continue
                    }

                    const batchRes = await deps.http.fetchNative(resultsUrl, {
                        "method": "GET",
                        "headers": headers,
                        "signal": cancelRequested ? undefined : abortSignal,
                        "interceptor": 'anthropic_batching_results',
                        logFetch: false
                    })

                    if(batchRes.status !== 200){
                        const resultResponseText = await textifyReadableStream(batchRes.body as ReadableStream<Uint8Array>)
                        deps.fetchLog.addFetchLog({
                            body: batchRequestBody,
                            headers: headers,
                            response: resultResponseText,
                            success: false,
                            url: resultsUrl,
                            chatId: arg.chatId,
                            status: batchRes.status
                        })
                        controller.error(new Error(resultResponseText))
                        return
                    }

                    //since jsonl
                    const batchResultRawText = await batchRes.text()
                    const batchTextData = batchResultRawText.split('\n').filter((v) => v.trim() !== ''). map((v) => {
                        try {
                            return JSON.parse(v)
                        } catch (error) {
                            return null
                        }
                    }).filter((v) => v !== null)

                    for(const batchData of batchTextData){
                        if(batchData?.result?.type === 'succeeded'){
                            const contents = batchData.result.message.content ?? []
                            const resText = joinClaudeContents(contents)

                            controller.enqueue({ "0": resText })
                            deps.fetchLog.addFetchLog({
                                body: batchRequestBody,
                                headers: headers,
                                response: batchData,
                                success: true,
                                url: resultsUrl,
                                chatId: arg.chatId,
                                status: batchRes.status
                            })
                            controller.close()
                            return
                        }
                        if(batchData?.result?.type === 'errored'){
                            const batchError = batchData.result.error

                            const message = batchError?.error?.message ?
                            `${batchError.error.type}: ${batchError.error.message}` :
                            JSON.stringify(batchError)

                            deps.fetchLog.addFetchLog({
                                body: batchRequestBody,
                                headers: headers,
                                response: batchData,
                                success: false,
                                url: resultsUrl,
                                chatId: arg.chatId,
                                status: batchRes.status
                            })
                            controller.error(new Error(message))
                            return
                        }
                        if(batchData?.result?.type === 'canceled'){
                            deps.fetchLog.addFetchLog({
                                body: batchRequestBody,
                                headers: headers,
                                response: batchData,
                                success: false,
                                url: resultsUrl,
                                chatId: arg.chatId,
                                status: batchRes.status
                            })
                            controller.close()
                            return
                        }
                        if(batchData?.result?.type === 'expired'){
                            deps.fetchLog.addFetchLog({
                                body: batchRequestBody,
                                headers: headers,
                                response: batchData,
                                success: false,
                                url: resultsUrl,
                                chatId: arg.chatId,
                                status: batchRes.status
                            })
                            controller.error(new Error('Claude batch request expired'))
                            return
                        }
                    }
                } catch (error) {
                    deps.logger?.error('Error while waiting for Claude batch results:', error)
                }
            }
        }
    })

    return {
        type: 'streaming',
        result: stream
    }
}
