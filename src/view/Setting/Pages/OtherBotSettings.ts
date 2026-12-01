// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte
//
// 그 밖의 봇 설정 쪽(긴 기억, TTS, 감정 그림, 그림 생성). 동작은 src/app/actions/Setting/Pages/OtherBot/OtherBotSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 원본이 크므로 하위 메뉴(submenu)마다 그리는 부분을 src/view/Setting/Pages/OtherBot/ 의 파일로 나눴다(내보내는 화면 함수는 이 파일의 OtherBotSettings 하나).
//   그림 생성(3): OtherBot/ImageGeneration.ts, NovelAIImage.ts, WavespeedImage.ts / TTS(1): OtherBot/TTS.ts / 감정 그림(2): OtherBot/EmotionImage.ts / 긴 기억(0): OtherBot/LongTermMemory.ts
//
// 옮긴 방식
// - 원본의 $state submenu, wavespeedModels, isWavespeedLoading, wavespeedSearchQuery, wavespeedLoras 는 지역 상태이다(otherBotSettingsModel.ts).
//   지역 상태는 쓰이는 곳이 아니어도 읽어 둔다(원본의 $state 는 컴포넌트가 사는 동안 남는다. 안 읽으면 그리기 구간이 끝날 때 지워진다).
// - 원본의 $effect 셋(HypaV3 비율 둘, wavespeedLoras 의 DB 쓰기)은 view 가 아니라 동작에 있다(otherBotSettingsModel.ts 머리 주석). 이 쪽이 열릴 때의 첫 실행은 OTHER_BOT_SETTINGS_ACTION.open 이다.
// - {#await getMaxMemoryRatio()} 는 동작이 센 값을 지역 상태에서 읽는다(LongTermMemory.ts).
// - 'Accordion' 칸은 원본처럼 열렸을 때만 안쪽을 만든다(옛 GUI 에서). 하위 메뉴가 -1 이 아니면 칸은 disabled 라 안쪽만 그린다.
// - 원본의 'gpu' in navigator 분기(GPU 모델 선택지)는 브라우저 안에서 모델을 실행하는 기능이라 그리지 않는다(AGENTS.md 제외하는 기능).
// - 원본의 `{#if !isTauri}` 는 Node 서버판의 동작(isTauri 거짓)을 따른다.
import { ACCORDION } from '../../../app/actions/UI/AccordionActions'
import { OTHER_BOT_SETTINGS, OTHER_BOT_SETTINGS_ACTION as A, otherBotSettingsLocalState } from '../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import { EMPTY, act, classAttr, dep, html, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { emotionImageSection } from './OtherBot/EmotionImage'
import { imageGenerationSection } from './OtherBot/ImageGeneration'
import { longTermMemorySection } from './OtherBot/LongTermMemory'
import { ttsSection } from './OtherBot/TTS'
import type { OtherBotEnv } from './OtherBot/common'

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte
export const OtherBotSettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(OTHER_BOT_SETTINGS), [dep.db, dep.local(OTHER_BOT_SETTINGS), dep.local(ACCORDION)], (c) => renderOtherBotSettings(c))
}

async function renderOtherBotSettings(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()!
    const state = otherBotSettingsLocalState(ctx.local, db)
    const submenu = state.submenu.get()
    // 지역 상태는 쓰이는 곳이 아니어도 읽어 둔다.
    state.wavespeedModels.get()
    state.isWavespeedLoading.get()
    state.wavespeedSearchQuery.get()
    state.wavespeedLoras.get()
    state.maxMemoryRatio.get()
    const env: OtherBotEnv = { ctx, db, submenu, state }
    const language = ctx.language

    // 원본 243-266행
    const tabButton = (index: number, cls: string, content: Html | string) =>
        html`<button${act({ name: A.setSubmenu, args: { index } })}${classAttr(cls, { 'bg-darkbutton': submenu === index })}><span>${content}</span></button>`
    const tabs = submenu !== -1
        ? html`<div class="flex w-full rounded-md border border-darkborderc mb-4">${tabButton(0, 'p-2 flex-1 border-r border-darkborderc', language.longTermMemory)}${tabButton(1, 'p2 flex-1 border-r border-darkborderc', 'TTS')}${tabButton(2, 'p-2 flex-1 border-r border-darkborderc', language.emotionImage)}${tabButton(3, 'p-2 flex-1', language.imageGeneration)}</div>`
        : EMPTY

    // 원본 268-959, 961-984, 986-995, 997-1342행의 차례(그림 생성, TTS, 감정 그림, 긴 기억)
    const image = submenu === 3 || submenu === -1 ? await imageGenerationSection(env) : EMPTY
    const tts = submenu === 1 || submenu === -1 ? await ttsSection(env) : EMPTY
    const emotion = submenu === 2 || submenu === -1 ? await emotionImageSection(env) : EMPTY
    const memory = submenu === 0 || submenu === -1 ? await longTermMemorySection(env) : EMPTY

    return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.otherBots}</h2>${tabs}${image}${tts}${emotion}${memory}`
}
