// 프롬프트 재료 단계. 원본 reference/src/ts/process/index.svelte.ts:347-612
// 틀, main·jailbreak·globalNote, 작가 노트, 설명, 로어북 배분, 페르소나를 unformated 에 모은다.
import { buildAuthorNoteAndDescription, buildPersonaAndViewScreenPrompts } from './descriptionPrompts'
import { loadLorebooksAndPlaceNormal, placeDepthZeroLorebooks } from './lorebookPlacement'
import { setupMainPrompts } from './mainPrompts'
import { CONTINUE, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:347-612 (원본의 순서를 그대로 지킨다)
export const buildUnformated: Stage = async (state, deps) => {
    deps.stores.chatProcessStage.set(1)
    state.stageTimings.stage1Start = deps.clock.now()

    setupMainPrompts(state, deps)
    await buildAuthorNoteAndDescription(state, deps)
    await loadLorebooksAndPlaceNormal(state, deps)
    buildPersonaAndViewScreenPrompts(state, deps)
    placeDepthZeroLorebooks(state, deps)

    return CONTINUE
}
