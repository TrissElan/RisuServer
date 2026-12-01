import { safeStructuredClone } from '../../../shared/clone'
import type { OpenAIChat } from '../../../domain/chat'
import type { character } from '../../../domain/character'
import { createRequestChatDataMain } from './core/chatDataMain'
import type { RequestDeps } from './deps'
import type { ModelModeExtended, RequestChatData, requestDataArgument, requestDataResponse } from './types'

// 원본: reference/src/ts/process/request/request.ts:205-346
// 원본은 설정과 "지금 선택된 캐릭터·채팅", 플러그인 저장소를 전역에서 읽었다. 여기서는 deps 로 받는다.
export function createRequestChatData(deps: RequestDeps): RequestChatData {
    const requestChatDataMain = createRequestChatDataMain(deps)

    return async function requestChatData(arg:requestDataArgument, model:ModelModeExtended, abortSignal:AbortSignal|null=null):Promise<requestDataResponse> {
        const db = deps.getSettings()
        const fallBackModels:string[] = safeStructuredClone((db?.fallbackModels as Record<string, string[]> | undefined)?.[model] ?? [])
        const tools = arg.tools ?? (await deps.getTools())
        fallBackModels.push('')
        let da:requestDataResponse | undefined

        if(arg.escape){
            arg.useStreaming = false
            deps.logger?.warn('Escape is enabled, disabling streaming')
        }

        const originalFormated = safeStructuredClone(arg.formated).map((m:OpenAIChat) => {
            m.content = deps.risuUnescape(m.content)
            return m
        })

        for(let fallbackIndex=0;fallbackIndex<fallBackModels.length;fallbackIndex++){
            let trys = 0
            arg.formated = safeStructuredClone(originalFormated)

            if(fallbackIndex !== 0 && !fallBackModels[fallbackIndex]){
                continue
            }

            while(true){

                if(abortSignal?.aborted){
                    return {
                        type: 'fail',
                        result: 'Aborted'
                    }
                }

                for(const replacer of deps.plugins.replacersBeforeRequest()){
                    arg.formated = await replacer(arg.formated, model)
                }

                try{
                    const currentChar = deps.selection.getCurrentCharacter()
                    if(currentChar?.type !== 'group'){
                        const d = await deps.runTrigger(currentChar as character, 'request', {
                            chat: deps.selection.getCurrentChat(),
                            displayMode: true,
                            displayData: JSON.stringify(arg.formated)
                        })

                        const got = JSON.parse(d!.displayData!)
                        if(!got || !Array.isArray(got)){
                            throw new Error('Invalid return')
                        }
                        arg.formated = got
                    }
                }
                catch(e){
                    deps.logger?.error(e)
                }


                da = await requestChatDataMain({
                    ...arg,
                    staticModel: fallBackModels[fallbackIndex],
                    tools: tools,
                }, model, abortSignal)

                if(abortSignal?.aborted){
                    return {
                        type: 'fail',
                        result: 'Aborted'
                    }
                }

                if(da.type === 'success' && arg.escape){
                    da.result = deps.risuEscape(da.result)
                }

                if(da.type === 'success'){
                    for(const replacer of deps.plugins.replacersAfterRequest()){
                        da.result = await replacer(da.result, model)
                    }
                }

                if(da.type === 'success' && db.banCharacterset?.length > 0){
                    let failed = false
                    for(const set of db.banCharacterset){
                        const checkRegex = new RegExp(`\\p{Script=${set}}`, 'gu')

                        if(checkRegex.test(da.result)){
                            trys += 1
                            failed = true
                            break
                        }
                    }

                    if(failed){
                        continue
                    }
                }

                if(da.type === 'success' && fallbackIndex !== fallBackModels.length-1 && db.fallbackWhenBlankResponse){
                    if(da.result.trim() === ''){
                        break
                    }
                }

                if(da.type !== 'fail' || da.noRetry){
                    const usedModel = fallBackModels[fallbackIndex] || da.model
                    return usedModel ? {
                        ...da,
                        model: usedModel
                    } : da
                }

                if(da.failByServerError){
                    await deps.sleep(1000)
                    if(db.antiServerOverloads){
                        trys -= 0.5 // reduce trys by 0.5, so that it will retry twice as much
                    }
                }

                trys += 1
                if(trys > db.requestRetrys){
                    const isPluginModel = da.model === 'custom' || da.model?.startsWith('pluginmodel:::')
                    if(fallbackIndex === fallBackModels.length-1 || isPluginModel){
                        return da
                    }
                    break
                }
            }
        }


        return da ?? {
            type: 'fail',
            result: "All models failed"
        }
    }
}
