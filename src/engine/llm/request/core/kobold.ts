import { applyAdditionalParameters, applyParameters, getAdditionalParameters } from '../../params/shared'
import type { RequestDeps } from '../deps'
import type { KoboldGenerationInputSchema, RequestDataArgumentExtended, requestDataResponse } from '../types'

export type KoboldDeps = Pick<RequestDeps, 'getSettings' | 'http' | 'prompt'>

// 원본: reference/src/ts/process/request/request.ts:965-1032
export async function requestKobold(deps: KoboldDeps, arg:RequestDataArgumentExtended):Promise<requestDataResponse> {
    const formated = arg.formated
    const db = deps.getSettings()
    const maxTokens = arg.maxTokens
    const abortSignal = arg.abortSignal

    const prompt = deps.prompt.applyChatTemplate(formated)
    const url = new URL(db.koboldURL)
    if(url.pathname.length < 3){
        url.pathname = 'api/v1/generate'
    }

    let body = applyParameters(db, {
        "prompt": prompt,
        max_length: maxTokens,
        max_context_length: db.maxContext,
        n: 1
    }, [
        'temperature',
        'top_p',
        'repetition_penalty',
        'top_k',
        'top_a'
    ], {
        'repetition_penalty': 'rep_pen'
    }, arg.mode!, {
        modelId: arg.aiModel!
    }) as KoboldGenerationInputSchema

    let headers: Record<string, string> = {
        "content-type": "application/json",
    }

    body = applyAdditionalParameters(body, headers, getAdditionalParameters(db, arg.aiModel)) as KoboldGenerationInputSchema

    if(arg.previewBody){
        return {
            type: 'success',
            result: JSON.stringify({
                url: url.toString(),
                body: body,
                headers: headers
            })
        }
    }

    const da = await deps.http.globalFetch(url.toString(), {
        method: "POST",
        body: body,
        headers: headers,
        abortSignal,
        chatId: arg.chatId
    })

    if(!da.ok){
        return {
            type: "fail",
            result: (typeof da.data === 'string') ? da.data : JSON.stringify(da.data),
            noRetry: true
        }
    }

    const data = da.data
    return {
        type: 'success',
        result: data.results[0].text
    }
}
