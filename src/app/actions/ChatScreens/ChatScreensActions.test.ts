import { describe, expect, it } from 'vitest'
import { createChatTestEnv, userMsg, charMsg } from '../../chat/chat.testkit'
import type { ChatTestEnv } from '../../chat/chat.testkit'
import { createActionRegistry } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { ELEMENT_MEASURE_KEYS, WINDOW_MEASURE_KEYS } from '../core/args'
import { registerChatScreensActions } from './index'
import { ASSET_INPUT_ACTION } from './AssetInputActions'
import { CHAT_SCREEN_ACTION, chatScreenState } from './ChatScreenActions'
import { DEFAULT_CHAT_ACTION as A, defaultChatViewState } from './DefaultChatScreenActions'
import type { ChatScreensActionDeps } from './deps'
import { RESIZE_BOX_ACTION } from './ResizeBoxActions'
import { TRANSITION_IMAGE_ACTION, transitionImageState } from './TransitionImageActions'

function element(patch: Record<string, number> = {}) {
    return Object.fromEntries(ELEMENT_MEASURE_KEYS.map((key) => [key, patch[key] ?? 0]))
}
function windowMeasure(patch: Record<string, number> = {}) {
    return Object.fromEntries(WINDOW_MEASURE_KEYS.map((key) => [key, patch[key] ?? 0]))
}
function textInput(value: string, scrollHeight = 60) {
    return { value, measures: { self: element({ scrollHeight }) } }
}
function key(key: string, extra: Record<string, unknown> = {}) {
    return { fields: { key, ctrlKey: false, shiftKey: false, isComposing: false, ...extra } }
}

interface Setup extends ReturnType<typeof createChatTestEnv> {
    registry: ActionRegistry
    actionDeps: ChatScreensActionDeps
    calls: { screenshots: number, latest: number, messages: number[] }
    run(name: string, args?: unknown, input?: unknown): Promise<void>
}
function setup(): Setup {
    const env = createChatTestEnv({ characters: undefined })
    env.session.stores.selectedCharID.set(0)
    const registry = createActionRegistry({ logger: env.t.logger })
    const calls = { screenshots: 0, latest: 0, messages: [] as number[] }
    const deps: ChatScreensActionDeps = {
        logger: env.t.logger,
        getDatabase: () => env.db,
        chat: () => env.use,
        pickFiles: async () => [],
        saveAsset: async (_data, _id, extension) => `assets/saved.${extension ?? 'png'}`,
        screenShot: async () => { calls.screenshots++ },
        scrollToLatestMessage: () => { calls.latest++ },
        scrollToMessage: async (_session, index) => { calls.messages.push(index) },
    }
    registerChatScreensActions(registry, deps)
    return Object.assign(env, {
        registry, actionDeps: deps, calls,
        async run(name: string, args: unknown = null, input: unknown = null) {
            const result = registry.start(env.session, name, args, input)
            expect(result.status).toBe('started')
            if (result.status === 'started') await result.done
        },
    })
}

describe('DefaultChatScreen 입력 동작', () => {
    it('글과 측정한 높이를 저장하고 Enter 조건으로 본다', async () => {
        const t = setup()
        t.db.sendWithEnter = true
        await t.run(A.setMessageInput, null, textInput('hello', 72))
        expect(t.use.ctx.screen().messageInput.get()).toBe('hello')
        expect(defaultChatViewState(t.session.local).inputHeight.get()).toBe('72px')
        await t.run(A.keydown, null, key('Enter'))
        expect(t.ai.calls).toHaveLength(1)
        expect(t.use.ctx.screen().messageInput.get()).toBe('')
    })

    it('조합 중이거나 보내기 조건이 아닌 shift+Enter 는 보내지 않는다', async () => {
        const t = setup()
        t.db.sendWithEnter = true
        await t.run(A.setMessageInput, null, 'one')
        await t.run(A.keydown, null, key('Enter', { isComposing: true }))
        await t.run(A.keydown, null, key('Enter', { shiftKey: true }))
        expect(t.ai.calls).toHaveLength(0)
        t.db.sendWithEnter = false
        await t.run(A.keydown, null, key('Enter', { shiftKey: true }))
        expect(t.ai.calls).toHaveLength(1)
    })

    it('그림 파일만 붙여 넣기 처리한다', async () => {
        const t = setup()
        const posted: string[] = []
        t.deps.postChatFile = async (query) => {
            if (typeof query === 'string') return null
            posted.push(query.name)
            return [{ type: 'asset' as const, data: `inlay:${query.name}` }]
        }
        await t.run(A.postPastedFile, null, { files: [
            { name: 'a.png', type: 'image/png', bytes: new Uint8Array([1]) },
            { name: 'b.txt', type: 'text/plain', bytes: new Uint8Array([2]) },
        ] })
        expect(posted).toEqual(['a.png'])
        expect(t.use.ctx.screen().fileInput.get()).toEqual(['inlay:a.png'])
    })

    it('메뉴와 모듈 창을 열고 채팅 목록에서는 modules 를 만들지 않는다', async () => {
        const t = setup()
        delete t.use.ctx.chat().modules
        await t.run(A.toggleMenu)
        expect(t.use.ctx.screen().openMenu.get()).toBe(true)
        await t.run(A.openChatList, { ref: { name: CHAT_SCREEN_ACTION.setOpenChatList } })
        expect(t.use.ctx.screen().openMenu.get()).toBe(false)
        expect(t.use.ctx.chat().modules).toBeUndefined()
        expect(chatScreenState(t.session.local).openChatList.get()).toBe(true)
        await t.run(A.openModuleList, { ref: { name: CHAT_SCREEN_ACTION.setOpenModuleList } })
        expect(t.use.ctx.chat().modules).toEqual([])
        expect(chatScreenState(t.session.local).openModuleList.get()).toBe(true)
    })
})

describe('작은 컴포넌트 동작', () => {
    it('ResizeBox 는 포인터 이동만큼 크기를 바꾸고 끝낸다', async () => {
        const t = setup()
        await t.run(RESIZE_BOX_ACTION.handleStart, null, { fields: { clientX: 100, clientY: 100 } })
        await t.run(RESIZE_BOX_ACTION.handleMove, null, {
            fields: { clientX: 90, clientY: 120 },
            measures: { window: windowMeasure({ innerWidth: 1000, innerHeight: 800 }) },
        })
        expect(t.session.stores.ViewBoxsize.get()).toEqual({ width: 202, height: 212 })
        await t.run(RESIZE_BOX_ACTION.handleEnd)
        const before = t.session.stores.ViewBoxsize.get()
        await t.run(RESIZE_BOX_ACTION.handleMove, null, {
            fields: { clientX: 10, clientY: 20 }, measures: { window: windowMeasure({ innerWidth: 1000, innerHeight: 800 }) },
        })
        expect(t.session.stores.ViewBoxsize.get()).toEqual(before)
    })

    it('TransitionImage 는 이전 그림을 애니메이션 동안 보존한다', async () => {
        const t = setup()
        await t.run(TRANSITION_IMAGE_ACTION.processSrc, { instance: 'x', src: ['a'], style: 'normal' })
        await t.run(TRANSITION_IMAGE_ACTION.processSrc, { instance: 'x', src: ['b'], style: 'normal' })
        let state = transitionImageState(t.session.local, 'x', { src: [], style: 'normal' })
        expect(state.currentSrc.get()).toEqual(['b'])
        expect(state.oldSrc.get()).toEqual(['a'])
        expect(state.showOldImage.get()).toBe(true)
        await t.run(TRANSITION_IMAGE_ACTION.handleTransitionEnd, { instance: 'x' })
        state = transitionImageState(t.session.local, 'x', { src: [], style: 'normal' })
        expect(state.showOldImage.get()).toBe(false)
    })

    it('AssetInput 추가는 저장한 에셋을 캐릭터에 넣고 선택은 입력칸에 넣는다', async () => {
        const t = setup()
        t.actionDeps.pickFiles = async () => [{ name: 'sticker.PNG', data: new Uint8Array([1]) }]
        await t.run(ASSET_INPUT_ACTION.addAsset)
        const char = t.use.ctx.char()
        expect(char.type === 'character' ? char.additionalAssets : null).toEqual([['sticker.PNG', 'assets/saved.png', 'png']])
        await t.run(ASSET_INPUT_ACTION.select, ['sticker.PNG', 'assets/saved.png', 'png'])
        expect(t.use.ctx.screen().messageInput.get()).toContain("{{img::sticker.PNG}}")
    })

    it('스크롤이 위이면 더 불러오고 아래이면 새 메시지 표시를 지운다', async () => {
        const t = setup()
        t.use.ctx.chat().message = [userMsg('a'), charMsg('b'), charMsg('c')]
        t.use.ctx.screen().loadPages.set(1)
        await t.run(A.onChatScrolled, null, { measures: { self: element({ scrollHeight: 1000, clientHeight: 400, scrollTop: -550 }) } })
        expect(t.use.ctx.screen().loadPages.get()).toBeGreaterThan(1)
        t.use.ctx.screen().showNewMessageButton.set(true)
        await t.run(A.onChatScrolled, null, { measures: { self: element({ scrollHeight: 1000, clientHeight: 400, scrollTop: 0 }) } })
        expect(t.use.ctx.screen().showNewMessageButton.get()).toBe(false)
    })

    it('자동 제안을 끄면 진행 중 요청을 취소한다', async () => {
        const t = setup()
        t.db.useAutoSuggestions = true
        const controller = new AbortController()
        t.use.ctx.rt.suggestionAbortController = controller
        await t.run(A.toggleAutoSuggestions)
        expect(t.db.useAutoSuggestions).toBe(false)
        expect(controller.signal.aborted).toBe(true)
    })
})
