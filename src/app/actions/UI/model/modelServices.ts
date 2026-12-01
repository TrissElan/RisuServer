// 모델 고르기 화면(원본 reference/src/lib/UI 의 ModelList, ModelGrid, NanoGPTDashboard, NanoGPTProviderPicker, OpenrouterProviderList)이 아래 계층에서 받는 것.
// 원본은 이 화면들이 모듈 전역 함수(getHordeModels, getNanoGPTBalance ...)를 직접 불렀다. 서버판은 연결하는 쪽이 만들어 넘긴 객체로 받는다.
import type { HordeRemote } from '../../../../engine/llm/catalog/remote/horde'
import type { NanoGPTRemote } from '../../../../engine/llm/catalog/remote/nanogpt'

// 동작이 목록을 받아 올 때 쓰는 원격 서비스. 원본: reference/src/ts/horde/getModels.ts, reference/src/ts/model/nanogpt.ts
export interface ModelRemoteServices {
    horde: Pick<HordeRemote, 'getHordeModels'>
    nanoGPT: Pick<NanoGPTRemote, 'getNanoGPTBalance' | 'getNanoGPTSubscription' | 'getNanoGPTModelProviders'>
}
