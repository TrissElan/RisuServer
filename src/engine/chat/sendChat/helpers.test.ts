import { describe, expect, test } from 'vitest'
import type { Message } from '../../../domain/chat'
import { findCharacterbyIdwithCache, reformatContent, runCurrentChatFunction, throwError } from './helpers'
import { createSendChatState } from './state'
import { makeCharacter, makeChat, makeDb, makeMessage, makeTestSendChatDeps } from './sendChat.testkit'

const state0 = () => createSendChatState(-1, {}, async () => true)

describe('reformatContent (원본 index.svelte.ts:152-157)', () => {
    test('chatProcessIndex 가 -1 이든 아니든 앞뒤 공백을 자른다', () => {
        expect(reformatContent(createSendChatState(-1, {}, async () => true), ' a \n')).toBe('a')
        expect(reformatContent(createSendChatState(2, {}, async () => true), ' a \n')).toBe('a')
    })
})

describe('findCharacterbyIdwithCache (원본 index.svelte.ts:130-141)', () => {
    test('처음에는 찾고, 같은 id 는 기억해 둔 것을 돌려준다', () => {
        let count = 0
        const alice = makeCharacter({ chaId: 'a' })
        const { deps } = makeTestSendChatDeps({}, { findCharacterbyId: () => { count++; return alice } })
        const state = state0()
        expect(findCharacterbyIdwithCache(state, deps, 'a')).toBe(alice)
        expect(findCharacterbyIdwithCache(state, deps, 'a')).toBe(alice)
        expect(count).toBe(1)
    })
})

describe('runCurrentChatFunction (원본 index.svelte.ts:144-150)', () => {
    test('모든 메시지를 현재 캐릭터와 runVar 로 CBS 해석해 제자리에서 바꾼다', () => {
        const char = makeCharacter()
        const seen: unknown[] = []
        const { deps } = makeTestSendChatDeps({}, { parseCbs: (t, arg) => { seen.push([t, arg?.chara, arg?.runVar]); return `<${t}>` } })
        const state = state0()
        state.currentChar = char
        const chat = makeChat({ message: [makeMessage({ data: 'x' }), makeMessage({ data: 'y' })] })
        const out = runCurrentChatFunction(state, deps, chat)
        expect(out).toBe(chat)
        expect(chat.message.map((m) => m.data)).toEqual(['<x>', '<y>'])
        expect(seen).toEqual([['x', char, true], ['y', char, true]])
    })
})

describe('throwError (원본 index.svelte.ts:159-210)', () => {
    function setup(over: { inlay: boolean, messages?: Message[], chaId?: string }) {
        const chat = makeChat({ message: over.messages ?? [] })
        const char = makeCharacter({ chaId: over.chaId ?? 'cha-1', chats: [chat], chatPage: 0 })
        const db = makeDb({ inlayErrorResponse: over.inlay, characters: [char] })
        const k = makeTestSendChatDeps({ db, now: 4242 })
        const state = state0()
        state.currentChar = char
        return { ...k, state, chat, char }
    }

    test('inlayErrorResponse 가 꺼져 있으면 사용자에게 오류를 알린다', () => {
        const { deps, state, calls, chat } = setup({ inlay: false })
        throwError(state, deps, 'boom')
        expect(calls.log).toEqual([['alertError', 'boom']])
        expect(chat.message).toEqual([])
    })

    test('켜져 있고 마지막이 캐릭터 응답이면 그 글 뒤에 오류 블록을 붙인다', () => {
        const { deps, state, calls, chat } = setup({ inlay: true, messages: [makeMessage({ role: 'char', data: 'hi' })] })
        throwError(state, deps, 'boom')
        expect(chat.message[0].data).toBe('hi\n```risuerror\nboom\n```')
        expect(chat.message.length).toBe(1)
        expect(calls.log).toEqual([])
    })

    test('켜져 있고 마지막이 사용자 글이면 오류 블록만 든 캐릭터 응답을 새로 만든다(saying 과 generationInfo 포함)', () => {
        const { deps, state, chat } = setup({ inlay: true, messages: [makeMessage({ role: 'user', data: 'q' })] })
        state.generationInfo = { model: 'm', generationId: 'g' }
        throwError(state, deps, 'boom')
        expect(chat.message.length).toBe(2)
        expect(chat.message[1]).toEqual({
            role: 'char',
            data: '```risuerror\nboom\n```',
            time: 4242,
            saying: 'cha-1',
            generationInfo: { model: 'm', generationId: 'g' },
        })
    })

    test('메시지가 하나도 없어도 새 응답을 만들고, generationInfo 가 없으면 넣지 않는다', () => {
        const { deps, state, chat } = setup({ inlay: true })
        throwError(state, deps, 'boom')
        expect(chat.message).toEqual([{ role: 'char', data: '```risuerror\nboom\n```', time: 4242, saying: 'cha-1' }])
    })

    test('준비 단계 전에는 selectedChar 가 -1 이라 스토어의 선택과 그 방의 chatPage 를 쓴다', () => {
        const { deps, state, chat } = setup({ inlay: true })
        expect(state.selectedChar).toBe(-1)
        throwError(state, deps, 'early')
        expect(chat.message.length).toBe(1)
    })

    test('선택된 방이 없으면 사용자에게 알린다', () => {
        const { deps, state, calls } = setup({ inlay: true })
        deps.stores.selectedCharID.set(5)
        throwError(state, deps, 'x')
        expect(calls.log).toEqual([['alertError', 'x']])
    })

    test('채팅의 message 가 배열이 아니면 사용자에게 알린다', () => {
        const { deps, state, calls, chat } = setup({ inlay: true })
        ;(chat as unknown as { message: unknown }).message = null
        throwError(state, deps, 'x')
        expect(calls.log).toEqual([['alertError', 'x']])
    })

    test('처리 중 예외가 나면 로그를 남기고 사용자에게 알린다', () => {
        const { deps, state, calls } = setup({ inlay: true })
        Object.defineProperty(deps.db, 'characters', { get() { throw new Error('db broken') } })
        throwError(state, deps, 'x')
        expect(calls.log.map((l) => l[0])).toEqual(['logError', 'alertError'])
    })
})
