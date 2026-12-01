// 이미지 생성 API. 만든 그림은 인레이로 저장하고 {{inlay::id}} 를 돌려준다.
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:413-431 (generateImage)
export function declareImageApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys, creation } = scope
    const lowLevel = (id: string) => keys.lowLevel.has(id)

    declare('generateImage', async (id: string, value: string, negValue: string = '', options?: { orientation?: 'landscape' | 'portrait'; name?: string }) => {
        if (!lowLevel(id)) {
            return
        }
        const orientation = options?.orientation
        if (orientation !== undefined && orientation !== 'landscape' && orientation !== 'portrait') {
            return 'Error: Image orientation must be landscape or portrait, received ' + orientation
        }

        const env = state.env!
        const gen = await env.generateAIImage(value, creation.char as any, negValue, 'inlay', options)
        if (!gen) {
            return 'Error: Image generation failed'
        }

        const name = typeof options?.name === 'string' && options.name ? options.name : undefined
        const inlay = await env.inlays.writeFromSource(gen, { name })
        return `{{inlay::${inlay}}}`
    })
}
