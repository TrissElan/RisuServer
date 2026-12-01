// 첫 화면의 제목(원본 reference/src/lib/UI/Title.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   산타 그림 onclick (89-95행: iconAnimation = Math.random() * 300, clicks++, 다섯 번째에 iconAnimation = 0)   → santaClick
//   미니게임의 산타 그림 onclick (137-161행)                                                                    → miniGameClick
// 제목(h2)과 해 그림의 onclick={onClick} 은 원본에서 아무것도 하지 않는 함수라 동작이 없다.
// 기념일 글의 onclick(openURL)은 브라우저 일이라 요소의 data-client open-url 이다(동작 없음).
//
// miniGameClick 은 원본이 document.getElementById('minigame-div').clientWidth 를 읽어 산타가 움직일 너비(max)를 정한다.
// 이 값은 브라우저가 재어 보낸다(요소의 data-measure="#minigame-div". 입력의 measures['#minigame-div'].clientWidth).
// 원본의 setInterval(700ms)은 인자로 받은 sleep 으로 기다리는 반복이다. 이 동작은 게임이 끝날 때까지 끝나지 않으므로, 그동안의 클릭(점수)을 받으려면 요소가 data-detach 로 보낸다.
import type { RandomSource } from '../../../ports/random'
import type { ActionRegistry } from '../../session/actions'
import { parseInputMeasures, parseNone, requireMeasure } from '../core/args'
import type { LocalStateAccess } from '../../session/localState'

export const TITLE = 'lib/UI/Title.svelte'

export const TITLE_ACTION = {
    santaClick: `${TITLE}#santaClick`,
    miniGameClick: `${TITLE}#miniGameClick`,
} as const

// 원본 Title.svelte:31-35 의 $state 변수 전부
export function titleLocalState(local: LocalStateAccess) {
    return {
        iconAnimation: local.store(TITLE, 'iconAnimation', () => 0),
        clicks: local.store(TITLE, 'clicks', () => 0),
        score: local.store(TITLE, 'score', () => 0),
        time: local.store(TITLE, 'time', () => 20),
        miniGameStart: local.store(TITLE, 'miniGameStart', () => false),
    }
}

export interface TitleActionDeps {
    random: RandomSource
    // 원본 setInterval 이 700ms 마다 돌던 자리의 기다림
    sleep: (ms: number) => Promise<void>
}

// 입력: { value: null, measures: { '#minigame-div': {...} } }
function parseMiniGameInput(raw: unknown): { clientWidth: number } {
    return { clientWidth: requireMeasure(parseInputMeasures(raw), '#minigame-div').clientWidth }
}

export function registerTitleActions(registry: ActionRegistry, deps: TitleActionDeps): void {
    registry.register<null, null>({
        name: TITLE_ACTION.santaClick,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const s = titleLocalState(session.local)
            s.iconAnimation.set(deps.random.random() * 300)
            s.clicks.set(s.clicks.get() + 1)
            if (s.clicks.get() === 5) {
                s.iconAnimation.set(0)
            }
        },
    })

    registry.register<null, { clientWidth: number }>({
        name: TITLE_ACTION.miniGameClick,
        parseArgs: parseNone,
        parseInput: parseMiniGameInput,
        async run({ session, input }) {
            const s = titleLocalState(session.local)
            const max = input.clientWidth - 70
            s.iconAnimation.set(deps.random.random() * max)
            if (!s.miniGameStart.get()) {
                if (s.time.get() === 0) {
                    s.time.set(20)
                    s.iconAnimation.set(0)
                    return
                }
                s.time.set(20)
                s.score.set(1)
                s.miniGameStart.set(true)
                for (;;) {
                    await deps.sleep(700)
                    s.time.set(s.time.get() - 1)
                    if (s.time.get() <= 0) {
                        s.miniGameStart.set(false)
                        break
                    }
                }
            } else {
                s.score.set(s.score.get() + 1)
            }
        },
    })
}
