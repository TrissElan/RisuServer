// AI 요청, 유사도 API. lowLevel 권한이 필요하다.
import type { OpenAIChat } from '../../../domain/chat'
import type { ModelModeExtended, requestDataResponse, StreamResponseChunk } from '../../contracts/llmRequest'
import type { LuaInlayStore } from '../types'
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:501-512
function parseLuaOptions(optionsStr?: string) {
    if (!optionsStr) {
        return {}
    }

    try {
        const parsed = JSON.parse(optionsStr)
        return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
        return {}
    }
}

// 원본: reference/src/ts/process/scriptings.ts:514-533
async function collectLuaStreamText(stream: ReadableStream<StreamResponseChunk>) {
    const reader = stream.getReader()
    let text = ''

    try {
        while (true) {
            const { done, value } = await reader.read()
            if (done) {
                break
            }
            if (value && typeof value['0'] === 'string') {
                text = value['0']
            }
        }
    } finally {
        reader.releaseLock()
    }

    return text
}

// 원본: reference/src/ts/process/scriptings.ts:543-565
function convertLuaPrompt(prompt: { role: string; content: string }[]): OpenAIChat[] {
    return prompt.map((dict) => {
        let role: 'system' | 'user' | 'assistant' = 'assistant'
        switch (dict['role']) {
            case 'system':
            case 'sys':
                role = 'system'
                break
            case 'user':
                role = 'user'
                break
            case 'assistant':
            case 'bot':
            case 'char': {
                role = 'assistant'
                break
            }
        }

        return {
            content: dict['content'] ?? '',
            role: role,
        }
    })
}

// 원본: reference/src/ts/process/scriptings.ts:567-601
async function attachMultimodals(promptbody: OpenAIChat[], getInlay: LuaInlayStore['get']) {
    for (const msg of promptbody) {
        const inlays: string[] = []
        msg.content = msg.content.replace(/{{(inlay|inlayed|inlayeddata)::(.+?)}}/g, (
            match: string,
            p1: string,
            p2: string
        ) => {
            if (msg.role === 'assistant') {
                if (p2 && p1 === 'inlayeddata') {
                    inlays.push(p2)
                }
            }
            else {
                if (p2) {
                    inlays.push(p2)
                }
            }
            return ''
        })

        const multimodals: any[] = []
        for (const inlay of inlays) {
            const inlayData = await getInlay(inlay)
            multimodals.push({
                type: inlayData?.type,
                base64: inlayData?.data,
                width: inlayData?.width,
                height: inlayData?.height,
            })
        }

        msg.multimodals = multimodals.length > 0 ? multimodals : undefined
    }
}

// 원본: reference/src/ts/process/scriptings.ts:612-643 (LLMMain, axLLMMain 의 결과 만들기)
async function resultToJson(result: requestDataResponse) {
    if (result.type === 'fail') {
        return JSON.stringify({
            success: false,
            result: 'Error: ' + result.result,
        })
    }

    if (result.type === 'streaming') {
        try {
            return JSON.stringify({
                success: true,
                result: await collectLuaStreamText(result.result),
            })
        } catch (error) {
            return JSON.stringify({
                success: false,
                result: 'Error: ' + error,
            })
        }
    }

    if (result.type === 'multiline') {
        return JSON.stringify({
            success: false,
            result: result.result,
        })
    }

    return JSON.stringify({
        success: true,
        result: result.result,
    })
}

// 원본: reference/src/ts/process/scriptings.ts:335-342,535-678,897-1014
export function declareAiApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys } = scope
    const lowLevel = (id: string) => keys.lowLevel.has(id)

    declare('similarity', async (id: string, source: string, value: string[]) => {
        if (!lowLevel(id)) {
            return
        }
        const idx = await state.env!.createSimilarityIndex(value)
        return await idx.similaritySearch(source)
    })

    declare('LLMMain', async (id: string, promptStr: string, useMultimodal: boolean = false, optionsStr: string = '') => {
        // 권한이 없어도 잘못된 JSON 이면 여기서 reject 된다(원본 순서)
        const prompt: { role: string; content: string }[] = JSON.parse(promptStr)
        if (!lowLevel(id)) {
            return
        }
        const env = state.env!
        const promptbody = convertLuaPrompt(prompt)

        if (useMultimodal) {
            await attachMultimodals(promptbody, (inlay) => env.inlays.get(inlay))
        }

        const options = parseLuaOptions(optionsStr) as { streaming?: boolean }
        const result = await env.requestChatData({
            formated: promptbody,
            bias: {},
            useStreaming: options.streaming === true,
            forceStreaming: options.streaming === true,
            noMultiGen: true,
        }, 'model')

        return await resultToJson(result)
    })

    declare('simpleLLM', async (id: string, prompt: string) => {
        if (!lowLevel(id)) {
            return
        }
        const result = await state.env!.requestChatData({
            formated: [{
                role: 'user',
                content: prompt,
            }],
            bias: {},
            useStreaming: false,
            noMultiGen: true,
        }, 'model')

        if (result.type === 'fail') {
            return {
                success: false,
                result: 'Error: ' + result.result,
            }
        }

        if (result.type === 'streaming' || result.type === 'multiline') {
            return {
                success: false,
                result: result.result,
            }
        }

        return {
            success: true,
            result: result.result,
        }
    })

    declare('axLLMMain', async (id: string, promptStr: string, useMultimodal: boolean = false, optionsStr: string = '') => {
        const prompt: { role: string; content: string }[] = JSON.parse(promptStr)
        if (!lowLevel(id)) {
            return
        }
        const env = state.env!
        const promptbody = convertLuaPrompt(prompt)

        if (useMultimodal) {
            await attachMultimodals(promptbody, (inlay) => env.inlays.get(inlay))
        }

        const options = parseLuaOptions(optionsStr) as { mode?: string; streaming?: boolean }
        const modes = new Set(['emotion', 'memory', 'otherAx', 'submodel', 'translate'])
        const mode = options.mode ?? 'otherAx'
        if (!modes.has(mode)) {
            return JSON.stringify({
                result: 'Error: Invalid axLLM mode: ' + mode,
                success: false,
            })
        }
        const result = await env.requestChatData({
            formated: promptbody,
            bias: {},
            useStreaming: options.streaming === true,
            forceStreaming: options.streaming === true,
            noMultiGen: true,
        }, mode as ModelModeExtended)

        return await resultToJson(result)
    })
}
