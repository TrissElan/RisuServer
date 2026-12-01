// 요청 단계. 원본 reference/src/ts/process/index.svelte.ts:1547-1590
// 단계 표시를 3 으로 바꾸고, 미리보기면 여기서 끝내고, 아니면 AI 에 요청해서 응답을 state.req 에 둔다.
import { throwError } from './helpers'
import { CONTINUE, finishWith, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1547-1590
export const request: Stage = async (state, deps) => {
    const db = deps.db
    const generationInfo = state.generationInfo!
    const nowChatroom = state.nowChatroom

    deps.stores.chatProcessStage.set(3)
    state.stageTimings.stage3Start = deps.clock.now()
    if(state.arg.preview){
        deps.stores.previewFormated.set(state.formated)
        return finishWith(true)
    }

    const req = await deps.requestChatData({
        formated: state.formated,
        biasString: state.biases,
        currentChar: state.currentChar,
        useStreaming: true,
        isGroupChat: nowChatroom.type === 'group',
        bias: {},
        continue: state.arg.continue,
        chatId: state.generationId,
        imageResponse: db.outputImageModal,
        previewBody: state.arg.previewPrompt,
        escape: nowChatroom.type === 'character' && nowChatroom.escapeOutput,
        rememberToolUsage: db.rememberToolUsage,
    }, 'model', state.abortSignal)
    state.req = req

    deps.logger.debug(req)
    if(req.model){
        generationInfo.model = deps.getGenerationModelString(req.model)
        deps.logger.debug(generationInfo.model, req.model)
    }

    if(state.arg.previewPrompt && req.type === 'success'){
        deps.stores.previewBody.set(req.result)
        return finishWith(true)
    }

    // 원본의 `let result = ''`, `emoChanged = false`, `resendChat = false`(1580-1582)는 state 의 초기값과 같다.

    if(state.abortSignal.aborted === true){
        return finishWith(false)
    }
    if(req.type === 'fail'){
        throwError(state, deps, req.result)
        return finishWith(false)
    }
    return CONTINUE
}
