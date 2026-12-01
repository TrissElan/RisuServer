// 프롬프트 템플릿 교차 확인: 원본(reference/src/ts/process/templates/{templates,chatTemplate,jsonSchema,templateCheck}.ts)을 실제로 실행해
// 이 프로젝트(src/domain/presetTemplates.ts, src/engine/prompt/{chatTemplate,jsonSchema,templateCheck}.ts)와 비교한다.
// 같은 입력에 대해 둘 다 값이면 JSON 글이 같은지(값과 키 순서), 둘 다 던졌으면 던진 것의 글이 같은지, 한쪽만 던지면 실패다.
// 가짜로 바꾸는 것은 없다(바깥 세계에 닿는 일이 없다). 원본이 읽는 DB·선택된 캐릭터는 원본 setDatabase 로 넣고, 이 프로젝트에는 그 DB 의 복사본을 인자로 준다.
import { describe, expect, it } from 'vitest'
import { createModelCatalog } from '../src/engine/llm/catalog/modelCatalog'
import { applyChatTemplate as projectApplyChatTemplate, chatTemplates as projectChatTemplates, templateEffect as projectTemplateEffect } from '../src/engine/prompt/chatTemplate'
import { convertInterfaceToSchema as projectConvert, extractJSON as projectExtract, getGeneralJSONSchema as projectGeneral, getOpenAIJSONSchema as projectOpenAI } from '../src/engine/prompt/jsonSchema'
import { templateCheck as projectTemplateCheck } from '../src/engine/prompt/templateCheck'
import { prebuiltNAIpresets as projectNaiPresets, prebuiltPresets as projectPresets } from '../src/domain/presetTemplates'
import { createBlankChar } from '../src/domain/characterLookup'
import { projectChatParser } from './helpers/llmProvidersRun'
import { prepareOriginalDb } from './helpers/originalDb'

const origChat: any = await import('src/ts/process/templates/chatTemplate')
const origJson: any = await import('src/ts/process/templates/jsonSchema')
const origCheck: any = await import('src/ts/process/templates/templateCheck')
const origTemplates: any = await import('src/ts/process/templates/templates')
const stores: any = await import('src/ts/stores.svelte')

type Outcome = { ok: string } | { err: string }
function settle(fn: () => any): Outcome {
  try {
    const v = fn()
    return { ok: JSON.stringify(v === undefined ? '__undefined__' : v) }
  } catch (e) {
    return { err: String(e) }
  }
}

function blankCharacter(name: string): any {
  const c: any = createBlankChar(() => 'tpl-char')
  c.name = name
  return c
}

// 원본 DB 를 만들고 같은 내용의 복사본을 돌려준다.
async function useDb(overrides: Record<string, any> = {}): Promise<any> {
  const db = await prepareOriginalDb({ characters: [blankCharacter('Tester')], username: 'Alice', ...overrides })
  stores.selectedCharID.set(0)
  return JSON.parse(JSON.stringify(db))
}

const catalog = createModelCatalog({ getSettings: () => ({}) as any, getPluginModels: () => [], fetchModelList: () => { throw new Error('no network') } })

describe('templates.ts: 내장 프리셋', () => {
  it('prebuiltPresets 가 같다(값과 키 순서)', () => {
    expect(JSON.stringify(projectPresets)).toBe(JSON.stringify(origTemplates.prebuiltPresets))
    expect(Object.keys(projectPresets)).toEqual(Object.keys(origTemplates.prebuiltPresets))
  })
  it('prebuiltPresets 의 항목마다 같다', () => {
    for (const k of Object.keys(origTemplates.prebuiltPresets)) {
      expect(JSON.stringify((projectPresets as any)[k]), k).toBe(JSON.stringify(origTemplates.prebuiltPresets[k]))
    }
  })
  it('prebuiltNAIpresets 가 같다', () => {
    expect(JSON.stringify(projectNaiPresets)).toBe(JSON.stringify(origTemplates.prebuiltNAIpresets))
  })
})

describe('chatTemplate.ts', () => {
  it('chatTemplates 와 templateEffect 가 같다', () => {
    expect(JSON.stringify(projectChatTemplates)).toBe(JSON.stringify(origChat.chatTemplates))
    expect(Object.keys(projectChatTemplates)).toEqual(Object.keys(origChat.chatTemplates))
    expect(JSON.stringify(projectTemplateEffect)).toBe(JSON.stringify(origChat.templateEffect))
  })

  const chatA = [
    { role: 'system', content: 'You are {{char}}.' },
    { role: 'user', content: 'Hello!  ' },
    { role: 'assistant', content: '  Hi there.' },
    { role: 'user', content: 'Tell me more. {{x}} {% y %}' },
  ]
  const chatB = [{ role: 'user', content: 'only user' }, { role: 'assistant', content: 'only assistant' }]
  const chatC = [
    { role: 'system', content: 's1' }, { role: 'system', content: 's2' },
    { role: 'user', content: 'u1' }, { role: 'user', content: 'u2' },
    { role: 'assistant', content: 'a1' }, { role: 'assistant', content: 'a2' },
    { role: 'user', content: 'u3' },
  ]
  const chatD = [{ role: 'assistant', content: 'first is assistant' }, { role: 'user', content: '한국어와 이모지 😀' }]
  const chatE: any[] = []
  const chatF = [
    { role: 'system', content: 'sys' }, { role: 'function', content: 'ignored', name: 'f' },
    { role: 'user', content: 'u' }, { role: 'function', content: 'ignored 2' }, { role: 'assistant', content: 'a' }, { role: 'user', content: '' },
  ]
  const chats: [string, any[]][] = [['A', chatA], ['B', chatB], ['C', chatC], ['D', chatD], ['E(빈 채팅)', chatE], ['F(function 역할)', chatF]]

  for (const type of Object.keys(origChat.chatTemplates)) {
    describe(type, () => {
      for (const [label, msgs] of chats) {
        it(`채팅 ${label}`, async () => {
          const db = await useDb({ instructChatTemplate: type })
          const char = db.characters[0].name
          const o = settle(() => origChat.applyChatTemplate(structuredClone(msgs)))
          const p = settle(() => projectApplyChatTemplate({ db, currentCharName: char, userName: db.username }, structuredClone(msgs)))
          expect(p).toEqual(o)
        })
      }
      it('arg.type 이 db 설정보다 먼저', async () => {
        const db = await useDb({ instructChatTemplate: 'chatml' })
        const o = settle(() => origChat.applyChatTemplate(structuredClone(chatA), { type }))
        const p = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(chatA), { type }))
        expect(p).toEqual(o)
      })
    })
  }

  it('원본 메시지를 바꾸지 않는다', async () => {
    const db = await useDb({ instructChatTemplate: 'mistral' })
    const a = structuredClone(chatA)
    const b = structuredClone(chatA)
    origChat.applyChatTemplate(a)
    projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, b)
    expect(b).toEqual(a)
    expect(a).toEqual(chatA)
  })

  it('종류를 정하지 않았으면 던진다', async () => {
    const db = await useDb({ instructChatTemplate: '' })
    const o = settle(() => origChat.applyChatTemplate(structuredClone(chatA)))
    const p = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(chatA)))
    expect(p).toEqual(o)
    expect('err' in o).toBe(true)
  })

  it('모르는 종류', async () => {
    const db = await useDb({ instructChatTemplate: 'no-such-template' })
    const o = settle(() => origChat.applyChatTemplate(structuredClone(chatA)))
    const p = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(chatA)))
    expect(p).toEqual(o)
  })

  describe('jinja 템플릿', () => {
    const custom: [string, string][] = [
      ['기본 반복', "{% for m in messages %}[{{ m['role'] }}] {{ m['content'] }}\n{% endfor %}"],
      ['risu_char·risu_user', '{{ risu_char }} / {{ risu_user }} / {{ eos_token }}|{{ bos_token }}|{{ add_generation_prompt }}'],
      ['loop 변수', '{% for m in messages %}{{ loop.index }}/{{ loop.index0 }}/{{ loop.first }}/{{ loop.last }}/{{ loop.length }}:{{ m.content }};{% endfor %}'],
      ['공백 제어', '{%- for m in messages -%}\n  {{- m.content -}}\n{%- endfor -%}\n'],
      ['필터', "{% for m in messages %}{{ m.content | trim | upper }}-{{ m.content | length }}-{{ m.role | title }}{% endfor %}{{ messages | length }}"],
      ['조건과 마지막 메시지', "{% if messages[-1]['role'] == 'user' %}LAST USER{% else %}LAST OTHER{% endif %}"],
      ['namespace', "{% set ns = namespace(n=0) %}{% for m in messages %}{% set ns.n = ns.n + 1 %}{% endfor %}{{ ns.n }}"],
      ['raise_exception', "{{ raise_exception('boom') }}"],
      ['문법 오류', '{% for m in messages %}{{ m.content }}'],
      ['없는 변수', '{{ nothing_here }}|{{ messages[99] }}'],
      ['slice·join', "{{ messages[1:] | map(attribute='content') | join(', ') }}"],
      ['tojson', '{{ messages | tojson }}'],
      ['빈 템플릿', ''],
    ]
    for (const [label, tpl] of custom) {
      for (const [chatLabel, msgs] of chats.slice(0, 4)) {
        it(`db.JinjaTemplate: ${label} / 채팅 ${chatLabel}`, async () => {
          const db = await useDb({ instructChatTemplate: 'jinja', JinjaTemplate: tpl })
          const o = settle(() => origChat.applyChatTemplate(structuredClone(msgs)))
          const p = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(msgs)))
          expect(p).toEqual(o)
        })
      }
      it(`arg.custom: ${label}`, async () => {
        const db = await useDb({ instructChatTemplate: 'chatml', JinjaTemplate: 'IGNORED' })
        const o = settle(() => origChat.applyChatTemplate(structuredClone(chatA), { type: 'jinja', custom: tpl }))
        const p = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(chatA), { type: 'jinja', custom: tpl }))
        expect(p).toEqual(o)
      })
    }
    it('arg.custom 이 빈 글이면 db 의 템플릿 대신 빈 글을 쓴다(?? 연산)', async () => {
      const db = await useDb({ instructChatTemplate: 'jinja', JinjaTemplate: 'FROM DB {{ messages | length }}' })
      const o = settle(() => origChat.applyChatTemplate(structuredClone(chatA), { custom: '' }))
      const p = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(chatA), { custom: '' }))
      expect(p).toEqual(o)
      const o2 = settle(() => origChat.applyChatTemplate(structuredClone(chatA), {}))
      const p2 = settle(() => projectApplyChatTemplate({ db, currentCharName: 'Tester', userName: 'Alice' }, structuredClone(chatA), {}))
      expect(p2).toEqual(o2)
    })
    it('캐릭터 이름과 사용자 이름이 템플릿에 들어간다', async () => {
      const c = blankCharacter('Z Character')
      const db = await useDb({ characters: [c], username: 'Bob', instructChatTemplate: 'jinja', JinjaTemplate: '{{ risu_char }}+{{ risu_user }}' })
      const o = settle(() => origChat.applyChatTemplate([]))
      const p = settle(() => projectApplyChatTemplate({ db, currentCharName: db.characters[0].name, userName: db.username }, []))
      expect(p).toEqual(o)
      expect((o as any).ok).toContain('Z Character')
    })
  })
})

describe('jsonSchema.ts', () => {
  const interfaces: [string, string][] = [
    ['기본 인터페이스', 'interface Reply {\n  answer: string\n  score: number\n  ok: boolean\n}'],
    ['export interface', 'export interface Reply {\n  answer: string;\n  tags: string[];\n}'],
    ['배열 세 가지', 'interface R {\n  a: string[]\n  b: number[]\n  c: boolean[]\n}'],
    ['문자열 상수와 enum', 'interface R {\n  kind: "fixed"\n  mood: "happy" | "sad" | \'angry\'\n}'],
    ['따옴표 이스케이프', 'interface R {\n  q: "say \\"hi\\"" | \'it\\\'s\'\n}'],
    ['주석과 빈 줄과 중괄호 줄', 'interface R\n{\n  // a comment\n  a: string // trailing comment\n\n  b: number,\n}'],
    ['쉼표·세미콜론 끝', 'interface R {\n  a: string,\n  b: number;\n}'],
    ['공백 많은 줄', 'interface R {\n    spaced :   string   \n}'],
    ['지원하지 않는 형식', 'interface R {\n  a: Date\n}'],
    ['문법 오류(콜론 두 개)', 'interface R {\n  a: b: c\n}'],
    ['문법 오류(콜론 없음)', 'interface R {\n  nothing\n}'],
    ['CBS 매크로', 'interface R {\n  {{user}}: string\n  total: number\n}'],
    ['JSON 글', '{"type":"object","properties":{"a":{"type":"string"}},"additionalProperties":false,"$schema":"x"}'],
    ['깨진 JSON 글', '{"type": '],
    ['빈 글', ''],
    ['interface 가 아닌 글', 'type R = { a: string }'],
  ]

  for (const [label, text] of interfaces) {
    it(`convertInterfaceToSchema: ${label}`, async () => {
      const db = await useDb()
      const parser = projectChatParser(db, catalog)
      const o = settle(() => origJson.convertInterfaceToSchema(text))
      const p = settle(() => projectConvert(parser, text))
      expect(p).toEqual(o)
    })
    it(`getOpenAIJSONSchema: ${label}`, async () => {
      for (const strict of [true, false]) {
        const db = await useDb({ strictJsonSchema: strict, jsonSchema: 'interface D {\n  fromDb: string\n}' })
        const parser = projectChatParser(db, catalog)
        const o = settle(() => origJson.getOpenAIJSONSchema(text))
        const p = settle(() => projectOpenAI({ chatParser: parser, db }, text))
        expect(p).toEqual(o)
      }
    })
    it(`getGeneralJSONSchema: ${label}`, async () => {
      const db = await useDb({ jsonSchema: 'interface D {\n  fromDb: string\n}' })
      const parser = projectChatParser(db, catalog)
      for (const excludes of [undefined, ['$schema', 'additionalProperties'], ['required', 'type', 'nonexistent']] as (string[] | undefined)[]) {
        const o = settle(() => origJson.getGeneralJSONSchema(text, excludes))
        const p = settle(() => projectGeneral({ chatParser: parser, db }, text, excludes))
        expect(p).toEqual(o)
      }
    })
  }

  it('시험이 비어 있지 않다: 정상 인터페이스는 값이, 잘못된 것은 던진 글이 나온다', async () => {
    const db = await useDb()
    expect(settle(() => origJson.convertInterfaceToSchema(interfaces[0][1]))).toHaveProperty('ok')
    expect(settle(() => origJson.convertInterfaceToSchema(interfaces[8][1]))).toEqual({ err: 'Unsupported Type Detected' })
    expect(settle(() => origJson.extractJSON('{"answer":"A1"}', 'answer'))).toEqual({ ok: '"A1"' })
    expect(settle(() => projectExtract({ chatParser: projectChatParser(db, catalog) }, '{"answer":"A1"}', 'answer'))).toEqual({ ok: '"A1"' })
  })

  it('schema 인자가 없으면 db.jsonSchema 를 쓴다', async () => {
    const db = await useDb({ strictJsonSchema: true, jsonSchema: 'interface D {\n  fromDb: string\n  list: number[]\n}' })
    const parser = projectChatParser(db, catalog)
    expect(settle(() => projectOpenAI({ chatParser: parser, db }))).toEqual(settle(() => origJson.getOpenAIJSONSchema()))
    expect(settle(() => projectGeneral({ chatParser: parser, db }, undefined, ['$schema']))).toEqual(settle(() => origJson.getGeneralJSONSchema(undefined, ['$schema'])))
  })

  describe('extractJSON', () => {
    const data: [string, string][] = [
      ['객체', '{"answer":"A1","score":3}'],
      ['앞뒤 공백', '  \n{"answer":"A1"}\n '],
      ['코드 블록', '```json\n{"answer":"A2"}\n```'],
      ['생각 블록 뒤에 객체', '<Thoughts>\nhmm {"x":1}\n</Thoughts>\n\n{"answer":"A3"}'],
      ['중첩', '{"a":{"b":{"c":"deep"}},"list":[{"n":"first"},{"n":"second"}],"num":0,"nul":null,"flag":false}'],
      ['글', 'not json at all'],
      ['깨진 객체', '{"answer": '],
      ['배열 최상위', '[{"answer":"x"}]'],
      ['빈 글', ''],
      ['중괄호로 시작하지만 JSON 아님', '{not json}'],
    ]
    const formats = ['answer', 'a.b.c', 'a.b', 'list.1.n', 'list.0', 'num', 'nul', 'flag', 'missing', 'missing.deeper', 'a.x.y', '', '{{user}}', 'score.extra']
    for (const [label, text] of data) {
      it(label, async () => {
        const db = await useDb()
        const parser = projectChatParser(db, catalog)
        for (const f of formats) {
          const o = settle(() => origJson.extractJSON(text, f))
          const p = settle(() => projectExtract({ chatParser: parser }, text, f))
          expect(p, `format=${f}`).toEqual(o)
        }
      })
    }
  })
})

describe('templateCheck.ts', () => {
  const plain = (type2: string, type = 'plain') => ({ type, type2, text: '', role: 'system' })
  const chatEntry = (rangeStart: number, rangeEnd: number | 'end') => ({ type: 'chat', rangeStart, rangeEnd })
  const full = () => [plain('main'), plain('globalNote'), { type: 'description' }, { type: 'lorebook' }, chatEntry(0, 'end')]
  const cases: [string, any][] = [
    ['템플릿 없음(undefined)', undefined],
    ['템플릿 없음(null)', null],
    ['빈 배열', []],
    ['정상', full()],
    ['메인 없음', full().filter((e) => e.type2 !== 'main')],
    ['메인 두 개', [...full(), plain('main', 'jailbreak')]],
    ['노트 없음', full().filter((e) => e.type2 !== 'globalNote')],
    ['노트 두 개', [...full(), plain('globalNote', 'jailbreak')]],
    ['설명 없음', full().filter((e) => e.type !== 'description')],
    ['로어북 없음', full().filter((e) => e.type !== 'lorebook')],
    ['끝까지 가는 채팅 없음', [plain('main'), plain('globalNote'), { type: 'description' }, { type: 'lorebook' }, chatEntry(0, 5)]],
    ['이어지는 범위', [plain('main'), plain('globalNote'), { type: 'description' }, { type: 'lorebook' }, chatEntry(0, 5), chatEntry(5, 'end')]],
    ['이어지지 않는 범위', [plain('main'), plain('globalNote'), { type: 'description' }, { type: 'lorebook' }, chatEntry(0, 5), chatEntry(7, 'end'), chatEntry(2, 9)]],
    ['범위 -1000 은 건너뜀', [plain('main'), plain('globalNote'), { type: 'description' }, { type: 'lorebook' }, chatEntry(-1000, 3), chatEntry(0, 'end')]],
    ['아무 경고가 겹침', [chatEntry(1, 2), chatEntry(3, 4), chatEntry(2, 'end')]],
    ['다른 종류만', [{ type: 'persona' }, { type: 'cot' }, { type: 'postEverything' }]],
  ]
  for (const [label, promptTemplate] of cases) {
    it(label, async () => {
      const db = await useDb({ promptTemplate })
      const o = settle(() => origCheck.templateCheck(db))
      const p = settle(() => projectTemplateCheck(db))
      expect(p).toEqual(o)
    })
  }
})
