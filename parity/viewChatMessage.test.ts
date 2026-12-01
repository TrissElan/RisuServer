// 화면의 원본 교차 확인: Chat.svelte 메시지 하나.
// 원본 Chat.svelte 를 parity 의 DOM 에 mount 해 그린 HTML 과, src/view/ChatScreens/Chat.ts 가 같은 상태로 만든 HTML 을 견준다.
// 자식(ChatBody, PopupButton, AutoresizeArea, PartialEditController)은 양쪽 모두 실제 컴포넌트로 그린다.
// 이쪽 ChatBody 가 쓰는 서비스(파서·번역기·모듈)는 원본 모듈의 함수를 그대로 넘긴다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { prepareOriginalDb } from './helpers/originalDb'
import { Chat } from '../src/view/ChatScreens/Chat'
import type { ChatComponentProps } from '../src/view/ChatScreens/Chat'
import { chatState } from '../src/app/chat'
import { messageOriginOf } from '../src/app/chat/state'
import { chatDraftState } from '../src/app/actions/ChatScreens/ChatActions'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

let Original: unknown
let mounted: MountedOriginal | null = null

beforeAll(async () => {
  // 자식까지 원본 그대로 그린다.
  Original = await loadOriginalComponent('lib/ChatScreens/Chat.svelte')
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

// 이쪽 ChatBody 가 쓰는 서비스. 원본 모듈의 함수를 그대로 넘긴다(원본: ChatBody.svelte:6-10).
async function chatBodyServices(): Promise<Record<string, unknown>> {
  const parser = await import('src/ts/parser/parser.svelte')
  const translator = await import('src/ts/translator/translator')
  const modules = await import('src/ts/process/modules')
  return {
    risuChatParser: (text: string, arg?: unknown) => parser.risuChatParser(text, arg as never),
    parseMarkdown: (data: string, charArg?: unknown, mode?: unknown, chatID?: number, cbs?: unknown) => parser.ParseMarkdown(data, charArg as never, mode as never, chatID, cbs as never),
    postTranslationParse: (data: string) => parser.postTranslationParse(data),
    trimMarkdown: (data: string) => parser.trimMarkdown(data),
    addMetadataToElement: (data: string, modelShortName: string) => parser.addMetadataToElement(data, modelShortName),
    translateHTML: translator.translateHTML,
    getModuleAssets: () => modules.getModuleAssets(),
  }
}

interface ChatCase {
  name: string
  props: Partial<ChatComponentProps>
  db?: Record<string, unknown>
  // 원본은 편집 모드를 단추를 눌러 켠다. 이쪽은 같은 상태(편집 모드 + 초안)를 세션에 넣는다.
  editMode?: boolean
  localState?: (st: ReturnType<typeof chatState>, local: Parameters<typeof chatDraftState>[0], idx: number) => void
  check: (originalHtml: string, projectHtml: string) => void
}

const cases: ChatCase[] = [
  {
    name: '사용자 메시지: 이름과 본문 자리',
    props: { message: 'Hello from user', role: 'user', name: 'User', idx: 0, totalLength: 1 },
    check: (o, p) => {
      expect(o).toContain('User')
      expect(p).toContain('User')
      expect(o).toContain('risu-chat')
      expect(p).toContain('risu-chat')
    },
  },
  {
    name: '캐릭터 메시지: 이름과 본문 자리',
    props: { message: 'Hello from char', role: 'char', name: 'Alice', idx: 0, totalLength: 1 },
    check: (o, p) => {
      expect(o).toContain('Alice')
      expect(p).toContain('Alice')
    },
  },
  {
    name: '주석 메시지: 주석 글',
    props: { message: 'a comment', isComment: true, role: 'char', name: 'Alice', idx: 0, totalLength: 1 },
    check: (o, p) => {
      expect(o).toContain('a comment')
      expect(p).toContain('a comment')
      expect(o).toContain('italic')
      expect(p).toContain('italic')
    },
  },
  {
    // 원본 Chat.svelte:255-257(displaya)가 주석에도 risuChatParser 를 적용한다. {{char}} 는 chara(name)로 치환된다.
    name: '주석 메시지: CBS 치환({{char}})',
    props: { message: 'comment by {{char}}', isComment: true, role: 'char', name: 'Alice', idx: 0, totalLength: 1 },
    check: (o, p) => {
      expect(o).toContain('comment by Alice')
      expect(p).toContain('comment by Alice')
    },
  },
  {
    name: 'disabled === true: 위아래 점선',
    props: { message: 'disabled msg', role: 'char', name: 'Alice', idx: 0, totalLength: 1, disabled: true },
    check: (o, p) => {
      expect(o).toContain('border-dashed')
      expect(p).toContain('border-dashed')
      expect(o).toContain('border-blue-500')
      expect(p).toContain('border-blue-500')
    },
  },
  {
    name: 'disabled === allBefore: 아래쪽 amber 점선',
    props: { message: 'disabled above', role: 'char', name: 'Alice', idx: 0, totalLength: 1, disabled: 'allBefore' },
    check: (o, p) => {
      expect(o).toContain('border-amber-500')
      expect(p).toContain('border-amber-500')
    },
  },
  {
    name: '생성 정보: 모델 이름 단추',
    props: { message: 'with gen info', role: 'char', name: 'Alice', idx: 0, totalLength: 1, messageGenerationInfo: { model: 'gpt4', inputTokens: 100 } },
    db: { requestInfoInsideChat: true },
    check: (o, p) => {
      expect(o).toContain('lucide-bot')
      expect(p).toContain('lucide-bot')
    },
  },
  {
    name: '고치기 모드: 입력칸',
    props: { message: 'editing', role: 'char', name: 'Alice', idx: 0, totalLength: 1 },
    editMode: true,
    localState: (st, local, idx) => {
      st.editMode.set(true)
      chatDraftState(local, idx).messageDraft.set('editing')
    },
    check: (_o, p) => {
      expect(p).toContain('textarea')
    },
  },
  {
    name: 'mobilechat 테마: 말풍선',
    props: { message: 'mobile msg', role: 'user', name: 'User', idx: 0, totalLength: 1 },
    db: { theme: 'mobilechat' },
    check: (o, p) => {
      expect(o).toContain('bg-gray-100')
      expect(p).toContain('bg-gray-100')
    },
  },
  {
    name: 'cardboard 테마: 카드',
    props: { message: 'cardboard msg', role: 'char', name: 'Alice', idx: 0, totalLength: 1 },
    db: { theme: 'cardboard' },
    check: (o, p) => {
      expect(o).toContain('bg-linear-to-b')
      expect(p).toContain('bg-linear-to-b')
    },
  },
  {
    name: '첫 메시지: altGreeting 스와이프',
    props: { message: 'first msg', role: 'char', name: 'Alice', idx: -1, totalLength: 0, firstMessage: true, altGreeting: true, currentPage: 1, totalPages: 3 },
    check: (o, p) => {
      expect(o).toContain('button-icon-unreroll')
      expect(p).toContain('button-icon-unreroll')
      expect(o).toContain('button-icon-reroll')
      expect(p).toContain('button-icon-reroll')
    },
  },
]

describe('Chat.svelte 원본 교차 확인', () => {
  for (const c of cases) {
    it(c.name, async () => {
      // 원본 DB 와 스토어 준비
      const char = { name: 'Alice', image: '', firstMessage: 'Hello', alternateGreetings: [], chatPage: 0, chats: [{ id: 'c1', name: 'Chat', message: [] }], type: 'character' }
      const db = await prepareOriginalDb({ language: 'en', useAutoSuggestions: false, ...c.db, characters: [char] })
      const stores: any = await import('src/ts/stores.svelte')
      stores.selectedCharID.set(0)
      await new Promise((r) => setTimeout(r, 10))

      // 원본 mount
      const props: Record<string, unknown> = {
        message: c.props.message ?? '',
        name: c.props.name ?? '',
        isLastMemory: false,
        idx: c.props.idx ?? 0,
        totalLength: c.props.totalLength ?? 1,
        role: c.props.role ?? 'char',
        ...c.props,
      }
      mounted = await mountOriginal(Original, props)
      await mounted.settle()

      // 원본은 편집 모드를 단추를 눌러 켠다(원본 Chat.svelte:899-911 의 고치기 단추).
      if (c.editMode) {
        const editButton = mounted.host.querySelector('.button-icon-edit') as HTMLElement | null
        expect(editButton).not.toBeNull()
        editButton!.click()
        await mounted.settle()
      }

      // 이 프로젝트 쪽
      const projectDb = JSON.parse(JSON.stringify(db))
      // 편집 단추를 누르면 그 메시지가 채팅에 있다. 고치기 상태는 그 메시지의 원점과 함께 시작한다(서버의 편집 시작 동작이 하는 일).
      if (c.editMode) {
        projectDb.characters[0].chats[0].message.push({ role: c.props.role ?? 'char', data: c.props.message ?? '' })
      }
      const t = await createProjectView({ db: projectDb, now: Date.UTC(2026, 0, 1), services: await chatBodyServices() as never })
      t.session.stores.selectedCharID.set(0)
      if (c.localState) {
        c.localState(chatState(t.session.local, c.props.idx ?? 0), t.session.local, c.props.idx ?? 0)
      }
      if (c.editMode) {
        chatState(t.session.local, c.props.idx ?? 0).editOrigin.set(messageOriginOf(t.ctx.getDatabase()!, 0, c.props.idx ?? 0))
      }
      const out = (await Chat({ ...c.props } as ChatComponentProps, t.ctx)).html

      // 원본의 AutoresizeArea 는 mount 뒤 브라우저가 style.height 를 calc(scrollHeight + 1rem) 으로 맞춘다.
      // 높이는 브라우저 레이아웃 값이라 happy-dom 에는 의미가 없고 서버가 낼 수 없다(브라우저 일).
      // viewUiGuiBasic.test.ts 의 TextAreaResizable 교차 확인과 같은 정리만 한다.
      const area = mounted.host.querySelector('textarea')
      if (area) {
        area.style.removeProperty('height')
      }

      // 구조 확인: 조건별 몇 가지 글과, 전체 DOM 비교(요소, class, 글, style, 속성)
      c.check(mounted.html(), out)
      expect(formatDiffs(diffMounted(mounted.host, out))).toBe('')
    })
  }
})
