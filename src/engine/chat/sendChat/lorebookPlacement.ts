// 활성된 로어북을 위치(기본, 설명 앞뒤, 깊이 0, 끼워 넣기)에 따라 unformated 에 나눠 넣는다.
import type { OpenAIChat } from '../../../domain/chat'
import type { SendChatDeps } from './deps'
import { resolvePosition } from './positionResolve'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:498, 529-558
// 로어북을 불러오고 기본 위치와 설명 앞뒤 위치의 것을 넣는다.
export async function loadLorebooksAndPlaceNormal(state: SendChatState, deps: SendChatDeps): Promise<void> {
    const currentChar = state.currentChar
    const unformated = state.unformated

    state.lorepmt = await deps.loadLoreBookV3Prompt()
    const lorepmt = state.lorepmt

    const normalActives = lorepmt.actives.filter(v => {
        return v.pos === '' && v.inject === null
    })
    deps.logger.debug(normalActives)

    for(const lorebook of normalActives){
        unformated.lorebook.push({
            role: lorebook.role,
            content: deps.parseCbs(resolvePosition(state, lorebook.prompt), {chara: currentChar})
        })
    }

    const descActives = lorepmt.actives.filter(v => {
        return v.pos === 'after_desc' || v.pos === 'before_desc' || v.pos === 'personality' || v.pos === 'scenario'
    })

    for(const lorebook of descActives){
        const c: OpenAIChat = {
            role: lorebook.role,
            content: deps.parseCbs(resolvePosition(state, lorebook.prompt), {chara: currentChar})
        }
        if(lorebook.pos === 'before_desc'){
            state.beforeDescriptionPrompts.unshift(c)
            unformated.description.unshift(c)
        }
        else{
            state.afterDescriptionPrompts.push(c)
            unformated.description.push(c)
        }
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:582-611
// 깊이 0 의 로어북을 마지막 글(postEverything)에 넣고, 끼워 넣기 로어북의 위치 집합을 만든다.
// assistant 역할은 미리 채우기(prefill)여야 하므로 user·system 뒤에 넣는다.
export function placeDepthZeroLorebooks(state: SendChatState, deps: SendChatDeps): void {
    const currentChar = state.currentChar
    const unformated = state.unformated
    const lorepmt = state.lorepmt

    const postEverythingLorebooks = lorepmt.actives.filter(v => {
        return v.pos === 'depth' && v.depth === 0 && v.role !== 'assistant'
    })
    for(const lorebook of postEverythingLorebooks){
        unformated.postEverything.push({
            role: lorebook.role,
            content: deps.parseCbs(resolvePosition(state, lorebook.prompt), {chara: currentChar})
        })
    }

    //Since assistant needs to be prefill, we need to add assistant lorebooks after user/system lorebooks
    const postEverythingAssistantLorebooks = lorepmt.actives.filter(v => {
        return v.pos === 'depth' && v.depth === 0 && v.role === 'assistant'
    })

    state.injectionLorebooks = lorepmt.actives.filter(v => {
        return v.inject && !v.inject.lore
    })

    state.injectionLorePosSet = new Set<string>()
    for(const lorebook of state.injectionLorebooks){
        state.injectionLorePosSet.add(lorebook.inject!.location)
    }

    for(const lorebook of postEverythingAssistantLorebooks){
        unformated.postEverything.push({
            role: lorebook.role,
            content: deps.parseCbs(resolvePosition(state, lorebook.prompt), {chara: currentChar})
        })
    }
}
