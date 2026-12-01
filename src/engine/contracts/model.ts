// 모델 정보를 채팅 보내기 등이 인자로 받을 때 쓰는 함수 타입.
import type { LLMFlags } from '../../domain/llm'

// 원본: reference/src/ts/process/models/modelString.ts:3 (getGenerationModelString)
// 실제 구현: src/engine/prompt/modelString.ts 의 getGenerationModelString(db, name)
export type GetGenerationModelString = (name?: string) => string

// 원본: reference/src/ts/model/modellist.ts:775 (getModelInfo 중 채팅 보내기가 읽는 flags 만)
// 실제 구현: src/engine/llm/catalog/modelCatalog.ts 의 카탈로그 객체의 getModelInfo(id)
export type GetModelFlags = (id?: string | null) => { flags: LLMFlags[] }
