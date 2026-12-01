// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:986-995 (감정 그림 칸)
// 'embedding' 선택지의 이름(MiniLM-L6-v2)은 원본 그대로이다. 서버판은 이 선택에서 사용자 지정 임베딩을 쓴다(AGENTS.md 바꾸는 기능 > 임베딩 모델).
import { html } from '../../../core'
import type { Html } from '../../../core'
import { accordion, createWidgets, label } from './common'
import type { OtherBotEnv } from './common'

export async function emotionImageSection(env: OtherBotEnv): Promise<Html> {
    return accordion(env, 'OtherBotSettings/emotionImage', env.ctx.language.emotionImage, async () => {
        const w = createWidgets(env)
        return html`${label('text-textcolor mt-2', env.ctx.language.emotionMethod)}${await w.select(['emotionProcesser'], [['submodel', 'Ax. Model'], ['embedding', 'MiniLM-L6-v2']], 'mt-2 mb-4')}`
    })
}
