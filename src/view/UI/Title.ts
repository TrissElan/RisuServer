// 원본: reference/src/lib/UI/Title.svelte
//
// 첫 화면의 제목 그림과 글. 원본이 컴포넌트가 만들어질 때 new Date() 의 지역 월·일로 정하던 specialDay 를,
// 서버판은 그릴 때 Clock 의 현재 시각과 ClientInfo 의 시간대로 계산한다(원본의 getMonth() 는 0 부터라 한 달씩 어긋난 수에 맞춘다).
// 기념일 글의 연도(new Date().getFullYear())도 같은 방식이다.
// 지역 상태(clicks, iconAnimation, score, time, miniGameStart)와 동작: src/app/actions/UI/TitleActions.ts.
// 제목(h2)과 해 그림의 onclick={onClick} 은 원본에서 빈 함수라 동작이 없다. 기념일 글의 openURL 은 브라우저 일(data-client open-url)이다.
// 미니게임 산타 그림의 동작은 #minigame-div 의 너비가 필요해 data-measure 로 재어 보낸다. 동작이 게임이 끝날 때까지 이어지므로 data-detach 로 보낸다(동작 머리 주석).
import { TITLE, TITLE_ACTION, titleLocalState } from '../../app/actions/UI/TitleActions'
import { zonedParts } from '../../shared/zonedTime'
import { act, classAttr, dep, html, styleAttr } from '../core'
import type { Component, Html } from '../core'

type SpecialDay = '' | 'christmas' | 'newYear' | 'aprilFool' | 'anniversary' | 'halloween' | 'chuseok' | 'midAutumn'

// 원본 Title.svelte:6-30
function specialDayOf(parts: { month: number, day: number }, language: string | undefined): SpecialDay {
    let specialDay: SpecialDay = ''
    // 원본의 getMonth() === 11 은 12월, 0 은 1월, 3 은 4월, 9 는 10월, 8 은 9월이다.
    if (parts.month === 12 && parts.day >= 19 && parts.day <= 25) {
        specialDay = 'christmas'
    }
    if (parts.month === 1 && parts.day < 4) {
        specialDay = 'newYear'
    }
    if (parts.month === 4 && parts.day === 1) {
        specialDay = 'aprilFool'
    }
    if (parts.month === 4 && parts.day === 13) {
        specialDay = 'anniversary'
    }
    if (parts.month === 10 && parts.day === 31) {
        specialDay = 'halloween'
    }
    if (parts.month === 9 && parts.day === 16) {
        if (language === 'ko') {
            specialDay = 'chuseok'
        } else if (language === 'zh-Hant' || language === 'zh') {
            specialDay = 'midAutumn'
        }
    }
    return specialDay
}

// 원본 Title.svelte:39-60
function getNumberPostfix(num: number): string {
    const lastDigit = num % 10
    const lastTwoDigits = num % 100
    if (lastTwoDigits >= 11 && lastTwoDigits <= 13) {
        return 'th'
    }
    switch (lastDigit) {
        case 1:
            return 'st'
        case 2:
            return 'nd'
        case 3:
            return 'rd'
        default:
            return 'th'
    }
}

export const Title: Component = async (_props, ctx) => {
    return ctx.region(TITLE, [dep.local(TITLE), dep.dbField('language')], async (c) => {
        const today = zonedParts(c.clock.now(), c.clientInfo.timeZone)
        const specialDay = specialDayOf(today, c.getDatabase()?.language)
        const s = titleLocalState(c.local)
        const clicks = s.clicks.get()
        const iconAnimation = s.iconAnimation.get()

        let name: Html
        if (specialDay === 'midAutumn') {
            name = html`<span class="text-amber-400">🐉Risuai🐉</span>`
        } else if (specialDay === 'chuseok') {
            name = html`<div class="flex"><span class="text-blue-500">R</span><span class="text-red-500">i</span><span class="text-yellow-500">s</span><span class="text-white">u</span><span class="text-black">A</span><span class="text-blue-500">I</span></div>`
        } else {
            name = html`Risuai`
        }
        const santa = specialDay === 'christmas' && clicks < 5
            ? html`<img src="./santa.png" alt="santa" class="absolute logo-top"${styleAttr(undefined, { top: (-20 + iconAnimation).toFixed(0) + 'px', right: '-30px' })}${act({ name: TITLE_ACTION.santaClick })}>`
            : html``
        const birthday = specialDay === 'anniversary' && clicks < 5
            ? html`<img src="./birthday.png" alt="birthday" class="absolute logo-top"${styleAttr(undefined, { top: (-28 + iconAnimation).toFixed(0) + 'px', right: '-30px' })}>`
            : html``
        const sun = specialDay === 'newYear'
            ? html`<img src="./sun.webp" alt="sun" class="absolute -z-10"${styleAttr(undefined, { top: '-50px', right: '0px' })}>`
            : html``

        const title = html`<h2${classAttr('text-4xl text-textcolor mb-0 mt-6 font-black relative', { 'text-bordered': specialDay === 'newYear' })}>${name}${santa}${birthday}${sun}</h2>`

        const anniversaryYears = today.year - 2023
        const anniversary = specialDay === 'anniversary'
            ? html`<h1><span class="text-2xl font-extralight italic text-amber-400 hover:text-amber-600 cursor-pointer transition" role="button" tabindex="-1"${act({ name: '', client: 'open-url', clientArg: 'https://risuai.net' })}>Happy ${anniversaryYears}${getNumberPostfix(anniversaryYears)} Anniversary!</span></h1>`
            : html``

        const miniGame = clicks >= 5
            ? html`<div class="bg-black w-full p-3 mt-4 mb-4 rounded-md max-w-2xl" id="minigame-div"><span class="font-semibold text-lg">Score: ${s.score.get()}</span><br><span class="font-semibold text-lg">Time: ${s.time.get().toFixed(0)}</span><img src="./santa.png" alt="santa"${styleAttr(undefined, { 'margin-left': iconAnimation + 'px' })}${classAttr('', { grayscale: !s.miniGameStart.get() })}${act({ name: TITLE_ACTION.miniGameClick, measure: ['#minigame-div'], detach: true })}></div>`
            : html``

        return html`${title}${anniversary}${miniGame}`
    })
}
