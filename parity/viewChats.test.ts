// 화면의 원본 교차 확인: Chats.svelte 를 대역 없이 그려 메시지 목록의 감싸는 구조를 견준다.
// 메시지 0개, 1개, 여러 개에서 메시지마다 div.chat-message-container 로 감싸는 모양이 원본과 같은지 본다.
// 안쪽 Chat 은 양쪽 다 같은 대역(<i data-parity-stub="Chat">)으로 바꾼다. 원본은 mount(Chat) 으로, 이쪽은 props.chat 으로 받는다.
// 원본의 x-hashed 속성은 원본이 다시 그릴 때 찾는 표식이라 화면의 모양이 아니다. 견주기 전에 지운다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { html } from '../src/view/core'
import type { Html } from '../src/view/core'
import { Chats } from '../src/view/ChatScreens/Chats'
import { chatChar } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const Original: Record<string, unknown> = {}
let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await installOriginalAssetStore(new MemoryAssetStore())
  // Chats.svelte 의 상대 import(./Chat.svelte)만 대역으로 바꾼다. 다른 import 는 원본 그대로다.
  Original.Chats = (await loadOriginalWithStubChildren('lib/ChatScreens/Chats.svelte')).component
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

// 이쪽 대역 Chat: 원본 대역(stubComponent('Chat'))과 같은 글을 낸다.
const stubChat = async (): Promise<Html> => html`<i data-parity-stub="Chat">[Chat]</i>`

function makeMessages(count: number): any[] {
  return Array.from({ length: count }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'char',
    data: `message ${i}`,
    chatId: `msg-${i}`,
  }))
}

async function selectOriginal(index = 0) {
  const stores: any = await import('src/ts/stores.svelte')
  const process: any = await import('src/ts/process/index.svelte')
  stores.selectedCharID.set(index)
  stores.sideBarStore.set(false)
  process.doingChat.set(false)
}

async function projectDb(db: any) {
  return JSON.parse(JSON.stringify(db))
}

async function compareChats(count: number) {
  const messages = makeMessages(count)
  const char = chatChar('Alice')
  char.chats[0].message = messages
  const db = await prepareOriginalDb({ language: 'en', characters: [char] })
  await selectOriginal(0)
  mounted = await mountOriginal(Original.Chats, {
    messages,
    currentCharacter: char,
    onReroll: () => {},
    unReroll: () => {},
    currentUsername: 'User',
    userIcon: '',
    loadPages: 200,
  })
  // 원본의 x-hashed 표식은 화면의 모양이 아니므로 지운다
  mounted.host.querySelectorAll('[x-hashed]').forEach((el) => el.removeAttribute('x-hashed'))
  const t = await createProjectView({ db: await projectDb(db), now: 1 })
  t.session.stores.selectedCharID.set(0)
  const mine = (await Chats({
    messages,
    currentCharacter: char,
    onReroll: { name: 'parity#reroll' },
    unReroll: { name: 'parity#unReroll' },
    currentUsername: 'User',
    userIcon: '',
    loadPages: 200,
    chat: stubChat,
  }, t.ctx)).html
  // 시험이 빈 것끼리 같아서 통과하지 않도록, 원본이 메시지 수만큼 감싼 요소를 그렸는지 먼저 본다
  expect(mounted.host.querySelectorAll('.chat-message-container').length).toBe(count)
  return formatDiffs(diffMounted(mounted.host, mine))
}

describe('Chats 원본 교차 확인: 대역 없이 그린 감싸는 구조', () => {
  it('메시지 0개: 빈 flex 목록만 남는다', async () => {
    expect(await compareChats(0)).toBe('')
  })

  it('메시지 1개: 메시지 하나를 chat-message-container 로 감싼다', async () => {
    expect(await compareChats(1)).toBe('')
  })

  it('메시지 여러 개(3개): 최신 메시지가 앞에 오고 각각 chat-message-container 로 감싼다', async () => {
    expect(await compareChats(3)).toBe('')
  })
})
