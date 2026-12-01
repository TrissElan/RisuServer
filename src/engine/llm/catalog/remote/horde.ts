// AI Horde 에서 글 모델 목록을 받아 온다. 받은 목록은 만들어 낸 객체 안에 기억해 둔다(원본은 모듈 전역).
import type { HttpClient } from '../../../../ports/http'
import { sleep } from '../../../../shared/async'

// 원본: reference/src/ts/horde/getModels.ts:3-11 (name 은 원본에서 예시 글자 하나로 적힌 타입이라 string 으로 둔다)
export interface HordeModel {
    performance: number,
    queued: number,
    jobs: number,
    eta: number,
    type: "text",
    name: string,
    count: number
}

export interface HordeRemote {
    getHordeModels(): Promise<HordeModel[]>
}

// 원본: reference/src/ts/horde/getModels.ts:14-44
export function createHordeRemote(deps: { http: HttpClient }): HordeRemote {
    const { http } = deps
    let modelList: HordeModel[] | 'loading' | null = null

    async function getHordeModels(): Promise<HordeModel[]> {
        if (modelList === null) {
            try {
                modelList = 'loading'
                // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
                const models = await http.fetchNative("https://stablehorde.net/api/v2/status/models?type=text", { method: 'GET', logFetch: false })
                const res = await models.json()
                modelList = res
                return res
            } catch (error) {
                modelList = null
                return []
            }
        }
        else if (modelList === 'loading') {
            while (true) {
                if (modelList !== 'loading') {
                    return getHordeModels()
                }
                await sleep(10)
            }
        }
        else {
            return modelList
        }
    }

    return { getHordeModels }
}
