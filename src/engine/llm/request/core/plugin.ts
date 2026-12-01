import { applyParameters } from '../../params/shared'
import type { PluginV2ProviderArgument, RequestDeps } from '../deps'
import type { RequestDataArgumentExtended, requestDataResponse, StreamResponseChunk } from '../types'

export type PluginDeps = Pick<RequestDeps, 'getSettings' | 'plugins' | 'messages' | 'logger'>

// 원본: reference/src/ts/process/request/request.ts:863-948
export async function requestPlugin(deps: PluginDeps, arg:RequestDataArgumentExtended):Promise<requestDataResponse> {
    const db = deps.getSettings()
    const isV3Model = arg.aiModel!.startsWith('pluginmodel:::')
    const responseModel = isV3Model ? arg.aiModel : 'custom'
    try {
        const formated = arg.formated
        const maxTokens = arg.maxTokens
        const bias = arg.biasString
        const model = isV3Model ? arg.aiModel!.replace('pluginmodel:::', '') : db.currentPluginProvider
        const v2Function = deps.plugins.getProvider(model)

        if(arg.previewBody){
            return {
                type: 'success',
                result: JSON.stringify({
                    error: "Plugin is not supported in preview mode"
                })
            }
        }

        const d = v2Function ? (await v2Function(applyParameters(db, {
            prompt_chat: formated,
            mode: arg.mode,
            bias: [],
            max_tokens: maxTokens,
        }, [
            'frequency_penalty','min_p','presence_penalty','repetition_penalty','top_k','top_p','temperature'
        ], {}, arg.mode!, {
            modelId: arg.aiModel!
        }) as any as PluginV2ProviderArgument, arg.abortSignal)) : await deps.plugins.pluginProcess({
            bias: bias!,
            prompt_chat: formated,
            temperature: (db.temperature / 100),
            max_tokens: maxTokens!,
            presence_penalty: (db.PresensePenalty / 100),
            frequency_penalty: (db.frequencyPenalty / 100)
        })

        if(!d){
            return {
                type: 'fail',
                result: (deps.messages.unknownModel),
                model: responseModel
            }
        }
        else if(!d.success){
            return {
                type: 'fail',
                result: d.content instanceof ReadableStream ? await (new Response(d.content)).text() : d.content,
                model: responseModel
            }
        }
        else if(d.content instanceof ReadableStream){

            let fullText = ''
            const piper = new TransformStream<string, StreamResponseChunk>(  {
                transform(chunk, control) {
                    fullText += chunk
                    control.enqueue({
                        "0": fullText
                    })
                }
            })

            return {
                type: 'streaming',
                result: d.content.pipeThrough(piper),
                model: responseModel
            }
        }
        else{
            return {
                type: 'success',
                result: d.content ?? '',
                model: responseModel
            }
        }
    } catch (error) {
        deps.logger?.error(error)
        return {
            type: 'fail',
            result: `Plugin Error from ${db.currentPluginProvider}: ` + JSON.stringify(error),
            model: responseModel
        }
    }
}
