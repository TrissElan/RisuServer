// ChatScreen(모바일)과 C1의 작은 컴포넌트 교차 확인.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ASSET_INPUT_ACTION } from '../src/app/actions/ChatScreens/AssetInputActions'
import { CREATOR_QUOTE_ACTION } from '../src/app/actions/ChatScreens/CreatorQuoteActions'
import { defaultChatViewState } from '../src/app/actions/ChatScreens/DefaultChatScreenActions'
import { html } from '../src/view/core'
import type { Html } from '../src/view/core'
import { AssetInput } from '../src/view/ChatScreens/AssetInput'
import { BackgroundDom } from '../src/view/ChatScreens/BackgroundDom'
import { ChatScreen } from '../src/view/ChatScreens/ChatScreen'
import { CreatorQuote } from '../src/view/ChatScreens/CreatorQuote'
import { EmotionBox } from '../src/view/ChatScreens/EmotionBox'
import { ResizeBox } from '../src/view/ChatScreens/ResizeBox'
import { Suggestion } from '../src/view/ChatScreens/Suggestion'
import { TransitionImage } from '../src/view/ChatScreens/TransitionImage'
import type { DefaultChatScreenProps } from '../src/view/ChatScreens/DefaultChatScreen'
import { chatChar } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs, RAW_STYLE } from './helpers/viewCompare'
import { loadOriginalComponent, loadOriginalWithStubChildren, mountOriginal, stubComponent } from './helpers/viewOriginal'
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
  Original.TransitionImage = await loadOriginalComponent('lib/ChatScreens/TransitionImage.svelte')
  Original.Suggestion = await loadOriginalComponent('lib/ChatScreens/Suggestion.svelte')
  Original.BackgroundDom = await loadOriginalComponent('lib/ChatScreens/BackgroundDom.svelte')
  Original.EmotionBox = await loadOriginalComponent('lib/ChatScreens/EmotionBox.svelte')
  Original.CreatorQuote = await loadOriginalComponent('lib/ChatScreens/CreatorQuote.svelte')
  Original.AssetInput = await loadOriginalComponent('lib/ChatScreens/AssetInput.svelte')
  Original.ResizeBox = (await loadOriginalWithStubChildren('lib/ChatScreens/ResizeBox.svelte', ['TransitionImage'])).component
  vi.doMock('src/lib/ChatScreens/Chats.svelte', () => stubComponent('Chats'))
  vi.doMock('src/lib/ChatScreens/Chat.svelte', () => stubComponent('Chat'))
  vi.doMock('src/lib/Others/PluginDefinedIcon.svelte', () => stubComponent('PluginDefinedIcon'))
  Original.ChatScreen = (await loadOriginalWithStubChildren('lib/ChatScreens/ChatScreen.svelte', [
    'SideBarArrow', 'BackgroundDom', 'DefaultChatScreen', 'TransitionImage', 'ResizeBox',
  ])).component
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

function stub(name: string): () => Promise<Html> {
  return async () => html`<i data-parity-stub="${name}">[${name}]</i>`
}
function parts(): DefaultChatScreenProps {
  return { chats: stub('Chats'), firstMessageChat: stub('Chat'), pluginIcon: stub('PluginDefinedIcon') }
}
async function projectDb(db: any) {
  return JSON.parse(JSON.stringify(db))
}
async function selectOriginal(index = 0) {
  const stores: any = await import('src/ts/stores.svelte')
  const process: any = await import('src/ts/process/index.svelte')
  stores.selectedCharID.set(index)
  stores.sideBarStore.set(false)
  process.doingChat.set(false)
}

describe('작은 컴포넌트', () => {
  it('TransitionImage emp 그림 두 장과 세 번째 제외', async () => {
    mounted = await mountOriginal(Original.TransitionImage, { src: ['emp', 'a', 'b', 'c'], classType: 'waifu' })
    const t = await createProjectView({ db: await prepareOriginalDb({}), now: 1 })
    const mine = (await TransitionImage({ src: ['emp', 'a', 'b', 'c'], classType: 'waifu' }, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).toBe('')
  })

  it('Suggestion 은 저장된 제안을 그리고 요청을 새로 시작하지 않는다', async () => {
    const char = chatChar('Alice')
    char.chats[0].suggestMessages = ['next']
    const db = await prepareOriginalDb({ language: 'en', characters: [char] })
    await selectOriginal()
    mounted = await mountOriginal(Original.Suggestion, { send: () => {}, messageInput: () => {} })
    const t = await createProjectView({ db: await projectDb(db), now: 1 })
    t.session.stores.selectedCharID.set(0)
    const mine = (await Suggestion({}, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).toBe('')
  })

  it('BackgroundDom 은 같은 CBS 와 back 마크다운 결과를 낸다', async () => {
    const char = chatChar('Alice')
    char.backgroundHTML = '<b>background</b>'
    const db = await prepareOriginalDb({ language: 'en', characters: [char] })
    await selectOriginal()
    mounted = await mountOriginal(Original.BackgroundDom)
    const parser: any = await import('src/ts/parser/parser.svelte')
    const t = await createProjectView({
      db: await projectDb(db), now: 1,
      services: {
        risuChatParser: parser.risuChatParser,
        parseMarkdown: (data: string, charArg: unknown, mode: unknown) => parser.ParseMarkdown(data, charArg, mode),
      } as never,
    })
    t.session.stores.selectedCharID.set(0)
    const mine = (await BackgroundDom({}, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).toBe('')
  })

  it('EmotionBox 와 ResizeBox 는 같은 감정 그림과 크기를 그린다', async () => {
    const char = chatChar('Alice')
    char.viewScreen = 'emotion'
    char.emotionImages = [['neutral', 'assets/neutral.png']]
    const db = await prepareOriginalDb({ language: 'en', characters: [char] })
    await selectOriginal()
    const t = await createProjectView({ db: await projectDb(db), now: 1 })
    t.session.stores.selectedCharID.set(0)
    mounted = await mountOriginal(Original.EmotionBox)
    const emotion = (await EmotionBox({}, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, emotion))).toBe('')
    mounted.destroy()
    mounted = await mountOriginal(Original.ResizeBox)
    const resize = (await ResizeBox({}, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, resize))).toBe('')
  })

  it('AssetInput 은 그림과 소리 에셋을 그린다', async () => {
    const char = chatChar('Alice')
    char.additionalAssets = [['a.png', 'assets/a.png', 'png'], ['m.mp3', 'assets/m.mp3', 'mp3']]
    const db = await prepareOriginalDb({ language: 'en', characters: [char] })
    await selectOriginal()
    mounted = await mountOriginal(Original.AssetInput, { currentCharacter: db.characters[0], onSelect: () => {} })
    const t = await createProjectView({ db: await projectDb(db), now: 1 })
    const mine = (await AssetInput({ currentCharacter: t.db.characters[0] as never, onSelect: { name: ASSET_INPUT_ACTION.select } }, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).toBe('')
  })

  it('CreatorQuote 는 같은 제작자 글을 그린다', async () => {
    const db = await prepareOriginalDb({ language: 'en' })
    mounted = await mountOriginal(Original.CreatorQuote, { quote: 'note', onRemove: () => {} })
    const t = await createProjectView({ db: await projectDb(db), now: 1 })
    const mine = (await CreatorQuote({ quote: 'note', onRemove: { name: CREATOR_QUOTE_ACTION } }, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).toBe('')
  })
})

describe('ChatScreen 모바일', () => {
  it('waifuMobile 의 감정 그림과 채팅 영역이 원본과 같다', async () => {
    const char = chatChar('Alice')
    char.viewScreen = 'emotion'
    char.emotionImages = [['neutral', 'assets/neutral.png']]
    const db = await prepareOriginalDb({ language: 'en', theme: 'waifuMobile', waifuWidth: 100, waifuWidth2: 100, characters: [char] })
    await selectOriginal()
    mounted = await mountOriginal(Original.ChatScreen)
    const t = await createProjectView({ db: await projectDb(db), now: 1 })
    t.session.stores.selectedCharID.set(0)
    t.session.stores.sideBarStore.set(false)
    // 원본의 Vite 자산 주소와 서버의 resources/public 주소는 같은 배경 파일의 환경별 표현이다.
    for (const el of Array.from(mounted.host.querySelectorAll<HTMLElement>('[style]'))) {
      const record = el as unknown as Record<symbol, unknown>
      if (typeof record[RAW_STYLE] === 'string') {
        const mapped = record[RAW_STYLE].replace('/reference/src/etc/bg.jpg', '/bg.webp')
        record[RAW_STYLE] = el.style.cssText.includes('height:') ? el.style.cssText : mapped
      }
    }
    const originalInput = mounted.host.querySelector('textarea') as HTMLTextAreaElement
    defaultChatViewState(t.session.local).inputHeight.set(originalInput.style.height)
    const mine = (await ChatScreen({ defaultChatParts: parts() }, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).toBe('')
  })
})
