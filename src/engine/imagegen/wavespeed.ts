import type { character } from '../../domain/character'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:787-948 (sdProvider === 'wavespeed')
export async function generateWavespeed(ctx: ImageGenContext, genPrompt: string, currentChar: character, _neg: string, returnSdData: string): Promise<string | false> {
    const config = ctx.db.wavespeedImage
    if (!config.key) {
        ctx.dialog.alertError('Please enter wavespeed API key')
        return false
    }
    const body: { [key: string]: any } = {}

    // Prompt
    body.prompt = genPrompt

    // reference image
    let base64img = ''
    if (config.reference_mode === 'image') {
        // reference: uploaded image
        base64img = config.reference_base64image
    }
    else if (config.reference_mode === 'character') {
        // reference: auto use the character's default image
        const charimg = currentChar.image
        const img = await ctx.readImage(charimg as string)
        if (img) {
            base64img = BrowserBuffer.from(img).toString('base64')
        }
    }
    if (base64img) {
        body.images = [base64img]
    }

    // LoRAs
    if (config.loras && Array.isArray(config.loras)) {
        body.loras = []
        for (const lora of config.loras) {
            if (lora && lora.path && lora.path.trim() !== "") {
                body.loras.push({
                    path: lora.path,
                    scale: typeof lora.scale === 'number' ? lora.scale : 1.0
                })
            }
        }
    }

    // Request
    try {
        // First: submit task
        const requestEndpoint = `https://api.wavespeed.ai/api/v3/${config.model}`
        const requestResponse = await ctx.http.globalFetch(requestEndpoint, {
            body: body,
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + config.key
            }
        })
        let requestId: string
        if (requestResponse.ok) {
            requestId = requestResponse.data.data.id
        }
        else {
            ctx.dialog.alertError(`Submit task failed ${requestResponse.status}: ${requestResponse.data}`)
            return false
        }

        // Second: monitor task
        const taskEndpoint = `https://api.wavespeed.ai/api/v3/predictions/${requestId}/result`
        let resultEndpoint: string | undefined
        const POLL_INTERVAL = 3000 // monitor every 3 seconds
        const MAX_WAIT_TIME = 10 * 60 * 1000 // 10 minutes absolute timeout
        const startTime = ctx.clock.now()
        while (true) {
            const elapsedTime = ctx.clock.now() - startTime
            if (elapsedTime > MAX_WAIT_TIME) {
                ctx.dialog.alertError(`Task timeout after ${MAX_WAIT_TIME / 1000}s`)
                break
            }
            const taskResponse = await ctx.http.globalFetch(taskEndpoint, {
                method: 'GET',
                headers: {
                    "Authorization": "Bearer " + config.key
                }
            })
            if (taskResponse.ok) {
                if (taskResponse.data.data.status === 'completed') {
                    resultEndpoint = taskResponse.data.data.outputs[0]
                    break
                }
                else if (taskResponse.data.data.status === 'failed') {
                    ctx.dialog.alertError(JSON.stringify(taskResponse.data))
                    break
                }
                // else keep loop
                await ctx.sleep(POLL_INTERVAL)
            }
            else {
                ctx.dialog.alertError(JSON.stringify(taskResponse.data))
                break
            }
        }
        if (!resultEndpoint) {
            ctx.dialog.alertError('Task finished but no result URL')
            return false
        }

        // Third: get result
        const resultResponse = await ctx.http.globalFetch(resultEndpoint, {
            method: 'GET',
            headers: {
                "Authorization": "Bearer " + config.key
            },
            rawResponse: true
        })
        if (resultResponse.ok) {
            // mime-type: jpeg (default), png, webp
            const contentType = resultResponse.headers?.['content-type'] || 'image/jpeg'
            const mimeType = contentType.split(';')[0] // resolve "image/png; charset=utf-8"

            // binary image file, need to convert to base64
            const binary = resultResponse.data
            const res = BrowserBuffer.from(binary).toString('base64')
            const img = `data:${mimeType};base64,${res}`

            // inlay mode
            if (returnSdData === 'inlay') {
                return img
            }
            // default mode
            else {
                setEmotionImage(ctx, currentChar.chaId, img)
                return returnSdData
            }
        }
        else {
            ctx.dialog.alertError(JSON.stringify(resultResponse.data))
            return false
        }
    } catch (error) {
        ctx.dialog.alertError(error as Error)
        return false
    }
}
