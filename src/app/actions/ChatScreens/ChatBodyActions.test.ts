// ChatBodyActions(원본 ChatBody.svelte 의 markParsing·checkImg)의 단위 시험.
// 기대값은 원본 코드(ChatBody.svelte 69-259)에서 구한다. 가짜는 바깥 세계(번역, 파싱 서비스, 알림, 시간)뿐이다.
import { describe, expect, it } from 'vitest'
import type { CbsConditions } from '../../../engine/contracts/cbs'
import type { simpleCharacterArgument } from '../../../domain/simpleCharacter'
import { createFakeDb, createTestSession } from '../../session/session.testkit'
import { chatState } from '../../chat/state'
import {
    chatBodyState,
    chatKeyOf,
    parseMessageBody,
    resolveBodyImages,
} from './ChatBodyActions'
import type { MessageBodyDeps, MessageBodyInput } from './ChatBodyActions'

function input(over: Partial<MessageBodyInput> = {}): MessageBodyInput {
    return {
        data: 'hello',
        name: 'Alice',
        charArg: null,
        chatID: 3,
        chatId: 'chat-a',
        reloadPointer: 0,
        totalLengthPointer: 0,
        requestedRevision: 0,
        firstMessage: false,
        role: 'char',
        ...over,
    }
}

interface FakeWorld {
    calls: { parse: { data: string, mode: string, cbs: CbsConditions }[], translate: { html: string, regenerate: boolean | undefined }[], post: string[], cbs: { text: string, arg: unknown }[] }
    alerts: Error[]
    sleeps: number[]
    defers: { ms: number, fn: () => void }[]
    translatingLog: boolean[]
}

function makeDeps(over: Partial<MessageBodyDeps> = {}, dbOver: Record<string, unknown> = {}): { deps: MessageBodyDeps, world: FakeWorld, db: ReturnType<typeof createFakeDb> } {
    const world: FakeWorld = {
        calls: { parse: [], translate: [], post: [], cbs: [] },
        alerts: [],
        sleeps: [],
        defers: [],
        translatingLog: [],
    }
    const db = createFakeDb({ translatorType: 'llm', translateBeforeHTMLFormatting: false, legacyTranslation: false, ...dbOver })
    const deps: MessageBodyDeps = {
        risuChatParser: (text, arg) => {
            world.calls.cbs.push({ text, arg })
            return `cbs(${text})`
        },
        parseMarkdown: async (data, _charArg, mode, _chatID, cbs) => {
            world.calls.parse.push({ data, mode, cbs })
            return `md(${data})`
        },
        postTranslationParse: async (data) => {
            world.calls.post.push(data)
            return `post(${data})`
        },
        translateHTML: async (h, _reverse, _charArg, _chatID, regenerate) => {
            world.calls.translate.push({ html: h, regenerate })
            return `tr(${h})`
        },
        getDb: () => ({
            translatorType: db.translatorType,
            translateBeforeHTMLFormatting: db.translateBeforeHTMLFormatting,
            legacyTranslation: db.legacyTranslation,
        }),
        alertError: (error) => { world.alerts.push(error) },
        sleep: async (ms) => { world.sleeps.push(ms) },
        defer: (fn, ms) => { world.defers.push({ ms, fn }) },
        ...over,
    }
    return { deps, world, db }
}

function session() {
    return createTestSession({ db: createFakeDb() })
}

// 메시지가 이미 그려진 뒤(원본: ChatBody 가 마운트된 뒤) 사용자가 번역 단추를 누른 상황을 만든다.
// 원본 ChatBody.svelte:77 의 비교 열쇠를 그린 것으로 두고, translated 만 켠다.
function clickTranslate(t: ReturnType<typeof session>, over: Partial<MessageBodyInput> = {}) {
    chatBodyState(t.session.local, 3).lastChatKey.set(chatKeyOf(input(over)))
    chatState(t.session.local, 3).translated.set(true)
}

describe('chatBodyState', () => {
    it('translating 은 메시지 번호마다 따로 있고 기본값은 거짓이다', () => {
        const t = session()
        expect(chatBodyState(t.session.local, 1).translating.get()).toBe(false)
        chatBodyState(t.session.local, 1).translating.set(true)
        expect(chatBodyState(t.session.local, 1).translating.get()).toBe(true)
        expect(chatBodyState(t.session.local, 2).translating.get()).toBe(false)
    })
})

describe('parseMessageBody: 기본(번역 없음)', () => {
    it('risuChatParser 를 거친 뒤 ParseMarkdown(notrim) 결과를 돌려준다', async () => {
        const t = session()
        const { deps, world } = makeDeps()
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        // 원본 Chat.svelte:256 (displaya): {chara: name, chatID: idx, rmVar: true, visualize: true, cbsConditions}
        expect(world.calls.cbs).toEqual([{
            text: 'hello',
            arg: { chara: 'Alice', chatID: 3, rmVar: true, visualize: true, cbsConditions: { firstmsg: false, chatRole: 'char' } },
        }])
        // 원본 ChatBody.svelte:156: ParseMarkdown(data, charArg, 'notrim', chatID, getCbsCondition())
        expect(world.calls.parse).toEqual([{ data: 'cbs(hello)', mode: 'notrim', cbs: { firstmsg: false, chatRole: 'char' } }])
        expect(out).toBe('md(cbs(hello))')
        // msgDisplay 는 CBS 결과(번역 캐시 열쇠가 쓰는 값)
        expect(chatState(t.session.local, 3).msgDisplay.get()).toBe('cbs(hello)')
    })

    it('firstMessage 와 role 은 CBS 조건이 된다', async () => {
        const t = session()
        const { deps, world } = makeDeps()
        await parseMessageBody(t.session.local, 0, input({ firstMessage: true, role: 'user' }), deps)
        expect(world.calls.cbs[0].arg).toMatchObject({ cbsConditions: { firstmsg: true, chatRole: 'user' } })
    })
})

// 원본 ChatBody.svelte:77-112 의 되돌림: 캐릭터나 채팅이 바뀌면 translated 를 결정값(자동 번역이 없으므로 꺼짐)으로 되돌린다.
describe('parseMessageBody: 캐릭터·채팅이 바뀌면 번역 표시를 되돌린다', () => {
    const NO_TRANSLATE_DB = { translatorType: 'google', legacyTranslation: true }

    it('다른 채팅으로 바꾸면 켜 둔 번역 표시가 꺼지고, 번역을 요청하지 않는다', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, NO_TRANSLATE_DB)
        const out = await parseMessageBody(t.session.local, 3, input({ chatId: 'chat-b' }), deps)
        expect(chatState(t.session.local, 3).translated.get()).toBe(false)
        expect(world.calls.translate).toEqual([])
        expect(world.calls.parse).toEqual([{ data: 'cbs(hello)', mode: 'notrim', cbs: { firstmsg: false, chatRole: 'char' } }])
        expect(out).toBe('md(cbs(hello))')
    })

    it('되돌림 값(ReloadGUIPointer 기반)이 바뀌면 켜 둔 번역 표시가 꺼진다 (원본 Chat.svelte:552 의 {#key})', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, NO_TRANSLATE_DB)
        await parseMessageBody(t.session.local, 3, input({ reloadPointer: 1 }), deps)
        expect(chatState(t.session.local, 3).translated.get()).toBe(false)
        expect(world.calls.translate).toEqual([])
    })

    it('다른 캐릭터로 바뀌면 켜 둔 번역 표시가 꺼진다', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, NO_TRANSLATE_DB)
        await parseMessageBody(t.session.local, 3, input({ charArg: 'Bob' }), deps)
        expect(chatState(t.session.local, 3).translated.get()).toBe(false)
        expect(world.calls.translate).toEqual([])
    })

    it('바뀐 채팅에서 같은 채팅을 다시 그려도 번역 표시는 꺼진 채이다', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, NO_TRANSLATE_DB)
        await parseMessageBody(t.session.local, 3, input({ chatId: 'chat-b' }), deps)
        await parseMessageBody(t.session.local, 3, input({ chatId: 'chat-b' }), deps)
        expect(chatState(t.session.local, 3).translated.get()).toBe(false)
        expect(world.calls.translate).toEqual([])
    })

    it('같은 채팅을 다시 그릴 때는 켜 둔 번역 표시가 그대로이다', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, NO_TRANSLATE_DB)
        await parseMessageBody(t.session.local, 3, input(), deps)
        expect(chatState(t.session.local, 3).translated.get()).toBe(true)
        expect(world.calls.translate).toEqual([{ html: 'md(cbs(hello))', regenerate: false }])
    })
})

describe('parseMessageBody: 번역 가지 (원본 113-154)', () => {
    it('llm + translateBeforeHTMLFormatting: 원본 글을 먼저 번역한 뒤 파싱한다 (원본 120-129)', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, { translatorType: 'llm', translateBeforeHTMLFormatting: true })
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        expect(world.sleeps).toEqual([100])
        // translateHTML(data, false, charArg, chatID, retranslate) — 원본 123
        expect(world.calls.translate).toEqual([{ html: 'cbs(hello)', regenerate: false }])
        // ParseMarkdown(번역 결과, charArg, 'notrim', ...) — 원본 125
        expect(world.calls.parse).toEqual([{ data: 'tr(cbs(hello))', mode: 'notrim', cbs: { firstmsg: false, chatRole: 'char' } }])
        expect(out).toBe('md(tr(cbs(hello)))')
    })

    it('legacyTranslation 아님: pretranslate 파싱 뒤 번역하고 postTranslationParse 를 거친다 (원본 130-138)', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, { translatorType: 'google', translateBeforeHTMLFormatting: false, legacyTranslation: false })
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        expect(world.calls.parse).toEqual([{ data: 'cbs(hello)', mode: 'pretranslate', cbs: { firstmsg: false, chatRole: 'char' } }])
        expect(world.calls.translate).toEqual([{ html: 'md(cbs(hello))', regenerate: false }])
        expect(world.calls.post).toEqual(['tr(md(cbs(hello)))'])
        expect(out).toBe('post(tr(md(cbs(hello))))')
    })

    it('legacyTranslation: notrim 파싱 뒤 번역만 한다 (원본 139-147)', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, { translatorType: 'google', legacyTranslation: true })
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        expect(world.calls.parse).toEqual([{ data: 'cbs(hello)', mode: 'notrim', cbs: { firstmsg: false, chatRole: 'char' } }])
        expect(world.calls.translate).toEqual([{ html: 'md(cbs(hello))', regenerate: false }])
        expect(world.calls.post).toEqual([])
        expect(out).toBe('tr(md(cbs(hello)))')
    })

    it('retranslate 가 참이면 translateHTML 에 regenerate 로 넘긴다 (원본 123·133·142의 retranslate 인자)', async () => {
        const t = session()
        chatState(t.session.local, 3).retranslate.set(true)
        const { deps, world } = makeDeps({}, { translatorType: 'google', legacyTranslation: true })
        await parseMessageBody(t.session.local, 3, input(), deps)
        expect(world.calls.translate[0].regenerate).toBe(true)
    })

    it('번역 앞뒤로 translating 을 켜고 끄고, retranslate 는 지연된 쓰기로 끈다 (원본 122-124, 149-151)', async () => {
        const t = session()
        chatState(t.session.local, 3).retranslate.set(true)
        const body = chatBodyState(t.session.local, 3)
        const { deps, world } = makeDeps({
            translateHTML: async (h) => {
                world.translatingLog.push(body.translating.get())
                return `tr(${h})`
            },
        }, { translatorType: 'google', legacyTranslation: true })
        await parseMessageBody(t.session.local, 3, input(), deps)
        // translateHTML 이 도는 동안 translating 은 참
        expect(world.translatingLog).toEqual([true])
        expect(body.translating.get()).toBe(false)
        // retranslate 는 defer(10)로 끈다
        expect(world.defers).toHaveLength(1)
        expect(world.defers[0].ms).toBe(10)
        expect(chatState(t.session.local, 3).retranslate.get()).toBe(true)
        world.defers[0].fn()
        expect(chatState(t.session.local, 3).retranslate.get()).toBe(false)
    })
})

describe('parseMessageBody: 재시도 (원본 161-176)', () => {
    it('파싱이 계속 실패하면 네 번째까지 재시도한 뒤 알리고 원본 글을 돌려준다', async () => {
        const t = session()
        let count = 0
        const { deps, world } = makeDeps({
            parseMarkdown: async () => {
                count++
                throw new Error(`boom${count}`)
            },
        })
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        expect(count).toBe(4)
        expect(world.alerts).toHaveLength(1)
        expect(world.alerts[0].message).toBe('Error while parsing chat message: boom4')
        // 원본 169: return data (재시도 때마다 넘어간 data. 여기서는 CBS 결과)
        expect(out).toBe('cbs(hello)')
    })

    it('세 번째 재시도에서 성공하면 그 결과를 돌려주고 알리지 않는다', async () => {
        const t = session()
        let count = 0
        const { deps, world } = makeDeps({
            parseMarkdown: async (data) => {
                count++
                if (count < 4) {
                    throw new Error('boom')
                }
                return `ok(${data})`
            },
        })
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        expect(count).toBe(4)
        expect(world.alerts).toHaveLength(0)
        expect(out).toBe('ok(cbs(hello))')
    })

    it('번역 가지에서 실패해도 같은 방식으로 재시도한다', async () => {
        const t = session()
        clickTranslate(t)
        let count = 0
        const { deps, world } = makeDeps({
            translateHTML: async (h) => {
                count++
                if (count < 2) {
                    throw new Error('tr boom')
                }
                return `tr(${h})`
            },
        }, { translatorType: 'google', legacyTranslation: true })
        const out = await parseMessageBody(t.session.local, 3, input(), deps)
        expect(count).toBe(2)
        expect(world.alerts).toHaveLength(0)
        expect(out).toBe('tr(md(cbs(hello)))')
    })
})

describe('resolveBodyImages (원본 checkImg 184-259)', () => {
    const base = {
        newImageHandlingBeta: true,
        currentCharacter: { prebuiltAssetStyle: 'flat', additionalAssets: [] as [string, string, string][] },
        getModuleAssets: () => [] as [string, string, string][],
        getFileSrc: async (p: string) => `/file/${p}`,
        language: 'en',
    }

    it('newImageHandlingBeta 가 거짓이면 그대로 둔다 (원본 185-187)', async () => {
        const html = '<img src="a.png">'
        expect(await resolveBodyImages(html, { ...base, newImageHandlingBeta: false })).toBe(html)
    })

    it('data:·http: 등으로 시작하는 그림과 noimage 그림은 건드리지 않는다 (원본 188)', async () => {
        const html = '<img src="data:image/png;base64,x"><img src="https://a/b.png"><img src="c.png" noimage="true">'
        expect(await resolveBodyImages(html, base)).toBe(html)
    })

    it('이름이 정확히 같으면 src 를 파일 주소로 바꾸고 class 를 더한다 (원본 214-221)', async () => {
        const deps = { ...base, currentCharacter: { prebuiltAssetStyle: 'flat', additionalAssets: [['Hero', 'p1', 'png'] as [string, string, string]] } }
        const out = await resolveBodyImages('<img src="hero.png">', deps)
        expect(out).toBe('<img src="/file/p1" class="root-loaded-image root-loaded-image-flat">')
    })

    it('이름이 가까우면 prefix 후보 가운데 거리가 가장 가까운 것으로 바꾸고, class 가 없을 때만 더한다 (원본 227-252)', async () => {
        const deps = { ...base, currentCharacter: { prebuiltAssetStyle: 'flat', additionalAssets: [['hero_smile', 'p2', 'png'] as [string, string, string]] } }
        const out = await resolveBodyImages('<img src="hero_smile.png">', deps)
        expect(out).toBe('<img src="/file/p2" class="root-loaded-image root-loaded-image-flat">')
        // class 가 이미 있으면 더하지 않는다
        const out2 = await resolveBodyImages('<img src="hero_smile.png" class="x">', deps)
        expect(out2).toBe('<img src="/file/p2" class="x">')
    })

    it('못 찾으면 noimage 를 단다 (원본 254-256)', async () => {
        const out = await resolveBodyImages('<img src="nothing_here.png">', base)
        expect(out).toBe('<img src="nothing_here.png" noimage="true">')
    })

    it('이름이 200자를 넘거나 : 가 있으면 noimage (원본 206-212)', async () => {
        const long = 'a'.repeat(201) + '.png'
        expect(await resolveBodyImages(`<img src="${long}">`, base)).toBe(`<img src="${long}" noimage="true">`)
        expect(await resolveBodyImages('<img src="a:b.png">', base)).toBe('<img src="a:b.png" noimage="true">')
    })

    it('이름이 3자보다 짧으면 noimage (원본 223-226)', async () => {
        expect(await resolveBodyImages('<img src="ab">', base)).toBe('<img src="ab" noimage="true">')
    })

    it('모듈 에셋도 후보가 된다 (원본 193)', async () => {
        const deps = { ...base, getModuleAssets: () => [['ModPic', 'm1', 'png'] as [string, string, string]] }
        const out = await resolveBodyImages('<img src="modpic.png">', deps)
        expect(out).toBe('<img src="/file/m1" class="root-loaded-image root-loaded-image-flat">')
    })

    it('이미 noimage 가 붙은 그림은 다시 처리하지 않는다 (원본 188의 :not([noimage])', async () => {
        const html = '<img src="zzz.png" noimage="true">'
        expect(await resolveBodyImages(html, base)).toBe(html)
    })
})

// 원본 ChatBody.svelte:77-112 (자동 번역 결정)은 옮기지 않는다. AGENTS.md 제외하는 기능 > 자동 번역에 따라,
// 자동 번역이 켜진 데이터에서도 화면이 그려질 때 번역 요청도 캐시 조회도 하지 않는다.
// 캐시 조회는 DB 의 번역 캐시 함수를 가리는 대신, 번역 열쇠를 만드는 ParseMarkdown 호출(pretranslate·notrim 두 번째 호출)이 없는지로 본다.
describe('parseMessageBody: 자동 번역이 켜져 있어도 스스로 번역하지 않는다 (AGENTS.md 제외하는 기능 > 자동 번역)', () => {
    const variants: { name: string, db: Record<string, unknown> }[] = [
        { name: 'llm 캐시만 쓰기', db: { translatorType: 'llm', autoTranslate: true, autoTranslateCachedOnly: true } },
        { name: 'llm 전부 번역', db: { translatorType: 'llm', autoTranslate: true, autoTranslateCachedOnly: false } },
        { name: '구글 번역', db: { translatorType: 'google', autoTranslate: true, autoTranslateCachedOnly: true } },
    ]
    for (const v of variants) {
        for (const before of [false, true]) {
            for (const legacy of [false, true]) {
                it(`${v.name}, translateBeforeHTMLFormatting=${before}, legacyTranslation=${legacy}: 번역 요청 0번, 본문 파싱 1번, translated 는 꺼짐`, async () => {
                    const t = session()
                    const { deps, world } = makeDeps({}, { ...v.db, translateBeforeHTMLFormatting: before, legacyTranslation: legacy })
                    const out = await parseMessageBody(t.session.local, 3, input(), deps)
                    expect(world.calls.translate).toEqual([])
                    expect(world.calls.post).toEqual([])
                    // 열쇠 계산용 ParseMarkdown 호출이 없고, 본문 파싱 한 번만 있다(원본 mode 는 notrim)
                    expect(world.calls.parse).toEqual([{ data: 'cbs(hello)', mode: 'notrim', cbs: { firstmsg: false, chatRole: 'char' } }])
                    expect(chatState(t.session.local, 3).translated.get()).toBe(false)
                    expect(out).toBe('md(cbs(hello))')
                })
            }
        }
    }

    it('같은 메시지를 다시 그려도 번역하지 않는다', async () => {
        const t = session()
        const { deps, world } = makeDeps({}, variants[0].db)
        await parseMessageBody(t.session.local, 3, input(), deps)
        await parseMessageBody(t.session.local, 3, input(), deps)
        expect(world.calls.translate).toEqual([])
        expect(chatState(t.session.local, 3).translated.get()).toBe(false)
    })

    it('사용자가 번역 단추로 켠 번역은 그대로 돈다 (자동 번역과 무관하다)', async () => {
        const t = session()
        clickTranslate(t)
        const { deps, world } = makeDeps({}, { ...variants[0].db, translateBeforeHTMLFormatting: false, legacyTranslation: false })
        await parseMessageBody(t.session.local, 3, input(), deps)
        expect(world.calls.translate).toEqual([{ html: 'md(cbs(hello))', regenerate: false }])
        expect(chatState(t.session.local, 3).translated.get()).toBe(true)
    })
})
