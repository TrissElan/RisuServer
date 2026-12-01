// 스트리밍 응답을 받는 갈래. 원본 reference/src/ts/process/index.svelte.ts:1591-1794
// 받는 대로 메시지 글을 고쳐 가고, 끝나면 출력 트리거, 인레이, 플러그인 리스너, 자동 음성을 처리한다.
import type { StreamingDisplayOptimizationMode } from '../../../domain/chat'
import { trimUntilPunctuation } from '../../../shared/text'
import type { requestDataResponse } from '../../contracts/llmRequest'
import type { SendChatDeps } from './deps'
import { reformatContent, runCurrentChatFunction } from './helpers'
import { findMessageIndexByChatId, runChatOutputListeners } from './outputListeners'
import { bumpReloadKeys, selectedChatOf, setSelectedChatOf } from './roomAccess'
import { CONTINUE, finishWith, type StageOutcome } from './stage'
import type { SendChatState } from './state'

type StreamingResponse = Extract<requestDataResponse, { type: 'streaming' }>

// 원본: reference/src/ts/process/index.svelte.ts:1591-1794
// 원본의 requestAnimationFrame(1673)은 서버에 없다. 늦춤 타이머가 끝나면 바로 화면 글을 내보낸다(deps.ts 의 timers 주석 참고).
export async function receiveStreaming(state: SendChatState, deps: SendChatDeps, req: StreamingResponse): Promise<StageOutcome> {
    const db = deps.db
    const abortSignal = state.abortSignal
    const currentChar = state.currentChar
    const nowChatroom = state.nowChatroom
    const generationInfo = state.generationInfo
    const generationId = state.generationId

    const reader = req.result.getReader()
    let msgIndex = selectedChatOf(state, deps).message.length
    let prefix = ''
    if(state.arg.continue){
        msgIndex -= 1
        const outputMessage = selectedChatOf(state, deps).message[msgIndex]
        prefix = outputMessage.data
    }
    else{
        selectedChatOf(state, deps).message.push({
            role: 'char',
            data: "",
            saying: currentChar.chaId,
            time: deps.clock.now(),
            generationInfo,
            promptInfo: state.promptInfo,
            chatId: generationId,
        })
    }
    const outputMessageId = selectedChatOf(state, deps).message[msgIndex]?.chatId
    const performanceMode: StreamingDisplayOptimizationMode = db.streamingDisplayOptimizationMode ?? 'off'
    selectedChatOf(state, deps).isStreaming = true
    selectedChatOf(state, deps).activeStreamingDisplayOptimizationMode = performanceMode
    bumpReloadKeys(state, deps)
    let lastResponseChunk:{[key:string]:string} = {}
    let streamAborted:boolean = abortSignal.aborted
    let receivedStreamingResult = false
    const deferStreamingPostProcessing = performanceMode === 'strong'
    const coalesceStreamingDisplay = performanceMode === 'balanced' || performanceMode === 'strong'
    const streamingDisplayFlushDelay = 125
    let pendingStreamingResult: string | null = null
    let streamingFlushTimer: unknown = null
    let streamingFlushPromise: Promise<void> | null = null
    let streamingFlushQueued = false
    let streamingFlushError: unknown = null
    const clearStreamingFlushSchedule = () => {
        if(streamingFlushTimer !== null){
            deps.timers.clearTimer(streamingFlushTimer)
            streamingFlushTimer = null
        }
    }
    const flushStreamingDisplay = async () => {
        clearStreamingFlushSchedule()
        if(streamingFlushPromise){
            streamingFlushQueued = true
            return streamingFlushPromise
        }
        streamingFlushPromise = (async () => {
            do {
                streamingFlushQueued = false
                const nextResult = pendingStreamingResult
                pendingStreamingResult = null
                if(nextResult === null){
                    continue
                }
                if(deferStreamingPostProcessing){
                    selectedChatOf(state, deps).message[msgIndex].data = reformatContent(state, prefix + nextResult)
                    bumpReloadKeys(state, deps)
                    continue
                }
                let result2 = await deps.processScriptFull(nowChatroom, reformatContent(state, prefix + nextResult), 'editoutput', msgIndex)
                selectedChatOf(state, deps).message[msgIndex].data = result2.data
                state.emoChanged = result2.emoChanged
                bumpReloadKeys(state, deps)
            } while(streamingFlushQueued || pendingStreamingResult !== null)
        })().finally(() => {
            streamingFlushPromise = null
        })
        return streamingFlushPromise
    }
    const scheduleStreamingDisplayFlush = () => {
        if(streamingFlushTimer !== null){
            return
        }
        streamingFlushTimer = deps.timers.setTimer(() => {
            streamingFlushTimer = null
            void flushStreamingDisplay().catch((error) => {
                streamingFlushError ??= error
                void reader.cancel().catch(() => {})
            })
        }, streamingDisplayFlushDelay)
    }
    const abortReader = () => {
        streamAborted = true
        void reader.cancel().catch(() => {})
    }
    abortSignal.addEventListener('abort', abortReader, { once: true })
    try {
        while(streamAborted === false){
            let readed: Awaited<ReturnType<typeof reader.read>>
            try {
                readed = await reader.read()
            }
            catch(error){
                if(abortSignal.aborted || streamAborted){
                    streamAborted = true
                    break
                }
                throw error
            }
            if(readed.value){
                receivedStreamingResult = true
                lastResponseChunk = readed.value
                const firstChunkKey = Object.keys(lastResponseChunk)[0]
                state.result = lastResponseChunk[firstChunkKey]
                if(!state.result){
                    state.result = ''
                }
                if(db.removeIncompleteResponse){
                    state.result = trimUntilPunctuation(state.result)
                }
                if(coalesceStreamingDisplay){
                    pendingStreamingResult = state.result
                    scheduleStreamingDisplayFlush()
                }
                else{
                    let result2 = await deps.processScriptFull(nowChatroom, reformatContent(state, prefix + state.result), 'editoutput', msgIndex)
                    selectedChatOf(state, deps).message[msgIndex].data = result2.data
                    state.emoChanged = result2.emoChanged
                    bumpReloadKeys(state, deps)
                }
            }
            if(readed.done){
                break
            }
        }
    }
    finally {
        abortSignal.removeEventListener('abort', abortReader)
        try {
            if(coalesceStreamingDisplay){
                try {
                    await flushStreamingDisplay()
                }
                catch(error){
                    streamingFlushError ??= error
                }
            }
            if(streamingFlushError !== null){
                throw streamingFlushError
            }
            if(deferStreamingPostProcessing && receivedStreamingResult){
                let result2 = await deps.processScriptFull(nowChatroom, reformatContent(state, prefix + state.result), 'editoutput', msgIndex)
                selectedChatOf(state, deps).message[msgIndex].data = result2.data
                state.emoChanged = result2.emoChanged
            }
        }
        finally {
            selectedChatOf(state, deps).isStreaming = false
            selectedChatOf(state, deps).activeStreamingDisplayOptimizationMode = undefined
            bumpReloadKeys(state, deps)
            void reader.cancel().catch(() => {})
        }
    }

    if(streamAborted || abortSignal.aborted){
        return finishWith(false)
    }

    deps.prereroller.addRerolls(generationId, Object.values(lastResponseChunk))

    setSelectedChatOf(state, deps, runCurrentChatFunction(state, deps, selectedChatOf(state, deps)))
    state.currentChat = selectedChatOf(state, deps)
    const triggerResult = await deps.runTrigger(currentChar, 'output', {chat: state.currentChat})
    if(triggerResult && triggerResult.chat){
        state.currentChat = triggerResult.chat
    }
    if(triggerResult && triggerResult.sendAIprompt){
        state.resendChat = true
    }
    setSelectedChatOf(state, deps, state.currentChat)
    state.currentChat = selectedChatOf(state, deps)
    const inlayMessageIndex = findMessageIndexByChatId(state.currentChat, outputMessageId)
    const outputMessage = state.currentChat.message[inlayMessageIndex]
    if(outputMessage){
        const inlayr = deps.runInlayScreen(currentChar, outputMessage.data)
        outputMessage.data = inlayr.text
        setSelectedChatOf(state, deps, state.currentChat)
        if(inlayr.promise){
            const t = await inlayr.promise
            state.currentChat = selectedChatOf(state, deps)
            const asyncInlayMessageIndex = findMessageIndexByChatId(state.currentChat, outputMessageId)
            if(asyncInlayMessageIndex !== -1){
                state.currentChat.message[asyncInlayMessageIndex].data = t
                setSelectedChatOf(state, deps, state.currentChat)
            }
        }
    }
    state.currentChat = selectedChatOf(state, deps)
    const listenerMessageIndex = findMessageIndexByChatId(state.currentChat, outputMessageId)
    await runChatOutputListeners(deps, currentChar, state.currentChat, state.selectedChar, state.selectedChat, listenerMessageIndex)
    if(db.ttsAutoSpeech){
        await deps.sayTTS(currentChar, state.result)
    }
    return CONTINUE
}
