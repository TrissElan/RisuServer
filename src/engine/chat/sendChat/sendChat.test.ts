// sendChat 을 처음부터 끝까지 돌린다(원본 index.svelte.ts:99-2207). 바깥 호출은 가짜로 바꾸고, 채팅에 저장된 메시지·바깥으로 넘긴 요청 인자·단계 표시·알림을
// 원본 코드(1547-2207)를 줄 단위로 읽어 손으로 구한 기대값과 비교한다.
import { describe, expect, test, vi } from 'vitest'
import type { requestDataResponse } from '../../contracts/llmRequest'
import { createSendChat, sendChat } from './sendChat'
import {
    controlledStream, makeCharacter, makeChat, makeDb, makeGroup, makeMessage, makeRequestRecorder, makeTestSendChatDeps, setupSingleRoom as setup, stallingStream, streamOf,
} from './sendChat.testkit'

const ok = (text: string): requestDataResponse => ({ type: 'success', result: text })

describe('sendChat 뼈대', () => {
    test('이미 처리 중이면 -1 인 요청은 바로 false 를 돌려준다', async () => {
        const { deps, stores } = makeTestSendChatDeps()
        stores.doingChat.set(true)
        expect(await sendChat(-1, {}, deps)).toBe(false)
        expect(deps.db.statics.messages).toBe(0)
    })

    test('createSendChat 은 원본처럼 인자 없이 부르면 chatProcessIndex -1, arg {} 로 부른다', async () => {
        const { deps, stores } = makeTestSendChatDeps()
        stores.doingChat.set(true)
        const send = createSendChat(deps)
        expect(await send()).toBe(false)
    })
})

describe('정상 1:1 (success)', () => {
    test('응답이 채팅에 char 메시지로 들어가고 true 를 돌려준다', async () => {
        const s = setup({ responses: [ok('Hello there.')] })
        const result = await sendChat(-1, {}, s.deps)

        expect(result).toBe(true)
        expect(s.messages()).toHaveLength(2)
        const added = s.messages()[1]
        const sent = s.requests[0]
        expect(added.role).toBe('char')
        expect(added.data).toBe('Hello there.')
        expect(added.saying).toBe('cha-alice')
        expect(added.time).toBe(1000)
        expect(added.chatId).toBe(sent.arg.chatId)
        expect(added.promptInfo).toEqual({})
        expect(added.generationInfo?.model).toBe('model:gpt-4')
        expect(added.generationInfo?.generationId).toBe(sent.arg.chatId)
        expect(added.generationInfo?.maxContext).toBe(4000)
        expect(added.generationInfo?.stageTiming).toEqual({ stage1: 0, stage2: 0, stage3: 0, stage4: 0 })
        // 응답이 들어갈 때 화면 갱신 키가 하나 오른다(원본 1858)
        expect(s.char.reloadKeys).toBe(1)
        // 원본은 doingChat 을 끝에서 끄지 않는다
        expect(s.stores.doingChat.get()).toBe(true)
    })

    test('AI 요청 인자: 원본 1554-1567 과 같다', async () => {
        const s = setup({ responses: [ok('Hello there.')], db: { outputImageModal: true, rememberToolUsage: true } })
        const controller = new AbortController()
        await sendChat(-1, { signal: controller.signal }, s.deps)

        const call = s.requests[0]
        expect(call.model).toBe('model')
        expect(call.signal).toBe(controller.signal)
        expect(call.arg.useStreaming).toBe(true)
        expect(call.arg.isGroupChat).toBe(false)
        expect(call.arg.bias).toEqual({})
        expect(call.arg.biasString).toEqual([])
        expect(call.arg.continue).toBeUndefined()
        expect(call.arg.currentChar).toBe(s.char)
        expect(call.arg.imageResponse).toBe(true)
        expect(call.arg.previewBody).toBeUndefined()
        // 원본: nowChatroom.type === 'character' && nowChatroom.escapeOutput (escapeOutput 이 없으면 undefined)
        expect(call.arg.escape).toBeUndefined()
        expect(call.arg.rememberToolUsage).toBe(true)
        // 원본 347-1545 를 따라 손으로 구한 요청 글. 입력: 메시지 [user 'hi'], 기본 db(MAIN, JB 꺼짐, GN), 가짜 parseCbs·processScript 는 글을 그대로 돌려준다.
        // 메시지의 chatId 는 258 줄(v4)에서 첫 uuid 가 붙고, 요청 id(1530)는 두 번째라 요청 글에는 첫 것만 나온다.
        expect(call.arg.formated).toEqual([
            // 433: mainPrompt 'MAIN' 을 formatPrompt(414-431)가 '@@system\n' 을 붙여 system 으로 나눈다. description(467-487)은 글이 비어 pushPrompts(1237)가 건너뛴다.
            { role: 'system', content: 'MAIN' },
            // 837-845: 예시 메시지 없음 + '[Start a new chat]'. 첫 메시지(869-882)는 빈 assistant 라 1185 의 filter 에서 빠진다. 1171 에서 removable 이 붙는다.
            // memo 가 'NewChat' 이라 앞의 MAIN(memo 없음)과 합치지 않는다(1246).
            { role: 'system', content: '[Start a new chat]', memo: 'NewChat', removable: true },
            // 1165-1166: 마지막 채팅이 lastChat 으로 간다. 글은 902-904, 메모는 918 이전에 258 에서 붙은 chatId, attr 980, thoughts 1001-1008. 멀티모달이 없어 1047-1049 에서 지워진다.
            { role: 'user', content: 'hi', memo: 'uuid-1', attr: [], thoughts: [] },
            // 439: 전역 노트. jailbreak(435, 꺼짐)·lorebook·authorNote(446-457, 비어 있음)·postEverything 은 비어 있다. 앞이 user 라 합치지 않는다(1244-1251).
            { role: 'system', content: 'GN' },
        ])
    })

    test('단계 표시 순서: 기억을 쓰지 않으면 0, 1, 3, 4 (원본 108, 347, 1547, 1923)', async () => {
        const s = setup({ responses: [ok('Hello there.')] })
        await sendChat(-1, {}, s.deps)
        expect(s.stages).toEqual([0, 1, 3, 4])
    })

    test('정규식 스크립트(editoutput)에 글과 메시지 번호를 넘기고, 앞뒤 공백은 잘린다', async () => {
        const seen: unknown[][] = []
        const s = setup({
            responses: [ok('  Hello.  ')],
            deps: { processScriptFull: async (char, data, mode, idx) => { if (mode === 'editoutput') seen.push([char, data, mode, idx]); return { data: data + '|s', emoChanged: false } } },
        })
        await sendChat(-1, {}, s.deps)
        expect(seen).toEqual([[s.char, 'Hello.', 'editoutput', 1]])
        expect(s.messages()[1].data).toBe('Hello.|s')
    })

    test('removeIncompleteResponse 가 켜져 있으면 마지막 문장부호 뒤를 자른다', async () => {
        const s = setup({ responses: [ok('Hi. there')], db: { removeIncompleteResponse: true } })
        await sendChat(-1, {}, s.deps)
        expect(s.messages()[1].data).toBe('Hi. ')
    })

    test('출력 트리거는 output 모드로 현재 채팅과 함께 불린다', async () => {
        const calls: unknown[][] = []
        const s = setup({
            responses: [ok('Hello.')],
            deps: { runTrigger: async (char, mode, arg) => { calls.push([char, mode, arg.chat]); return null } },
        })
        await sendChat(-1, {}, s.deps)
        // 시작 트리거(start)가 먼저, 출력 트리거(output)가 응답 뒤
        expect(calls.map((c) => c[1])).toEqual(['start', 'output'])
        expect(calls[1][0]).toBe(s.char)
        expect(calls[1][2]).toBe(s.char.chats[0])
    })

    test('출력 트리거가 채팅을 바꿔 돌려주면 그 채팅이 선택된 채팅 자리에 들어간다', async () => {
        const replaced = makeChat({ message: [makeMessage({ role: 'user', data: 'hi' }), makeMessage({ role: 'char', data: 'replaced', chatId: 'x' })] })
        let first = true
        const s = setup({
            responses: [ok('Hello.')],
            deps: {
                runTrigger: async (_c, mode) => {
                    if (mode === 'output') {
                        return { chat: replaced, sendAIprompt: false, tokens: 0, stopSending: false, additonalSysPrompt: { start: '', historyend: '', promptend: '' }, displayData: undefined, tempVars: undefined }
                    }
                    first = false
                    return null
                },
            },
        })
        await sendChat(-1, {}, s.deps)
        expect(first).toBe(false)
        expect(s.char.chats[0]).toBe(replaced)
    })

    test('자동 음성이 켜져 있으면 응답마다 sayTTS 를 부른다', async () => {
        const said: unknown[][] = []
        const s = setup({
            responses: [ok('Hello.')],
            db: { ttsAutoSpeech: true },
            deps: { sayTTS: async (c, t) => { said.push([c, t]) } },
        })
        await sendChat(-1, {}, s.deps)
        expect(said).toEqual([[s.char, 'Hello.']])
    })
})

describe('스트리밍', () => {
    test('조각이 올 때마다 메시지 글을 고치고, 끝나면 스트리밍 표시를 끈다', async () => {
        const seen: string[] = []
        const s = setup({
            responses: [{ type: 'streaming', result: streamOf([{ a: ' He' }, { a: ' Hello. ' }]) }],
            deps: { processScriptFull: async (_c, data, mode) => { if (mode === 'editoutput') seen.push(data); return { data: data + '|s', emoChanged: false } } },
        })
        const result = await sendChat(-1, {}, s.deps)

        expect(result).toBe(true)
        // reformatContent 가 앞뒤 공백을 자른 글이 스크립트로 간다
        expect(seen).toEqual(['He', 'Hello.'])
        const added = s.messages()[1]
        expect(added.data).toBe('Hello.|s')
        expect(added.role).toBe('char')
        expect(added.saying).toBe('cha-alice')
        expect(s.char.chats[0].isStreaming).toBe(false)
        expect(s.char.chats[0].activeStreamingDisplayOptimizationMode).toBeUndefined()
        expect('activeStreamingDisplayOptimizationMode' in s.char.chats[0]).toBe(true)
        // 시작에 한 번, 조각마다 한 번씩(2), 끝에 한 번 = 4 (원본 1615, 1719, 1750)
        expect(s.char.reloadKeys).toBe(4)
    })

    test('응답이 끝나면 다시 굴리기 후보에 마지막 조각의 값들을 넣는다', async () => {
        const added: unknown[][] = []
        const s = setup({
            responses: [{ type: 'streaming', result: streamOf([{ a: 'A' }, { a: 'B.', b: 'other' }]) }],
            deps: { prereroller: { Prereroll: () => null, PreUnreroll: () => null, addRerolls: (id, values) => { added.push([id, values]) } } },
        })
        await sendChat(-1, {}, s.deps)
        expect(added).toEqual([[s.requests[0].arg.chatId, ['B.', 'other']]])
        // 글은 첫 키의 값
        expect(s.messages()[1].data).toBe('B.')
    })

    test('이어 쓰기(continue)는 마지막 메시지 글 뒤에 이어 붙이고 새 메시지를 만들지 않는다', async () => {
        const seen: string[] = []
        const s = setup({
            messages: [makeMessage({ role: 'user', data: 'hi' }), makeMessage({ role: 'char', data: 'Start', chatId: 'old', saying: 'cha-alice' })],
            responses: [{ type: 'streaming', result: streamOf([{ a: ' more.' }]) }],
            deps: { processScriptFull: async (_c, data, mode, idx) => { if (mode === 'editoutput') seen.push(`${idx}:${data}`); return { data, emoChanged: false } } },
        })
        await sendChat(-1, { continue: true }, s.deps)
        expect(s.messages()).toHaveLength(2)
        expect(seen).toEqual(['1:Start more.'])
        expect(s.messages()[1].data).toBe('Start more.')
        expect(s.requests[0].arg.continue).toBe(true)
        // gpt 모델이면 이어 쓰기 안내가 요청 끝에 붙는다(원본 1227-1234). 앞의 system 글(전역 노트)과 같은 역할이라 한 글로 합쳐진다(원본 pushPrompts 1235-1258)
        const sent = s.requests[0].arg.formated
        expect(sent[sent.length - 1]).toEqual({ role: 'system', content: 'GN\n\n[Continue the last response]' })
    })

    test('중단 신호가 오면 스트림을 끊고 false 를 돌려준다. 받은 글은 메시지에 남고 스트리밍 표시는 꺼진다', async () => {
        const controller = new AbortController()
        const s = setup({
            responses: [{ type: 'streaming', result: stallingStream({ a: 'He' }) }],
            deps: { processScriptFull: async (_c, data, mode) => { if (mode === 'editoutput') controller.abort(); return { data, emoChanged: false } } },
        })
        const result = await sendChat(-1, { signal: controller.signal }, s.deps)
        expect(result).toBe(false)
        expect(s.messages()[1].data).toBe('He')
        expect(s.char.chats[0].isStreaming).toBe(false)
    })

    test('strong 모드: 조각마다 스크립트를 거치지 않고, 끝에서 한 번만 거친다', async () => {
        const seen: string[] = []
        const timers: [() => void, number][] = []
        const cleared: unknown[] = []
        const s = setup({
            responses: [{ type: 'streaming', result: streamOf([{ a: 'A' }, { a: 'AB' }]) }],
            db: { streamingDisplayOptimizationMode: 'strong' },
            deps: {
                processScriptFull: async (_c, data, mode) => { if (mode === 'editoutput') seen.push(data); return { data: data + '|s', emoChanged: false } },
                timers: { setTimer: (fn, ms) => { timers.push([fn, ms]); return `t${timers.length}` }, clearTimer: (h) => { cleared.push(h) } },
            },
        })
        await sendChat(-1, {}, s.deps)
        // 늦춤 타이머는 한 번만 걸리고(125ms), 끝낼 때 지워진다
        expect(timers.map((t) => t[1])).toEqual([125])
        expect(cleared).toEqual(['t1'])
        expect(seen).toEqual(['AB'])
        expect(s.messages()[1].data).toBe('AB|s')
    })

    test('balanced 모드: 스크립트는 타이머가 아니라 끝낼 때 비우는 한 번(마지막 값)만 돈다', async () => {
        const seen: string[] = []
        const s = setup({
            responses: [{ type: 'streaming', result: streamOf([{ a: 'A' }, { a: 'AB' }]) }],
            db: { streamingDisplayOptimizationMode: 'balanced' },
            deps: {
                processScriptFull: async (_c, data, mode) => { if (mode === 'editoutput') seen.push(data); return { data: data + '|s', emoChanged: false } },
                timers: { setTimer: () => 'h', clearTimer: () => {} },
            },
        })
        await sendChat(-1, {}, s.deps)
        expect(seen).toEqual(['AB'])
        expect(s.messages()[1].data).toBe('AB|s')
    })

    // 타이머 콜백(원본 1671-1681)까지 돌려 보는 시험. 원본의 requestAnimationFrame(1673)은 이 프로젝트에 없어 콜백에서 바로 내보낸다(rAF 뒤의 값을 기대값으로 쓴다).
    async function runTimerCase(mode: 'strong' | 'balanced') {
        const seen: string[] = []
        const timers: [() => void, number][] = []
        const cleared: unknown[] = []
        const { stream, ctl } = controlledStream()
        const s = setup({
            responses: [{ type: 'streaming', result: stream }],
            db: { streamingDisplayOptimizationMode: mode },
            deps: {
                processScriptFull: async (_c, data, m) => { if (m === 'editoutput') seen.push(data); return { data: data + '|s', emoChanged: false } },
                timers: { setTimer: (fn, ms) => { timers.push([fn, ms]); return 't' + timers.length }, clearTimer: (h) => { cleared.push(h) } },
            },
        })
        const sending = sendChat(-1, {}, s.deps)
        ctl.enqueue({ a: 'A' })
        await vi.waitFor(() => expect(timers.length).toBe(1))
        // 스트리밍 중 표시(원본 1613-1614)
        expect(s.char.chats[0].isStreaming).toBe(true)
        expect(s.char.chats[0].activeStreamingDisplayOptimizationMode).toBe(mode)
        // 늦춤 125ms(원본 1621)
        expect(timers[0][1]).toBe(125)
        const keysBefore = s.char.reloadKeys ?? 0
        timers[0][0]()
        return { s, seen, timers, cleared, ctl, sending, keysBefore }
    }

    test('strong 모드 타이머 콜백: 스크립트를 거치지 않은 글을 내보내고 화면 키를 하나 올린다(원본 1649-1652, 1667-1681)', async () => {
        const { s, seen, timers, cleared, ctl, sending, keysBefore } = await runTimerCase('strong')
        await vi.waitFor(() => expect(s.messages()[1].data).toBe('A'))
        expect(seen).toEqual([])
        expect(s.char.reloadKeys).toBe(keysBefore + 1)
        expect(s.char.chats[0].isStreaming).toBe(true)
        ctl.enqueue({ a: 'AB' })
        ctl.close()
        expect(await sending).toBe(true)
        // 콜백이 타이머를 null 로 돌렸으므로 두 번째 조각이 새 타이머를 건다. 끝낼 때 flush 가 그것을 지운다(콜백 안의 flush 는 지울 것이 없다)
        expect(timers.map((t) => t[1])).toEqual([125, 125])
        expect(cleared).toEqual(['t2'])
        // 끝의 후처리(1741-1745)가 한 번
        expect(seen).toEqual(['AB'])
        expect(s.messages()[1].data).toBe('AB|s')
        expect(s.char.chats[0].isStreaming).toBe(false)
        expect(s.char.chats[0].activeStreamingDisplayOptimizationMode).toBeUndefined()
    })

    test('balanced 모드 타이머 콜백: 스크립트를 거친 글을 내보내고 화면 키를 하나 올린다(원본 1657-1660, 1667-1681)', async () => {
        const { s, seen, timers, cleared, ctl, sending, keysBefore } = await runTimerCase('balanced')
        await vi.waitFor(() => expect(s.messages()[1].data).toBe('A|s'))
        expect(seen).toEqual(['A'])
        expect(s.char.reloadKeys).toBe(keysBefore + 1)
        expect(s.char.chats[0].isStreaming).toBe(true)
        ctl.enqueue({ a: 'AB' })
        ctl.close()
        expect(await sending).toBe(true)
        expect(timers.map((t) => t[1])).toEqual([125, 125])
        expect(cleared).toEqual(['t2'])
        expect(seen).toEqual(['A', 'AB'])
        expect(s.messages()[1].data).toBe('AB|s')
        expect(s.char.chats[0].isStreaming).toBe(false)
        expect(s.char.chats[0].activeStreamingDisplayOptimizationMode).toBeUndefined()
    })

    test('스트림을 읽다 오류가 나면(중단이 아닌) 그대로 던지고 스트리밍 표시는 끈다', async () => {
        const failing = new ReadableStream<Record<string, string>>({ pull(c) { c.error(new Error('read failed')) } })
        const s = setup({ responses: [{ type: 'streaming', result: failing }] })
        await expect(sendChat(-1, {}, s.deps)).rejects.toThrow('read failed')
        expect(s.char.chats[0].isStreaming).toBe(false)
    })
})

describe('여러 응답(multiline)', () => {
    test('첫 응답만 메시지가 되고 나머지는 다시 굴리기 후보로만 남는다. 자동 음성은 응답마다', async () => {
        const rerolls: unknown[][] = []
        const said: string[] = []
        const s = setup({
            responses: [{ type: 'multiline', result: [['char', 'A.'], ['user', 'B.'], ['char', 'C.']] }],
            db: { ttsAutoSpeech: true },
            deps: {
                prereroller: { Prereroll: () => null, PreUnreroll: () => null, addRerolls: (id, v) => { rerolls.push([id, v]) } },
                sayTTS: async (_c, t) => { said.push(t) },
            },
        })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.messages()).toHaveLength(2)
        expect(s.messages()[1].role).toBe('char')
        expect(s.messages()[1].data).toBe('A.')
        expect(rerolls).toEqual([[s.requests[0].arg.chatId, ['A.', 'B.', 'C.']]])
        expect(said).toEqual(['A.', 'B.', 'C.'])
        // 응답마다 화면 갱신 키가 오른다
        expect(s.char.reloadKeys).toBe(3)
    })

    test('응답이 하나뿐이면 다시 굴리기 후보를 만들지 않는다(길이가 1 이하)', async () => {
        const rerolls: unknown[][] = []
        const s = setup({
            responses: [{ type: 'multiline', result: [['user', 'only.']] }],
            deps: { prereroller: { Prereroll: () => null, PreUnreroll: () => null, addRerolls: (id, v) => { rerolls.push([id, v]) } } },
        })
        await sendChat(-1, {}, s.deps)
        expect(rerolls).toEqual([])
        // 첫 응답은 role 을 응답이 정한 대로 쓴다(원본 1838)
        expect(s.messages()[1].role).toBe('user')
    })

    test('이어 쓰기: 앞 글에 붙여 스크립트를 두 번 거치고 마지막 메시지를 통째로 바꾼다', async () => {
        const seen: string[] = []
        const s = setup({
            messages: [makeMessage({ role: 'user', data: 'hi' }), makeMessage({ role: 'char', data: 'Start', chatId: 'old' })],
            responses: [ok(' more.')],
            deps: { processScriptFull: async (_c, data, mode, idx) => { if (mode === 'editoutput') seen.push(`${idx}:${data}`); return { data, emoChanged: false } } },
        })
        await sendChat(-1, { continue: true }, s.deps)
        // 첫 호출은 새 메시지 번호(2), 이어 쓰기 호출은 마지막 번호(1) (원본 1806, 1810)
        expect(seen).toEqual(['2:more.', '1:Start more.'])
        expect(s.messages()).toHaveLength(2)
        const replaced = s.messages()[1]
        expect(replaced.data).toBe('Start more.')
        expect(replaced.role).toBe('char')
        expect(replaced.saying).toBe('cha-alice')
        expect(replaced.chatId).toBe(s.requests[0].arg.chatId)
    })

    test('인레이 화면이 약속(promise)을 돌려주면 그 값으로 메시지 글을 바꾼다', async () => {
        const s = setup({
            responses: [ok('Hello.')],
            deps: { runInlayScreen: (_c, data) => ({ text: data + '<inlay>', promise: Promise.resolve('final text') }) },
        })
        await sendChat(-1, {}, s.deps)
        expect(s.messages()[1].data).toBe('final text')
    })

    test('채팅 출력 리스너는 복사본과 번호들을 받는다. 리스너가 던져도 다음 리스너와 처리가 이어진다', async () => {
        const got: any[] = []
        const s = setup({
            responses: [ok('Hello.')],
            deps: {
                pluginChat: {
                    chatOutputListeners: () => [
                        () => { throw new Error('listener failed') },
                        (arg) => { got.push(arg) },
                    ],
                },
            },
        })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(got).toHaveLength(1)
        expect(got[0].characterIndex).toBe(0)
        expect(got[0].chatIndex).toBe(0)
        expect(got[0].messageIndex).toBe(1)
        expect(got[0].char).not.toBe(s.char)
        expect(got[0].chat.message[1].data).toBe('Hello.')
        expect(s.calls.log.some((l) => l[0] === 'logError')).toBe(true)
    })
})

describe('미리보기와 실패, 중단', () => {
    test('미리보기: 요청하지 않고 조립된 글만 스토어에 둔 뒤 true. 메시지는 늘지 않는다', async () => {
        const s = setup({ responses: [] })
        expect(await sendChat(-1, { preview: true }, s.deps)).toBe(true)
        expect(s.requests).toHaveLength(0)
        expect(s.messages()).toHaveLength(1)
        expect(s.stages).toEqual([0, 1, 3])
        const previewed = s.stores.previewFormated.get()
        expect(previewed.length).toBeGreaterThan(0)
        expect(previewed.map((v) => v.content)).toContain('MAIN')
    })

    test('요청 본문 미리보기: 응답 글을 previewBody 에 두고 true. 메시지는 늘지 않는다', async () => {
        const s = setup({ responses: [ok('BODY')] })
        expect(await sendChat(-1, { previewPrompt: true }, s.deps)).toBe(true)
        expect(s.requests[0].arg.previewBody).toBe(true)
        expect(s.stores.previewBody.get()).toBe('BODY')
        expect(s.messages()).toHaveLength(1)
    })

    test('요청 본문 미리보기라도 응답이 success 가 아니면(실패) 오류로 처리한다', async () => {
        const s = setup({ responses: [{ type: 'fail', result: 'nope' }] })
        expect(await sendChat(-1, { previewPrompt: true }, s.deps)).toBe(false)
        expect(s.stores.previewBody.get()).toBe('')
    })

    test('모델 이름 표시: 응답이 model 을 알려 주면 생성 정보의 model 을 그 이름으로 바꾼다', async () => {
        const s = setup({ responses: [{ type: 'success', result: 'Hello.', model: 'gpt-x' }] })
        await sendChat(-1, {}, s.deps)
        expect(s.messages()[1].generationInfo?.model).toBe('model:gpt-x')
    })

    test('요청 실패: 오류를 알리고 false. 메시지는 늘지 않는다', async () => {
        const s = setup({ responses: [{ type: 'fail', result: 'boom' }] })
        expect(await sendChat(-1, {}, s.deps)).toBe(false)
        expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([['alertError', 'boom']])
        expect(s.messages()).toHaveLength(1)
        expect(s.stages).toEqual([0, 1, 3])
    })

    test('요청 실패: inlayErrorResponse 가 켜져 있으면 오류 글을 담은 char 메시지가 생기고 알림은 없다', async () => {
        const s = setup({ responses: [{ type: 'fail', result: 'boom' }], db: { inlayErrorResponse: true } })
        expect(await sendChat(-1, {}, s.deps)).toBe(false)
        expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([])
        expect(s.messages()).toHaveLength(2)
        expect(s.messages()[1].role).toBe('char')
        expect(s.messages()[1].data).toBe('```risuerror\nboom\n```')
        expect(s.messages()[1].saying).toBe('cha-alice')
        expect(s.messages()[1].generationInfo?.model).toBe('model:gpt-4')
    })

    test('요청이 끝난 뒤 이미 중단됐으면 오류를 알리지 않고 false (원본은 중단 확인이 실패 처리보다 앞이다)', async () => {
        const controller = new AbortController()
        const s = setup({
            responses: [() => { controller.abort(); return { type: 'fail', result: 'boom' } }],
        })
        expect(await sendChat(-1, { signal: controller.signal }, s.deps)).toBe(false)
        expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([])
        expect(s.messages()).toHaveLength(1)
    })

    test('요청을 보내기 전에 이미 중단돼 있어도 요청은 한 번 나가고, 결과는 false 이며 메시지는 늘지 않는다', async () => {
        const controller = new AbortController()
        controller.abort()
        const s = setup({ responses: [ok('Hello.')] })
        expect(await sendChat(-1, { signal: controller.signal }, s.deps)).toBe(false)
        expect(s.requests).toHaveLength(1)
        expect(s.messages()).toHaveLength(1)
    })
})

describe('자동 이어 쓰기', () => {
    test('autoContinueChat: 문장부호로 끝나지 않으면 이어 쓰기로 다시 부르고, 그때 doingChat 을 끈다', async () => {
        const s = setup({
            responses: [ok('abc'), ok('.')],
            db: { autoContinueChat: true },
        })
        const flags: boolean[] = []
        const originalSet = s.stores.doingChat.set
        s.stores.doingChat.set = (v: boolean) => { flags.push(v); originalSet(v) }
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.requests).toHaveLength(2)
        expect(s.requests[1].arg.continue).toBe(true)
        // 처음 true(prepare), 이어 쓰기 직전 false, 다시 true(prepare)
        expect(flags).toEqual([true, false, true])
        expect(s.messages()).toHaveLength(2)
        expect(s.messages()[1].data).toBe('abc.')
    })

    test('autoContinueMinTokens: 이어 쓴 토큰(usedContinueTokens)을 더해 최소 토큰에 닿으면 멈춘다', async () => {
        const tokenized: string[] = []
        const s = setup({
            responses: [ok('abc.'), ok(' defghijkl.')],
            db: { autoContinueMinTokens: 10 },
            deps: { tokenize: async (t) => { tokenized.push(t); return t.length } },
        })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        // 첫 응답 4 < 10 이라 이어 쓴다. 두 번째는 합쳐진 글 15 + 앞 토큰 4 = 19 라 멈춘다
        expect(s.requests).toHaveLength(2)
        expect(tokenized).toEqual(['abc.', 'abc. defghijkl.'])
        expect(s.messages()[1].data).toBe('abc. defghijkl.')
    })

    test('이어 쓰기를 부를 때 넘기는 인자: chatAdditonalTokens, continue, signal, usedContinueTokens', async () => {
        const controller = new AbortController()
        const s = setup({ responses: [ok('abc'), ok('.')], db: { autoContinueChat: true } })
        // 두 번째 sendChat 이 받은 인자를 prepare 의 chatAdditonalTokens 로 확인한다: 첫 호출에서 12 를 주면 이어 쓰기도 12
        const sizes: number[] = []
        const original = s.deps.createChatTokenizer
        s.deps.createChatTokenizer = (additional, useName) => { sizes.push(additional); return original(additional, useName) }
        await sendChat(-1, { chatAdditonalTokens: 12, signal: controller.signal }, s.deps)
        expect(sizes).toEqual([12, 12])
        expect(s.requests[1].signal).toBe(controller.signal)
    })
})

describe('추가 요청(igp)과 다시 보내기', () => {
    test('igpPrompt: emotion 모델로 한 번 더 요청하고, 응답 객체가 글로 바뀌어 마지막 메시지에 붙는다(원본 1915)', async () => {
        const s = setup({
            responses: [ok('Hello.'), ok('ignored')],
            db: { igpPrompt: 'IGP' },
            deps: { parseChatML: (d) => d === 'IGP' ? [{ role: 'user', content: 'IGP-chat' }] : null },
        })
        await sendChat(-1, {}, s.deps)
        expect(s.requests).toHaveLength(2)
        expect(s.requests[1].model).toBe('emotion')
        expect(s.requests[1].arg).toEqual({ formated: [{ role: 'user', content: 'IGP-chat' }], bias: {} })
        expect(s.messages()[1].data).toBe('Hello.[object Object]')
    })

    test('igpPrompt 가 비어 있으면 추가 요청이 없다', async () => {
        const s = setup({ responses: [ok('Hello.')], db: { igpPrompt: '' } })
        await sendChat(-1, {}, s.deps)
        expect(s.requests).toHaveLength(1)
    })

    test('출력 트리거가 sendAIprompt 를 주면 시간을 기록한 뒤 doingChat 을 끄고 sendChat 을 다시 부른다', async () => {
        let outputRuns = 0
        const s = setup({
            responses: [
                (call) => { s.clock.value = 1500; return ok('First.') },
                ok('Second.'),
            ],
            deps: {
                runTrigger: async (_c, mode, arg) => {
                    if (mode === 'output' && outputRuns++ === 0) {
                        return { chat: arg.chat, sendAIprompt: true, tokens: 0, stopSending: false, additonalSysPrompt: { start: '', historyend: '', promptend: '' }, displayData: undefined, tempVars: undefined }
                    }
                    return null
                },
            },
        })
        const flags: boolean[] = []
        const originalSet = s.stores.doingChat.set
        s.stores.doingChat.set = (v: boolean) => { flags.push(v); originalSet(v) }
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.requests).toHaveLength(2)
        // 다시 부르는 인자는 signal 뿐이라 continue 가 아니다
        expect(s.requests[1].arg.continue).toBeUndefined()
        expect(flags).toEqual([true, false, true])
        // 첫 응답의 생성 정보에 시간이 기록돼 있다: 요청 단계 500(1000 -> 1500), 마무리 0
        const first = s.messages()[1]
        expect(first.data).toBe('First.')
        expect(first.generationInfo?.stageTiming).toEqual({ stage1: 0, stage2: 0, stage3: 500, stage4: 0 })
        expect(s.messages()[2].data).toBe('Second.')
    })
})

describe('알림과 시간 기록', () => {
    test('알림이 켜져 있으면 응답 글로 showNotification 을 부른다. 던져도 삼킨다', async () => {
        const shown: string[][] = []
        const s = setup({
            responses: [ok('Hello.')],
            db: { notification: true },
            deps: { showNotification: async (title, body) => { shown.push([title, body]); throw new Error('denied') } },
        })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(shown).toEqual([['Risuai', 'Hello.']])
        expect(shown).toHaveLength(1)
    })

    test('알림이 꺼져 있으면 showNotification 을 부르지 않는다', async () => {
        const shown: string[] = []
        const off = setup({ responses: [ok('Hello.')], deps: { showNotification: async (t) => { shown.push(t) } } })
        expect(await sendChat(-1, {}, off.deps)).toBe(true)
        expect(shown).toEqual([])
    })

    test('단계 시간: 요청 단계와 마무리 단계의 걸린 시간이 마지막 메시지의 생성 정보에 기록된다', async () => {
        const s = setup({
            responses: [(call) => { s.clock.value = 1500; return ok('Hello.') }],
            db: { notification: true },
            deps: { showNotification: async () => { s.clock.value = 1800 } },
        })
        await sendChat(-1, {}, s.deps)
        // 요청 단계: 1000 -> 1500 = 500, 마무리 단계: 1500 -> 1800 = 300 (원본 1918, 2193)
        expect(s.messages()[1].generationInfo?.stageTiming).toEqual({ stage1: 0, stage2: 0, stage3: 500, stage4: 300 })
    })
})

describe('그룹 채팅', () => {
    test('말할 캐릭터마다 요청이 나가고, 각자의 메시지가 방 채팅에 들어간다', async () => {
        const group = makeGroup({ characters: ['a', 'b'], characterTalks: [1, 1], characterActive: [true, true], orderByOrder: true, reloadKeys: 0 } as never)
        const a = makeCharacter({ chaId: 'a', name: 'A' })
        const b = makeCharacter({ chaId: 'b', name: 'B' })
        const db = makeDb({ characters: [group, a, b] })
        const rec = makeRequestRecorder([ok('A says.'), ok('B says.')])
        const { deps } = makeTestSendChatDeps({ db }, { requestChatData: rec.fn })
        expect(await sendChat(-1, {}, deps)).toBe(true)
        expect(rec.calls).toHaveLength(2)
        expect(rec.calls.every((c) => c.arg.isGroupChat === true)).toBe(true)
        expect(rec.calls.map((c) => c.arg.currentChar?.chaId)).toEqual(['a', 'b'])
        const messages = group.chats[0].message
        expect(messages.map((m) => [m.saying, m.data])).toEqual([['a', 'A says.'], ['b', 'B says.']])
    })

    test('한 명의 처리가 실패하면 거기서 멈추고 false', async () => {
        const group = makeGroup({ characters: ['a', 'b'], characterTalks: [1, 1], characterActive: [true, true], orderByOrder: true, reloadKeys: 0 } as never)
        const db = makeDb({ characters: [group, makeCharacter({ chaId: 'a' }), makeCharacter({ chaId: 'b' })] })
        const rec = makeRequestRecorder([{ type: 'fail', result: 'boom' }, ok('B says.')])
        const { deps } = makeTestSendChatDeps({ db }, { requestChatData: rec.fn })
        expect(await sendChat(-1, {}, deps)).toBe(false)
        expect(rec.calls).toHaveLength(1)
    })
})

describe('지원하지 않는 기억 방식 (원본 1068-1140, AGENTS.md 제외하는 기능)', () => {
    // 원본: 108 (stage 0), 347 (stage 1), 1070 (stage 2) 뒤에 throwError + return false
    const cases: [string, Record<string, unknown>, string][] = [
        ['hanurai', { hanuraiEnable: true }, '지원하지 않는 기능: 기억 방식 Hanurai는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.'],
        ['hypaV2', { hypav2: true }, '지원하지 않는 기능: 기억 방식 HypaV2는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.'],
        ['supaMemory', {}, '지원하지 않는 기능: 기억 방식 SupaMemory(HypaMemory 포함)는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.'],
    ]
    for (const [name, dbOver, message] of cases) {
        test(`${name}: 요청 없이 오류를 한 번 알리고 false 로 끝난다`, async () => {
            const s = setup({ responses: [], char: { supaMemory: true }, db: { supaModelType: 'openai', ...dbOver } })
            expect(await sendChat(-1, {}, s.deps)).toBe(false)
            expect(s.requests).toHaveLength(0)
            expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([['alertError', message]])
            expect(s.stages).toEqual([0, 1, 2])
        })
    }
})
