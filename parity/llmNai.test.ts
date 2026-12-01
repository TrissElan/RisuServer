// NovelAI 요청 교차 확인: 원본(reference/src/ts/process/request/request.ts 의 requestNovelAI, models/nai.ts 의 stringlizeNAIChat·NovelAIBadWordIds)을
// requestChatDataMain 으로 그대로 실행해 이 프로젝트(src/engine/llm/request/core/novelAI.ts, src/engine/prompt/nai.ts)와
// 바깥으로 나가는 요청(주소·머리·본문 글), 요청 횟수, 돌려받은 결과를 비교한다.
// requestNovelAI 는 원본에서 내보내지 않는 함수라 requestChatDataMain 을 거친다(둘 다 같은 길로 부른다).
// 글을 토큰 번호로 바꾸는 토크나이저는 별도 교차 확인(parity/tokenizer.test.ts)이 비교하므로, 여기서는 두 쪽이 같은 가짜 토크나이저를 쓰고 어떤 글을 보냈는지만 비교한다.
import { describe, expect, it } from 'vitest'
import { createBlankChar } from '../src/domain/characterLookup'
import { jsonRes, textRes } from './helpers/llmProvidersNet'
import { describeOutcome, runBoth } from './helpers/llmProvidersRun'
import type { ProviderScenario } from './helpers/llmProvidersRun'

async function same(sc: ProviderScenario): Promise<any> {
  const { original, project } = await runBoth(sc)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

function narrator(): any {
  const c: any = createBlankChar(() => 'nai-char')
  c.name = 'Narrator'
  return c
}

const chat: any[] = [
  { role: 'system', content: 'Main prompt.' },
  { role: 'system', content: '[Start a new chat]', memo: 'NewChat' },
  { role: 'user', content: 'Hello narrator.' },
  { role: 'assistant', content: 'Hello traveler.', name: 'Narrator' },
  { role: 'user', content: 'What now?', name: 'Alice' },
  { role: 'system', content: 'Some note.' },
  { role: 'function', content: 'fn output', name: 'f' },
  { role: 'user', content: 'Go on.' },
]

function nai(model: string, responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}, formated: any[] = chat): ProviderScenario {
  return {
    name: model,
    model,
    db: { characters: [narrator()], novelai: { token: 'NAI-TOKEN' }, ...db },
    arg: { formated, bias: [], biasString: [], useStreaming: false, ...argOver },
    responses,
    ...over,
  }
}

const ok = (output: string) => jsonRes({ output })

describe('NovelAI 요청', () => {
  for (const model of ['novelai', 'novelai_kayra']) {
    describe(model, () => {
      it('성공: 주소·머리·본문', async () => {
        const o = await same(nai(model, [ok('Narrator: And so it began.')]))
        expect(o.requests.length).toBe(1)
        expect(o.response.type).toBe('success')
      })
      it('previewBody 는 미지원 오류 글', async () => {
        await same(nai(model, [], {}, { previewBody: true }))
      })
      it('이어 쓰기(continue)', async () => { await same(nai(model, [ok('more text')], {}, { continue: true })) })
      it('arg.key 와 arg.temperature, maxTokens', async () => {
        await same(nai(model, [ok('x')], {}, { key: 'ARG-KEY', temperature: 0.37, maxTokens: 321 }))
      })
      it('db.temperature 로 온도, db.maxResponse 로 길이', async () => {
        await same(nai(model, [ok('x')], {}, {}, { temperature: 135, maxResponse: 77 }))
      })
      it('모험 모드(NAIadventure), 이름 붙이기 끔', async () => {
        await same(nai(model, [ok('x')], {}, {}, { NAIadventure: true }))
        await same(nai(model, [ok('x')], {}, {}, { NAIappendName: false }))
        await same(nai(model, [ok('x')], {}, {}, { NAIadventure: true, NAIappendName: false }))
      })
      it('구분자와 시작 글을 \\n 이스케이프로 정한다', async () => {
        await same(nai(model, [ok('x')], {}, {}, { NAIsettings: { ...defaults(), seperator: '\\n\\n', starter: '***\\n' } }))
        await same(nai(model, [ok('x')], {}, {}, { NAIsettings: { ...defaults(), seperator: ' | ', starter: '' } }))
      })
      it('표집 설정의 값들과 빠진 값(mirostat, cfg 기본값)', async () => {
        await same(nai(model, [ok('x')], {}, {}, { NAIsettings: { ...defaults(), topK: 7, topP: 0.5, topA: 0.1, tailFreeSampling: 0.9, repetitionPenalty: 1.2, repetitionPenaltyRange: 100, repetitionPenaltySlope: 0.3, frequencyPenalty: 0.1, presencePenalty: 0.2, typicalp: 0.8, mirostat_lr: undefined, mirostat_tau: undefined, cfg_scale: undefined } }))
        await same(nai(model, [ok('x')], {}, {}, { NAIsettings: { ...defaults(), mirostat_lr: 0, mirostat_tau: 0, cfg_scale: 0 } }))
        await same(nai(model, [ok('x')], {}, {}, { NAIsettings: { ...defaults(), mirostat_lr: 2.5, mirostat_tau: 5, cfg_scale: 3 } }))
      })
      it('편향 문자열(biasString)을 토큰으로 바꿔 logit_bias_exp 에 넣는다', async () => {
        const o = await same(nai(model, [ok('x')], {}, { biasString: [['hello', 5], ['wor ld', -3], ['', 1]] }))
        expect(o.tokenized).toEqual(['hello', 'wor ld', ''])
      })
      it('추가 매개변수(applyAdditionalParamsToAll)', async () => {
        await same(nai(model, [ok('x')], {}, {}, {
          applyAdditionalParamsToAll: true,
          additionalParams: [['parameters.min_length', '3'], ['header::X-Test', 'abc'], ['extra', 'json::{"a": True}'], ['gone', '{{none}}']],
        }))
        await same(nai(model, [ok('x')], {}, {}, { applyAdditionalParamsToAll: false, additionalParams: [['extra', '1']] }))
      })
      it('사용자 이름과 캐릭터 이름', async () => {
        await same(nai(model, [ok('x')], {}, {}, { username: 'Alice The Great' }))
        const c = narrator()
        c.name = ''
        await same(nai(model, [ok('x')], {}, {}, { characters: [c] }))
      })
      it('채팅 변형: 시스템만, 어시스턴트로 시작, 빈 채팅 내용', async () => {
        await same(nai(model, [ok('x')], {}, {}, {}, [{ role: 'system', content: 'only system' }]))
        await same(nai(model, [ok('x')], {}, {}, {}, [{ role: 'assistant', content: 'first' }, { role: 'user', content: '' }]))
        await same(nai(model, [ok('x')], {}, {}, {}, [{ role: 'system', content: 'ex', memo: 'NewChatExample' }, { role: 'user', content: 'u', name: 'Bob' }]))
      })
      it('응답의 output 을 대화 형식에서 되돌린다(unstringlizeChat)', async () => {
        await same(nai(model, [ok('Narrator: first line\nAlice: should be cut')]))
        await same(nai(model, [ok('first\n\nUser: cut here\nmore')]))
        await same(nai(model, [ok('  plain output  ')]))
        await same(nai(model, [ok('')]))
      })
      it('실패: output 이 없다', async () => { await same(nai(model, [jsonRes({ error: 'no output' })])) })
      it('실패: 상태 오류(JSON)', async () => { await same(nai(model, [jsonRes({ statusCode: 401, message: 'Unauthorized' }, 401)])) })
      it('실패: 상태 오류(글)', async () => { await same(nai(model, [textRes('Bad Gateway', 502)])) })
      it('실패: HTML 본문', async () => { await same(nai(model, [textRes('<!DOCTYPE html><html></html>', 500)])) })
      it('실패: 깨진 JSON', async () => { await same(nai(model, [textRes('{"output": ', 200)])) })
      it('실패: 네트워크 오류', async () => { await same(nai(model, [() => { throw new TypeError('fetch failed') }])) })
      it('중단 신호 인자', async () => { await same(nai(model, [ok('x')], { withAbortSignal: true })) })
      it('본문 가로채기 등록이 있어도 globalFetch 에서는 interceptor 이름이 없어 부르지 않는다', async () => {
        const o = await same(nai(model, [ok('x')], { interceptors: 1 }))
        expect(o.interceptions.length).toBe(0)
      })
    })
  }
})

// 원본 기본 DB 의 NAIsettings (reference/src/ts/process/templates/templates.ts:416 prebuiltNAIpresets 가 setDatabase 에서 채워진다).
function defaults(): any {
  return {
    topK: 0, topP: 0.9, topA: 0, tailFreeSampling: 0.9, repetitionPenalty: 1.05, repetitionPenaltyRange: 2048, repetitionPenaltySlope: 0.5, frequencyPenalty: 0, presencePenalty: 0, typicalp: 0.95,
    seperator: '\n', starter: '⁂',
  }
}

// ------------------------------------------------------------------ 요청과 상관없이 직접 부르는 함수들(models/nai.ts)
const origNai: any = await import('src/ts/process/models/nai')
const projectNai = await import('../src/engine/prompt/nai')
const stores: any = await import('src/ts/stores.svelte')
const { prepareOriginalDb } = await import('./helpers/originalDb')

describe('models/nai.ts', () => {
  it('NovelAIBadWordIds 가 같다(값과 순서)', () => {
    expect(JSON.stringify(projectNai.NovelAIBadWordIds)).toBe(JSON.stringify(origNai.NovelAIBadWordIds))
    expect(projectNai.NovelAIBadWordIds.length).toBeGreaterThan(100)
  })

  const dbVariants: [string, Record<string, any>][] = [
    ['기본', {}],
    ['모험 모드', { NAIadventure: true }],
    ['이름 붙이기 끔', { NAIappendName: false }],
    ['구분자·시작 글 이스케이프', { NAIsettings: { ...defaults(), seperator: '\n\n', starter: '***\n' } }],
    ['구분자·시작 글 빈 값', { NAIsettings: { ...defaults(), seperator: '', starter: '' } }],
    ['사용자 이름', { username: 'Carol' }],
  ]
  const chats: [string, any[]][] = [
    ['섞인 채팅', chat],
    ['빈 채팅', []],
    ['시스템만', [{ role: 'system', content: 'sys' }]],
    ['이름 있는 사용자·function', [{ role: 'user', content: 'a', name: 'Bob' }, { role: 'function', content: 'f', name: 'x' }, { role: 'assistant', content: 'b' }]],
    ['NewChatExample 과 시작 글 내용', [{ role: 'system', content: 'x', memo: 'NewChatExample' }, { role: 'system', content: '[Start a new chat]' }, { role: 'user', content: 'hi' }]],
  ]
  for (const [dbLabel, dbOver] of dbVariants) {
    for (const [chatLabel, formated] of chats) {
      for (const continued of [false, true]) {
        it(`stringlizeNAIChat: ${dbLabel} / ${chatLabel} / continued=${continued}`, async () => {
          const db = JSON.parse(JSON.stringify(await prepareOriginalDb({ characters: [narrator()], ...dbOver })))
          stores.selectedCharID.set(0)
          const o = origNai.stringlizeNAIChat(structuredClone(formated), 'Narrator', continued)
          const p = projectNai.stringlizeNAIChat({ userName: db.username, db }, structuredClone(formated), 'Narrator', continued)
          expect(p).toBe(o)
        })
      }
    }
  }
})
