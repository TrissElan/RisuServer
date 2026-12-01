import { describe, expect, it, vi } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { WELCOME_RISU_ACTION, registerWelcomeRisuActions, welcomeLocalState } from './WelcomeRisuActions'

// 시험의 기대값은 원본 WelcomeRisu.svelte 의 줄(주석)에서 구했다.
function setup(opts: { language?: string, sleep?: (ms: number) => Promise<void> } = {}) {
    const t = createTestSession({ client: { screenWidth: 1280, screenHeight: 800, language: opts.language ?? 'ja-JP', timeZone: 'Asia/Tokyo' } })
    const registry = createActionRegistry({ logger: t.logger })
    const changed: string[] = []
    const theme = vi.fn()
    const changeLanguage = vi.fn()
    registerWelcomeRisuActions(registry, {
        getDatabase: () => t.db,
        changeLanguage,
        sleep: opts.sleep ?? (async () => {}),
        updateTextThemeAndCSS: theme,
    })
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const r = registry.start(t.session, name, args, input)
        if (r.status === 'started') {
            await r.done
        }
        return r
    }
    const state = () => welcomeLocalState(t.session.local, t.session.clientInfo().language)
    return { ...t, registry, run, state, changeLanguage, theme, changed }
}

describe('WelcomeRisu 동작 등록', () => {
    it('모든 동작 이름이 등록된다', () => {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        registerWelcomeRisuActions(registry, {
            getDatabase: () => t.db,
            changeLanguage: () => {},
            sleep: async () => {},
            updateTextThemeAndCSS: () => {},
        })
        for (const name of Object.values(WELCOME_RISU_ACTION)) {
            expect(registry.has(name)).toBe(true)
        }
    })
})

describe('autoLanguage (원본 37-46행)', () => {
    it('쓸 수 있는 브라우저 언어면 언어를 고르고 step 을 1 로 한다. 한 번만 한다', async () => {
        const t = setup({ language: 'ko-KR' })
        await t.run(WELCOME_RISU_ACTION.autoLanguage)
        expect(t.changeLanguage).toHaveBeenCalledWith('ko')
        expect(t.db.language).toBe('ko')
        expect(t.state().step.get()).toBe(1)
        await t.run(WELCOME_RISU_ACTION.autoLanguage)
        expect(t.changeLanguage).toHaveBeenCalledTimes(1)
    })

    it('쓸 수 없는 언어면 아무것도 바꾸지 않는다', async () => {
        const t = setup({ language: 'ja-JP' })
        await t.run(WELCOME_RISU_ACTION.autoLanguage)
        expect(t.changeLanguage).not.toHaveBeenCalled()
        expect(t.state().step.get()).toBe(0)
    })
})

describe('selectLanguage, 이름, 뒤로', () => {
    it('언어 단추는 언어를 고르고 DB 에 적은 뒤 step 1 로 간다', async () => {
        const t = setup()
        await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'en' })
        expect(t.changeLanguage).toHaveBeenCalledWith('en')
        expect(t.db.language).toBe('en')
        expect(t.state().step.get()).toBe(1)
        expect(t.state().history.get()).toEqual([0])
    })

    it('없는 언어 코드는 거절한다', async () => {
        const t = setup()
        const r = await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'xx' })
        expect(r.status).toBe('rejected')
        expect(t.state().step.get()).toBe(0)
    })

    it('이름 입력 뒤 계속하면 username 을 적고 step 2 로 간다. 빈 입력은 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'en' })
        await t.run(WELCOME_RISU_ACTION.send)
        expect(t.state().step.get()).toBe(1)
        await t.run(WELCOME_RISU_ACTION.setInput, null, 'Alice')
        await t.run(WELCOME_RISU_ACTION.send)
        expect(t.db.username).toBe('Alice')
        expect(t.state().step.get()).toBe(2)
    })

    it('Enter 의 입력값을 쓰고, 조합 중 Enter 는 무시한다(원본 464행)', async () => {
        const t = setup()
        await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'en' })
        await t.run(WELCOME_RISU_ACTION.send, null, { value: 'Bob', fields: { isComposing: true } })
        expect(t.state().step.get()).toBe(1)
        await t.run(WELCOME_RISU_ACTION.send, null, { value: 'Bob', fields: { isComposing: false } })
        expect(t.db.username).toBe('Bob')
        expect(t.state().step.get()).toBe(2)
    })

    it('뒤로 가면 이전 step 과 그 step 의 저장된 입력을 되돌린다', async () => {
        const t = setup()
        await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'en' })
        await t.run(WELCOME_RISU_ACTION.goBack)
        expect(t.state().step.get()).toBe(0)
        expect(t.state().history.get()).toEqual([])
    })
})

describe('step 2~6 의 선택 (원본 348-413행)', () => {
    async function toStep(t: ReturnType<typeof setup>, step: number) {
        await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'en' })
        if (step >= 2) {
            await t.run(WELCOME_RISU_ACTION.setInput, null, 'Alice')
            await t.run(WELCOME_RISU_ACTION.send)
        }
    }

    it('step 2 의 두 번째 선택은 제공자를 later 로 하고 설정을 마친다', async () => {
        const t = setup()
        await toStep(t, 2)
        await t.run(WELCOME_RISU_ACTION.chooseSetupMessage, { option: 2 })
        expect(t.state().provider.get()).toBe('later')
        expect(t.db.didFirstSetup).toBe(true)
    })

    it('step 3 의 horde 는 설정을 마친다(api 키 단계 없이)', async () => {
        const t = setup()
        await toStep(t, 2)
        await t.run(WELCOME_RISU_ACTION.chooseSetupMessage, { option: 1 })
        await t.run(WELCOME_RISU_ACTION.chooseProvider, { provider: 'horde' })
        expect(t.db.aiModel).toBe('horde:::auto')
        expect(t.db.didFirstSetup).toBe(true)
    })

    it('step 4 는 sk- 로 시작하지 않는 키를 거절하고 알린다', async () => {
        const t = setup()
        await toStep(t, 2)
        await t.run(WELCOME_RISU_ACTION.chooseSetupMessage, { option: 1 })
        await t.run(WELCOME_RISU_ACTION.chooseProvider, { provider: 'openai' })
        await t.run(WELCOME_RISU_ACTION.setInput, null, 'nope')
        await t.run(WELCOME_RISU_ACTION.send)
        expect(t.state().step.get()).toBe(4)
        expect(t.session.stores.alertStore.get().type).toBe('error')
        expect(t.db.openAIKey).toBeUndefined()
    })

    it('step 5 은 자동 번역 선택(chatLang 1)을 받지 않는다', async () => {
        const t = setup()
        await toStep(t, 2)
        await t.run(WELCOME_RISU_ACTION.chooseSetupMessage, { option: 1 })
        await t.run(WELCOME_RISU_ACTION.chooseProvider, { provider: 'claude' })
        await t.run(WELCOME_RISU_ACTION.setInput, null, 'sk-test')
        await t.run(WELCOME_RISU_ACTION.send)
        expect(t.state().step.get()).toBe(5)
        const r = await t.run(WELCOME_RISU_ACTION.chooseChatLang, { value: 1 })
        expect(r.status).toBe('rejected')
    })

    it('기억 방식을 고르면 claudeCachingExperimental 을 바로 켜고, 1초 뒤 설정을 적용한다', async () => {
        let release: () => void = () => {}
        const t = setup({ sleep: () => new Promise<void>((resolve) => { release = resolve }) })
        await toStep(t, 2)
        await t.run(WELCOME_RISU_ACTION.chooseSetupMessage, { option: 1 })
        await t.run(WELCOME_RISU_ACTION.chooseProvider, { provider: 'claude' })
        await t.run(WELCOME_RISU_ACTION.setInput, null, 'sk-test')
        await t.run(WELCOME_RISU_ACTION.send)
        await t.run(WELCOME_RISU_ACTION.chooseChatLang, { value: 0 })
        // 원본 296-293행: 기다리는 동안 이미 켜져 있다
        const pending = t.run(WELCOME_RISU_ACTION.chooseMemory, { memory: 0 })
        expect(t.db.claudeCachingExperimental).toBe(true)
        expect(t.db.didFirstSetup).toBeFalsy()
        release()
        await pending
        // 원본 255-291행의 적용 결과: 기억 0 은 16000/1000, claude 는 sonnet, 완료 표시
        expect(t.db.maxContext).toBe(16000)
        expect(t.db.maxResponse).toBe(1000)
        expect(t.db.aiModel).toBe('claude-sonnet-4-6')
        expect(t.db.textTheme).toBe('highcontrast')
        expect(t.db.didFirstSetup).toBe(true)
        expect(t.theme).toHaveBeenCalled()
    })
})

describe('measureOverflow (원본 89-107행)', () => {
    it('아래에 더 남았으면 moreBelow 가 참이다. 끝까지 내렸으면 거짓이다', async () => {
        const t = setup()
        await t.run(WELCOME_RISU_ACTION.measureOverflow, null, { value: null, measures: { self: { scrollHeight: 900, scrollTop: 0, clientHeight: 300, scrollWidth: 0, scrollLeft: 0, offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, clientWidth: 0 } } })
        expect(t.state().moreBelow.get()).toBe(true)
        await t.run(WELCOME_RISU_ACTION.measureOverflow, null, { value: null, measures: { self: { scrollHeight: 900, scrollTop: 600, clientHeight: 300, scrollWidth: 0, scrollLeft: 0, offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, clientWidth: 0 } } })
        expect(t.state().moreBelow.get()).toBe(false)
    })
})

describe('DB 를 고치지 않는다고 적은 동작 (원본 그대로 확인)', () => {
    it('setInput, goBack 은 DB 를 바꾸지 않는다', async () => {
        const t = setup()
        await t.run(WELCOME_RISU_ACTION.selectLanguage, { code: 'en' })
        const before = JSON.stringify(t.db)
        await t.run(WELCOME_RISU_ACTION.setInput, null, 'x')
        await t.run(WELCOME_RISU_ACTION.goBack)
        expect(JSON.stringify(t.db)).toBe(before)
    })
})
