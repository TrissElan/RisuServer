import type { character } from '../../domain/character'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:487-586 (sdProvider === 'comfy' 또는 'comfyui')
// 'comfy' 는 예전 방식(노드 번호와 입력 이름을 지정), 'comfyui' 는 모든 노드의 글자에서 {{risu_prompt}}, {{risu_neg}} 를 바꾼다.
export async function generateComfy(ctx: ImageGenContext, genPrompt: string, currentChar: character, neg: string, returnSdData: string): Promise<string | false> {
    const db = ctx.db
    const legacy = db.sdProvider === 'comfy' // Legacy Comfy mode
    const { workflow, posNodeID, posInputName, negNodeID, negInputName } = db.comfyConfig
    const baseUrl = new URL(db.comfyUiUrl)

    const createUrl = (pathname: string, params: Record<string, string> = {}) => {
        const url = db.comfyUiUrl.endsWith('/api') ? new URL(`${db.comfyUiUrl}${pathname}`) : new URL(pathname, baseUrl)
        url.search = new URLSearchParams(params).toString()
        return url.toString()
    }

    const fetchWrapper = async (url: string, options = {}) => {
        const response = await ctx.http.globalFetch(url, options)
        if (!response.ok) {
            throw new Error(JSON.stringify(response.data))
        }
        return response.data
    }

    try {
        const prompt = JSON.parse(workflow)
        if (legacy) {
            prompt[posNodeID].inputs[posInputName] = genPrompt
            prompt[negNodeID].inputs[negInputName] = neg
        }
        else {
            //search all nodes for the prompt and negative prompt
            const keys = Object.keys(prompt)
            for (let i = 0; i < keys.length; i++) {
                const node = prompt[keys[i]]
                const inputKeys = Object.keys(node.inputs)
                for (let j = 0; j < inputKeys.length; j++) {
                    let input = node.inputs[inputKeys[j]]
                    if (typeof input === 'string') {
                        input = input.replaceAll('{{risu_prompt}}', genPrompt)
                        input = input.replaceAll('{{risu_neg}}', neg)
                    }

                    if (inputKeys[j] === 'seed' && typeof input === 'number') {
                        input = Math.floor(ctx.random.random() * 1000000000)
                    }

                    node.inputs[inputKeys[j]] = input
                }
            }
        }

        const { prompt_id: id } = await fetchWrapper(createUrl('/prompt'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: { 'prompt': prompt }
        })

        let item

        const startTime = ctx.clock.now()
        const timeout = db.comfyConfig.timeout * 1000
        while (!(item = (await (await ctx.http.fetchNative(createUrl('/history'), {
            headers: { 'Content-Type': 'application/json' },
            method: 'GET'
        })).json())[id])) {
            if (ctx.clock.now() - startTime >= timeout) {
                ctx.dialog.alertError("Error: Image generation took longer than expected.")
                return false
            }
            await ctx.sleep(1000)
        } // Check history until the generation is complete.
        const genImgInfo = Object.values(item.outputs).flatMap((output: any) => output.images)[0] as any

        const imgResponse = await ctx.http.fetchNative(createUrl('/view', {
            filename: genImgInfo.filename,
            subfolder: genImgInfo.subfolder,
            type: genImgInfo.type
        }), {
            headers: { 'Content-Type': 'application/json' },
            method: 'GET'
        })
        const img64 = BrowserBuffer.from(await imgResponse.arrayBuffer()).toString('base64')

        if (returnSdData === 'inlay') {
            return `data:image/png;base64,${img64}`
        }
        else {
            const img = `data:image/png;base64,${img64}`
            setEmotionImage(ctx, currentChar.chaId, img)
        }

        return returnSdData
    } catch (error) {
        ctx.dialog.alertError(error as Error)
        return false
    }
}
