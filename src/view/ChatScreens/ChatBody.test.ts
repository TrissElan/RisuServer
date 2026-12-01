// ChatBody 화면(원본 ChatBody.svelte 템플릿 273-281)의 단위 시험.
// 본문 파싱은 진짜 src/engine/render 를 쓰고(마크다운·코드·수식·생각·인레이가 진짜로 그려진다),
// 번역·알림 같은 바깥 세계만 가짜로 바꾼다. 기대값은 원본 코드에서 구한다.
import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createRenderer } from '../../engine/render/renderer'
import type { RenderContext } from '../../engine/render/types'
import { normalizeDatabase } from '../../domain/normalize'
import { createPresetTemplate } from '../../domain/preset'
import type { Database } from '../../domain/database'
import { chatState } from '../../app/chat'
import { testChar } from '../../app/chat/chat.testkit'
import { createTestView } from '../core/view.testkit'
import { ChatBody, chatBodyServices } from './ChatBody'
import type { ChatBodyProps, ChatBodyServiceExtension } from './ChatBody'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'

const jsdomWin = createJsdomWindow()

function renderCtx(over: Partial<RenderContext> = {}): RenderContext {
    return {
        settings: { assetMaxDifference: 2 } as RenderContext['settings'],
        strings: { error: 'Error', cot: 'Chain of Thoughts', toolCalled: "Tool '{{tool}}' Called" },
        clientInfo: { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'UTC' },
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        parseCbs: (t) => t,
        findCharacterById: () => { throw new Error('unused') },
        currentCharacter: { image: '' } as RenderContext['currentCharacter'],
        getUserIcon: () => '',
        getModuleAssets: () => [],
        getFileSrc: async (p) => 'SRC:' + p,
        inlays: { get: async () => null, createUrl: () => '' },
        runDisplayScripts: async (_c, d) => ({ data: d }),
        ...over,
    }
}

interface World {
    translateCalls: { html: string, regenerate: boolean | undefined }[]
    alerts: Error[]
}

function setup(dbOver: Record<string, unknown> = {}, renderOver: Partial<RenderContext> = {}) {
    const normalized = normalizeDatabase({ characters: [], useAutoSuggestions: false, ...dbOver } as unknown as Database, createPresetTemplate())
    const t = createTestView({ db: normalized })
    const renderer = createRenderer({ window: jsdomWin })
    const rctx = renderCtx(renderOver)
    const world: World = { translateCalls: [], alerts: [] }
    const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatBodyServiceExtension>
    slots.risuChatParser = (text) => text
    const parseMarkdown: ChatBodyServiceExtension['parseMarkdown'] = (data, charArg, mode, chatID, cbs) => renderer.parseMarkdown(rctx, data, charArg, mode, chatID, cbs)
    slots.parseMarkdown = parseMarkdown
    slots.postTranslationParse = (data) => renderer.postTranslationParse(rctx, data)
    slots.trimMarkdown = (data) => renderer.trimMarkdown(rctx, data)
    slots.addMetadataToElement = (data, modelShortName) => renderer.addMetadataToElement(rctx, data, modelShortName)
    slots.translateHTML = async (h, _r, _c, _id, regenerate) => {
        world.translateCalls.push({ html: h, regenerate })
        return `<p>tr:${h}</p>`
    }
    slots.getModuleAssets = () => []
    t.session.stores.selectedCharID.set(0)
    return { ...t, world, renderer, rctx }
}

function props(over: Partial<ChatBodyProps> = {}): ChatBodyProps {
    return {
        role: 'char',
        translated: false,
        translating: false,
        retranslate: false,
        modelShortName: '',
        ...over,
    }
}

async function render(t: ReturnType<typeof setup>, p: ChatBodyProps): Promise<string> {
    return (await ChatBody(p, t.ctx)).html
}

describe('ChatBody: raw streaming (원본 67, 273-274)', () => {
    it('renderRawStreaming 이면 rawStreamingText 를 이스케이프해 span 안에 넣는다', async () => {
        const t = setup()
        const out = await render(t, props({ renderRawStreaming: true, rawStreamingText: '<b>x</b>\nnew' }))
        expect(out).toBe('<span class="whitespace-pre-wrap">&lt;b&gt;x&lt;/b&gt;\nnew</span>')
    })

    it('번역 보기가 켜져 있으면 raw streaming 을 그리지 않고 파싱한다 (원본 67)', async () => {
        const t = setup()
        // 원본과 같은 순서: 먼저 그리고, 사용자가 번역 단추를 눌러 번역 표시를 켠 뒤, 다시 그린다.
        await render(t, props({ msgDisplay: 'body' }))
        chatState(t.session.local, 0).translated.set(true)
        const out = await render(t, props({ renderRawStreaming: true, rawStreamingText: 'raw', msgDisplay: 'body' }))
        expect(out).not.toContain('whitespace-pre-wrap')
        expect(out).toContain('tr:')
    })
})

describe('ChatBody: 본문 파싱 결과 (원본 277-279)', () => {
    it('마크다운은 ParseMarkdown→trimMarkdown 을 거쳐 나온다', async () => {
        const t = setup()
        const out = await render(t, props({ msgDisplay: '**bold**' }))
        expect(out).toBe('<p><strong>bold</strong></p>\n')
    })

    it('코드는 강조를 거친다', async () => {
        const t = setup()
        const out = await render(t, props({ msgDisplay: '```js\nconst a = 1;\n```' }))
        expect(out).toContain('hljs')
        expect(out).toContain('hljs-keyword')
    })

    it('HTML 은 정화를 거친다(위험한 속성은 없다)', async () => {
        const t = setup()
        const out = await render(t, props({ msgDisplay: '<img src=x onerror=alert(1)>' }))
        expect(out).not.toContain('onerror')
    })

    it('생각(<Thoughts>)은 details 로 접힌다', async () => {
        const t = setup()
        const out = await render(t, props({ msgDisplay: '<Thoughts>secret</Thoughts>open' }))
        expect(out).toContain('<details><summary>Chain of Thoughts</summary>secret</details>')
        expect(out).toContain('open')
    })

    it('수식은 katex 로 나온다', async () => {
        const t = setup()
        const out = await render(t, props({ msgDisplay: '$$x^2$$' }))
        expect(out).toContain('katex')
    })

    it('인레이는 그림 주소로 바뀐다', async () => {
        const t = setup({}, {
            inlays: {
                get: async () => ({ type: 'image', data: 'x' }),
                createUrl: (id) => `blob:${id}`,
            },
        })
        const out = await render(t, props({ msgDisplay: '{{inlay::a1}}' }))
        expect(out).toContain('<img src="blob:a1"')
    })

    it('addMetadataToElement 에 modelShortName 을 넘긴다', async () => {
        const t = setup()
        const seen: string[] = []
        const slots = chatBodyServices(t.ctx)
        const orig = slots.addMetadataToElement
        slots.addMetadataToElement = (data, modelShortName) => {
            seen.push(modelShortName)
            return orig(data, modelShortName)
        }
        await render(t, props({ msgDisplay: 'x', modelShortName: 'GPT-X' }))
        expect(seen).toEqual(['GPT-X'])
    })
})

// 원본 charArg(simpleCharacterArgument). 문자열 이름이 아니라 캐릭터 객체로 준다.
const charA: simpleCharacterArgument = { type: 'simple', customscript: [], chaId: 'A' }
const charB: simpleCharacterArgument = { type: 'simple', customscript: [], chaId: 'B' }

describe('ChatBody: 번역 (원본 113-154)', () => {
    it('translated 면 번역 결과를 그린다', async () => {
        const t = setup()
        await render(t, props({ msgDisplay: 'hello' }))
        chatState(t.session.local, 0).translated.set(true)
        const out = await render(t, props({ msgDisplay: 'hello' }))
        expect(t.world.translateCalls).toHaveLength(1)
        expect(out).toContain('tr:')
    })

    it('같은 캐릭터·같은 메시지에서는 켜진 번역 표시가 남는다 (원본 77-112 의 되돌림 열쇠)', async () => {
        const t = setup()
        await render(t, props({ character: charA, msgDisplay: 'hello' }))
        chatState(t.session.local, 0).translated.set(true)
        const first = await render(t, props({ character: charA, msgDisplay: 'hello' }))
        const second = await render(t, props({ character: charA, msgDisplay: 'hello' }))
        expect(first).toContain('tr:')
        expect(second).toContain('tr:')
        expect(chatState(t.session.local, 0).translated.get()).toBe(true)
        expect(t.world.translateCalls).toHaveLength(2)
    })

    it('캐릭터가 바뀌면 번역 표시를 끈다, 그리기 전에 되돌려 원시 스트리밍을 고른다 (원본 77-112, 67)', async () => {
        const t = setup()
        await render(t, props({ character: charA, msgDisplay: 'hello' }))
        chatState(t.session.local, 0).translated.set(true)
        const out = await render(t, props({ character: charB, renderRawStreaming: true, rawStreamingText: 'raw', msgDisplay: 'hello' }))
        expect(out).toBe('<span class="whitespace-pre-wrap">raw</span>')
        expect(chatState(t.session.local, 0).translated.get()).toBe(false)
        expect(t.world.translateCalls).toHaveLength(0)
    })

    // 원본 Chat.svelte:552 의 {#key} 는 채팅이 바뀌면 ChatBody 를 새로 만든다. 같은 캐릭터, 같은 메시지 번호라도 채팅만 바뀌면 번역 표시가 꺼지고 번역을 요청하지 않는다.
    it('같은 캐릭터에서 채팅만 바꾸면 켜 둔 번역 표시가 꺼지고 번역을 요청하지 않는다 (원본 Chat.svelte:552, ChatBody.svelte:77)', async () => {
        const t = setup({ characters: [testChar('Alice')] })
        const char = t.ctx.getDatabase()!.characters[0]
        char.chats[0].id = 'chat-a'
        char.chats.push({ ...char.chats[0], id: 'chat-b', name: 'Chat B', message: [] })
        await render(t, props({ msgDisplay: 'hello' }))
        chatState(t.session.local, 0).translated.set(true)
        char.chatPage = 1
        await render(t, props({ msgDisplay: 'hello' }))
        expect(chatState(t.session.local, 0).translated.get()).toBe(false)
        expect(t.world.translateCalls).toHaveLength(0)
    })

    it('번역하지 않으면 translateHTML 을 부르지 않는다', async () => {
        const t = setup()
        await render(t, props({ msgDisplay: 'hello' }))
        expect(t.world.translateCalls).toHaveLength(0)
    })

    // AGENTS.md 제외하는 기능 > 자동 번역: 자동 번역이 켜진 데이터에서도 화면이 그려질 때 번역하지 않는다
    for (const cachedOnly of [true, false]) {
        it(`자동 번역이 켜져 있어도(캐시만 쓰기=${cachedOnly}) 그릴 때 번역하지 않는다`, async () => {
            const t = setup({ translator: 'ko', translatorType: 'llm', autoTranslate: true, autoTranslateCachedOnly: cachedOnly })
            const out = await render(t, props({ msgDisplay: 'hello' }))
            expect(t.world.translateCalls).toHaveLength(0)
            expect(chatState(t.session.local, 0).translated.get()).toBe(false)
            expect(out).not.toContain('tr:')
        })
    }
})

// 원본 Chat.svelte:537 의 totalLengthPointer = (idx > totalLength - 6) ? totalLength : 0. 이 값이 {#key} 열쇠(Chat.svelte:552)에 들어간다.
describe('ChatBody: 마지막 6개 메시지의 메시지 수 변화 (원본 Chat.svelte:537, 552)', () => {
    it('마지막 6개 안의 메시지에서 메시지가 하나 늘면 번역 표시가 꺼지고 번역을 요청하지 않는다', async () => {
        const t = setup()
        await render(t, props({ idx: 7, totalLength: 10, msgDisplay: 'hello' }))
        chatState(t.session.local, 7).translated.set(true)
        const out = await render(t, props({ idx: 7, totalLength: 11, msgDisplay: 'hello' }))
        expect(chatState(t.session.local, 7).translated.get()).toBe(false)
        expect(out).not.toContain('tr:')
        expect(t.world.translateCalls).toHaveLength(0)
    })

    it('마지막 6개 밖의 메시지는 메시지 수가 늘어도 번역 표시가 꺼지지 않는다', async () => {
        const t = setup()
        await render(t, props({ idx: 3, totalLength: 10, msgDisplay: 'hello' }))
        chatState(t.session.local, 3).translated.set(true)
        const out = await render(t, props({ idx: 3, totalLength: 11, msgDisplay: 'hello' }))
        expect(chatState(t.session.local, 3).translated.get()).toBe(true)
        expect(out).toContain('tr:')
        expect(t.world.translateCalls).toHaveLength(1)
    })

    it('메시지 수가 그대로면 마지막 6개 안이어도 번역 표시가 꺼지지 않는다', async () => {
        const t = setup()
        await render(t, props({ idx: 7, totalLength: 10, msgDisplay: 'hello' }))
        chatState(t.session.local, 7).translated.set(true)
        const out = await render(t, props({ idx: 7, totalLength: 10, msgDisplay: 'hello' }))
        expect(chatState(t.session.local, 7).translated.get()).toBe(true)
        expect(out).toContain('tr:')
    })

    it('경계: idx 가 totalLength - 6 이면 밖, totalLength - 5 이면 안이다', async () => {
        // 원본 식으로 idx 4 (4 > 10 - 6 = 4 거짓) 는 밖, idx 5 (5 > 4 참) 는 안이다.
        const outside = setup()
        await render(outside, props({ idx: 4, totalLength: 10, msgDisplay: 'hello' }))
        chatState(outside.session.local, 4).translated.set(true)
        await render(outside, props({ idx: 4, totalLength: 11, msgDisplay: 'hello' }))
        expect(chatState(outside.session.local, 4).translated.get()).toBe(true)

        const inside = setup()
        await render(inside, props({ idx: 5, totalLength: 10, msgDisplay: 'hello' }))
        chatState(inside.session.local, 5).translated.set(true)
        await render(inside, props({ idx: 5, totalLength: 11, msgDisplay: 'hello' }))
        expect(chatState(inside.session.local, 5).translated.get()).toBe(false)
    })
})

describe('ChatBody: 그림 주소 해석 (원본 checkImg)', () => {
    it('newImageHandlingBeta 면 본문 안 그림을 에셋으로 바꾼다', async () => {
        const t = setup({ newImageHandlingBeta: true })
        const slots = chatBodyServices(t.ctx)
        slots.getModuleAssets = () => [['Hero', 'p1', 'png']]
        t.services.getFileSrc = async (p) => 'SRC:' + p
        const out = await render(t, props({ msgDisplay: '<img src="hero.png">' }))
        expect(out).toContain('src="SRC:p1"')
        expect(out).toContain('root-loaded-image')
    })

    it('켜져 있지 않으면 그림을 건드리지 않는다', async () => {
        const t = setup()
        const out = await render(t, props({ msgDisplay: '<img src="hero.png">' }))
        expect(out).toContain('src="hero.png"')
        expect(out).not.toContain('root-loaded-image')
    })
})

describe('ChatBody: 상태 읽기', () => {
    it('renderRevision 은 인자로 받고, 없으면 chatState.chatBodyRevision 을 쓴다', async () => {
        const t = setup()
        await render(t, props({ msgDisplay: 'x' }))
        chatState(t.session.local, 0).chatBodyRevision.set(7)
        chatState(t.session.local, 0).translated.set(true)
        // 번역 가지가 도는지로 읽은 값을 확인한다(retranslate 인자에 renderRevision 이 안 들어가므로
        // 번역이 도는 것 자체가 상태를 읽었다는 확인이다).
        const out = await render(t, props({ msgDisplay: 'x' }))
        expect(out).toContain('tr:')
    })
})
