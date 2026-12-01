import { describe, expect, it } from 'vitest'
import { WELCOME_RISU_ACTION, welcomeLocalState } from '../../app/actions/Others/WelcomeRisuActions'
import { createTestView } from '../core/view.testkit'
import { Legal } from './Legal'
import { WelcomeBackground } from './WelcomeBackground'
import { WelcomeRisu } from './WelcomeRisu'

function countOf(html: string, pattern: RegExp): number {
    return (html.match(pattern) ?? []).length
}

function viewWith(client: string, screenHeight = 800) {
    return createTestView({ client: { screenWidth: 1280, screenHeight, language: client, timeZone: 'Asia/Seoul' } })
}

describe('Legal (원본 Legal.svelte)', () => {
    it('언어에 따라 세 가지 글 중 하나를 그린다', async () => {
        expect((await Legal({}, viewWith('zh-CN').ctx)).html).toContain('法律文件未配置')
        expect((await Legal({}, viewWith('ko-KR').ctx)).html).toContain('법적 문서가 구성되지 않음')
        expect((await Legal({}, viewWith('ja-JP').ctx)).html).toContain('Legal documents not configured')
    })

    it('세 분기마다 제목(h2) 하나, 안내 항목 네 개, 환경 변수 이름이 있다', async () => {
        const branches: [string, string][] = [
            ['zh-CN', '法律文件未配置'],
            ['ko-KR', '법적 문서가 구성되지 않음'],
            ['en-US', 'Legal documents not configured'],
        ]
        for (const [lang, title] of branches) {
            const html = (await Legal({}, viewWith(lang).ctx)).html
            expect(countOf(html, /<h2>/g)).toBe(1)
            expect(html).toContain(`<h2>${title}</h2>`)
            expect(countOf(html, /<li>/g)).toBe(4)
            expect(html).toContain('VITE_RISU_LEGAL_CONFIGURED')
        }
    })

    it('언어 표기는 대소문자와 지역에 상관없이 같은 분기를 고른다(원본 toLowerCase().startsWith)', async () => {
        expect((await Legal({}, viewWith('ZH-tw').ctx)).html).toContain('法律文件未配置')
        expect((await Legal({}, viewWith('KO').ctx)).html).toContain('법적 문서가 구성되지 않음')
        expect((await Legal({}, viewWith('fr-FR').ctx)).html).toContain('Legal documents not configured')
    })

    it('상호작용 동작이 없다', async () => {
        const html = (await Legal({}, viewWith('en-US').ctx)).html
        expect(html).not.toContain('data-act')
    })
})

describe('WelcomeBackground (원본 WelcomeBackground.svelte)', () => {
    it('난수 순서대로 같은 장면을 그린다(별 90, 반딧불 34, 꽃 60, 산 4겹)', async () => {
        const html = (await WelcomeBackground({}, viewWith('en-US').ctx)).html
        expect(countOf(html, /class="star svelte-1nodt5x"/g)).toBe(90)
        expect(countOf(html, /class="firefly svelte-1nodt5x"/g)).toBe(34)
        expect(countOf(html, /opacity="0\.75"/g)).toBe(60)
        expect(countOf(html, /d="M 0 900 L 0 /g)).toBe(4)
        expect(countOf(html, /class="aurora aurora-delay svelte-1nodt5x"/g)).toBe(1)
    })

    it('그릴 때마다 같다', async () => {
        const t = viewWith('en-US')
        expect((await WelcomeBackground({}, t.ctx)).html).toBe((await WelcomeBackground({}, t.ctx)).html)
    })
})

describe('WelcomeRisu (원본 WelcomeRisu.svelte)', () => {
    it('처음 step 0 이면 언어 단추 일곱 개를 그린다. 각 단추는 selectLanguage 동작을 부른다', async () => {
        const t = viewWith('ja-JP')
        const html = (await WelcomeRisu({}, t.ctx)).html
        expect(countOf(html, new RegExp(`data-act="${WELCOME_RISU_ACTION.selectLanguage}"`, 'g'))).toBe(7)
        expect(html).toContain('Choose your language')
    })

    it('브라우저 언어가 쓸 수 있으면 처음부터 step 1(이름)을 그린다', async () => {
        const t = viewWith('en-US')
        const html = (await WelcomeRisu({}, t.ctx)).html
        expect(html).toContain('placeholder="Name"')
        expect(countOf(html, /data-act-input="lib\/Others\/WelcomeRisu\.svelte#setInput"/g)).toBe(1)
    })

    it('step 5 의 선택은 두 개뿐이다(자동 번역 선택 제외). chatLang 1 은 어디에도 없다', async () => {
        const t = viewWith('en-US')
        welcomeLocalState(t.session.local, 'en-US').step.set(5)
        const html = (await WelcomeRisu({}, t.ctx)).html
        expect(countOf(html, new RegExp(`data-act="${WELCOME_RISU_ACTION.chooseChatLang}"`, 'g'))).toBe(2)
        expect(html).not.toContain('{&quot;value&quot;:1}')
        expect(html).not.toContain('English Processing')
    })

    it('step 4 의 입력칸은 짧은 화면에서는 안내 안에, 긴 화면에서는 아래에 있다', async () => {
        const tall = viewWith('en-US', 800)
        welcomeLocalState(tall.session.local, 'en-US').step.set(4)
        welcomeLocalState(tall.session.local, 'en-US').provider.set('openai')
        const tallHtml = (await WelcomeRisu({}, tall.ctx)).html
        expect(countOf(tallHtml, /type="password"/g)).toBe(1)
        expect(tallHtml.indexOf('class="shrink-0 rounded-b-')).toBeGreaterThan(tallHtml.indexOf('class="guide '))

        const short = viewWith('en-US', 400)
        welcomeLocalState(short.session.local, 'en-US').step.set(4)
        welcomeLocalState(short.session.local, 'en-US').provider.set('openai')
        const shortHtml = (await WelcomeRisu({}, short.ctx)).html
        expect(countOf(shortHtml, /type="password"/g)).toBe(1)
        expect(shortHtml.indexOf('class="shrink-0 rounded-b-')).toBe(-1)
    })

    it('안내 링크는 브라우저에서 새 창으로 여는 표시(open-url)를 달고 클릭을 막는다', async () => {
        const t = viewWith('en-US')
        welcomeLocalState(t.session.local, 'en-US').step.set(4)
        welcomeLocalState(t.session.local, 'en-US').provider.set('claude')
        const html = (await WelcomeRisu({}, t.ctx)).html
        expect(html).toContain('data-client="open-url"')
        expect(html).toContain('data-client-arg="https://console.anthropic.com/login?returnTo=%2F%3F"')
    })

    it('스크롤 영역은 크기와 스크롤을 지켜보는 동작을 단다', async () => {
        const t = viewWith('en-US')
        const html = (await WelcomeRisu({}, t.ctx)).html
        expect(html).toContain(`data-act-elresize="${WELCOME_RISU_ACTION.measureOverflow}"`)
        expect(html).toContain(`data-act-scroll="${WELCOME_RISU_ACTION.measureOverflow}"`)
    })
})
