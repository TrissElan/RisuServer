import type { Database } from '../../domain/database'

// 생성 모델 이름 문자열이 읽는 설정. 원본: getDatabase() 의 같은 이름 필드
export type ModelStringSettings = Pick<Database,
    | 'aiModel'
    | 'reverseProxyOobaMode'
    | 'customProxyRequestModel'
    | 'openrouterRequestModel'
    | 'nanogptRequestModelName'
    | 'nanogptRequestModel'
    | 'nanogptUseSubscriptionEndpoint'
    | 'ollamaCloudModelName'
    | 'ollamaCloudModel'
    | 'ollamaModelName'
    | 'ollamaModel'
>

// 원본: reference/src/ts/process/models/modelString.ts:3-24
export function getGenerationModelString(db:ModelStringSettings, name?:string){
    switch (name ?? db.aiModel){
        case 'reverse_proxy':
            return 'custom-' + (db.reverseProxyOobaMode ? 'ooba' : db.customProxyRequestModel)
        case 'openrouter':
            return 'openrouter-' + db.openrouterRequestModel
        case 'nanogpt': {
            const modelLabel = db.nanogptRequestModelName || db.nanogptRequestModel
            return 'NanoGPT ' + modelLabel + (db.nanogptUseSubscriptionEndpoint ? ' [SUB]' : '')
        }
        case 'ollama-hosted':
        case 'ollama-cloud': {
            const modelLabel = name === 'ollama-cloud'
                ? db.ollamaCloudModelName || db.ollamaCloudModel
                : db.ollamaModelName || db.ollamaModel
            return `Ollama ${name === 'ollama-cloud' ? 'Cloud' : 'Local'} ${modelLabel}`
        }
        default:
            return name ?? db.aiModel
    }
}
