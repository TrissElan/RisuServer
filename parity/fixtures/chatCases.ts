// 채팅 보내기 교차 확인의 사례 재료. 캐릭터·DB 조각을 만드는 도우미.
import { createBlankChar } from '../../src/domain/characterLookup'

let counter = 0

// 원본 DB 에 넣는 캐릭터. chaId 는 이름으로 정해 두 번 만들어도 같다.
export function chatChar(name: string, over: Record<string, any> = {}): any {
  const c: any = createBlankChar(() => 'chat-chaid-' + name)
  c.name = name
  c.desc = `${name} description`
  c.personality = ''
  c.scenario = ''
  c.firstMessage = `Hello from ${name}`
  c.chats = [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1 }]
  c.triggerscript = []
  Object.assign(c, over)
  return c
}

export function msg(role: 'user' | 'char', data: string, over: Record<string, any> = {}): any {
  counter += 1
  return { role, data, time: 1700000000000 + counter, ...over }
}

export const basicHistory = (): any[] => [msg('char', 'Hello there'), msg('user', 'Hi, how are you?')]

export function oaiBody(text: string): any {
  return { choices: [{ message: { role: 'assistant', content: text } }] }
}

// 그룹 캐릭터. members 의 chaId 를 그대로 쓴다.
export function chatGroup(name: string, members: any[], over: Record<string, any> = {}): any {
  return {
    type: 'group',
    name,
    firstMessage: '',
    chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1 }],
    chatFolders: [],
    chatPage: 0,
    viewScreen: 'none',
    globalLore: [],
    characters: members.map((m) => m.chaId),
    autoMode: false,
    useCharacterLore: true,
    emotionImages: [],
    customscript: [],
    chaId: 'chat-chaid-' + name,
    firstMsgIndex: -1,
    characterTalks: members.map(() => 1),
    characterActive: members.map(() => true),
    realmId: '',
    orderByOrder: true,
    ...over,
  }
}

// 로어북 항목
export function lore(over: Record<string, any>): any {
  return { key: 'k', secondkey: '', insertorder: 100, comment: '', content: 'lore content', mode: 'normal', alwaysActive: false, selective: false, ...over }
}

// 트리거 하나
export const trig = (type: string, effect: any[], over: Record<string, any> = {}): any => ({ comment: 't', type, conditions: [], effect, ...over })

// 항목 종류를 모두 담은 프롬프트 틀
export function fullTemplate(): any[] {
  return [
    { type: 'plain', type2: 'main', text: 'MAIN for {{char}}', role: 'system' },
    { type: 'jailbreak', type2: 'normal', text: 'JAILBREAK {{user}}', role: 'system' },
    { type: 'cot', type2: 'normal', text: 'COT STEP', role: 'user' },
    { type: 'persona', innerFormat: '<persona>{{slot}}</persona>' },
    { type: 'description', innerFormat: '<desc>{{slot}}</desc>' },
    { type: 'lorebook', innerFormat: '<lore>{{slot}}</lore>' },
    { type: 'authornote', innerFormat: '<note>{{slot}}</note>', defaultText: 'default author note' },
    { type: 'chat', rangeStart: 0, rangeEnd: -2 },
    { type: 'plain', type2: 'normal', text: 'MIDDLE {{user}}', role: 'bot' },
    { type: 'chat', rangeStart: -2, rangeEnd: 'end' },
    { type: 'plain', type2: 'globalNote', text: 'GLOBAL {{original}}', role: 'system' },
    { type: 'memory', innerFormat: '<memory>{{slot}}</memory>' },
    { type: 'postEverything', innerFormat: '<post>{{slot}}</post>' },
    { type: 'chatML', text: '<|im_start|>system\nCHATML {{char}}<|im_end|>\n<|im_start|>user\nCQ<|im_end|>' },
    { type: 'cache', name: 'c1', depth: 1, role: 'all' },
  ]
}

// 질문에 따라 답하는 응답(요약·임베딩·본 요청을 한 줄로 처리). 같은 함수를 여러 번 넣는다.
export function replicate<T>(n: number, v: T): T[] {
  return Array.from({ length: n }, () => v)
}
