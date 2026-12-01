// Gemma 토크나이저 교차 확인: 원본 encodeWithTokenizer(text, 'gemma')(@huggingface/transformers 의 GemmaTokenizer + llama3.json)와
// 이 프로젝트의 engine.encodeWithTokenizer(text, 'gemma')(어댑터도 같은 GemmaTokenizer 로 llama3.json 을 읽음)를 많은 입력으로 비교한다.
// 둘 다 예외면 문구가 같은지, 둘 다 값이면 Array.from 한 토큰 id 목록이 같은지 본다. 가짜로 바꾸는 것은 바깥 세계(fetch)뿐이다.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import fc from 'fast-check'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { TokenizerEngine } from '../src/engine/tokenizer/tokenizerEngine'
import { parityFetch } from './helpers/fetch'
import { prepareOriginalDb } from './helpers/originalDb'
import { projectRoot, tokenizerFetch } from './helpers/tokenizerLibs'
import { LONE_SURROGATE_RE, loneSurrogateFixed, loneSurrogateSamples } from './helpers/tokenizerSurrogates'
import { createProjectTokenizer } from './helpers/tokenizerProject'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const orig = await import('src/ts/tokenizer')

const DEFAULTS = {
  aiModel: 'gpt4o',
  customTokenizer: 'tik',
  currentPluginProvider: '',
  googleClaudeTokenizing: false,
  useTokenizerCaching: false,
  gptVisionQuality: 'low',
  google: { accessToken: '', projectId: '' },
}

const settings: any = {}
const pluginOptions = new Map<string, any>()
let engine: TokenizerEngine

type Outcome = { ok: number[] } | { err: string }
async function settle(fn: () => any): Promise<Outcome> {
  try {
    return { ok: Array.from(await fn()) as number[] }
  } catch (e: any) {
    return { err: `${e?.constructor?.name}: ${e?.message}` }
  }
}

function same(o: Outcome, p: Outcome): boolean {
  if ('err' in o || 'err' in p) return 'err' in o && 'err' in p && o.err === p.err
  return o.ok.length === p.ok.length && o.ok.every((v, i) => v === p.ok[i])
}

function list(o: Outcome): string {
  const s = 'err' in o ? o.err : JSON.stringify(o.ok)
  return s.length > 200 ? s.slice(0, 200) + '...' : s
}

function shape(s: string): string {
  const j = JSON.stringify(s)
  return j.length > 80 ? j.slice(0, 80) + `...(${s.length}자)` : j
}

beforeAll(async () => {
  vi.stubGlobal('fetch', tokenizerFetch)
  const full = { ...DEFAULTS }
  await prepareOriginalDb(full)
  Object.assign(settings, structuredClone(full))
  engine = createProjectTokenizer(settings, { pluginOptions })
})
afterAll(() => {
  vi.stubGlobal('fetch', parityFetch)
})

function addedTokens(): string[] {
  const file = path.join(projectRoot, 'resources', 'token', 'llama', 'llama3.json')
  const json = JSON.parse(readFileSync(file, 'utf8'))
  return (json.added_tokens as { content: string }[]).map((t) => t.content)
}

function fixedInputs(): string[] {
  const list: string[] = [
    'hello world',
    'The quick brown fox jumps over the lazy dog.',
    'It\'s a test, isn\'t it? We\'ll see; they\'re here.',
    '안녕하세요, 반갑습니다. 오늘은 날씨가 좋네요.',
    'こんにちは、世界。今日はいい天気ですね。',
    '你好，世界。今天天气很好。',
    '😀 😃 👍🏽 👨‍👩‍👧‍👦 🏳️‍🌈 🇰🇷 ❤️',
    'mixed 한국어 English 日本語 中文 😀 text',
    '',
    ' ', '   ', '\t', '\t\t\t', '\n', '\n\n\n', '\r\n', '\r\n\r\n', ' \n\t \r\n ',
    ' leading', 'trailing ', ' both ', 'a  b', 'a   b', 'a    b', '  two leading', 'two trailing  ',
    '1234567890', '3.14159', '1,000,000', '!@#$%^&*()_+-=[]{}|;:\'",.<>/?`~', '$100 + 50% = ???',
    'x'.repeat(20000),
    '가나다 '.repeat(3000),
  ]
  return list
}

// 유니코드 15~16에서 새로 생긴 글자(코드 포인트). 글자마다 7가지 모양으로 넣는다.
const NEW_UNICODE_CODE_POINTS = [
  0x11f00, 0x11f50, 0x11f59, 0x13460, 0x1392b, 0x1e4d0, 0x1e4f0, 0x1e5d0, 0x16d40, 0x10d40,
  0x1ccf0, 0x31350, 0x2ebf0, 0x1fae8, 0x1e030, 0x11b00, 0x1d2c0, 0x105c0, 0x16100,
]

function newUnicodeInputs(): string[] {
  const out: string[] = []
  for (const cp of NEW_UNICODE_CODE_POINTS) {
    const c = String.fromCodePoint(cp)
    out.push(c, 'ab' + c + 'cd', ' ' + c + c, '12' + c + '3', c + "'s", 'x ' + c + ' y', c.repeat(5))
  }
  return out
}

function addedInputs(): string[] {
  const out: string[] = []
  for (const t of addedTokens()) out.push(t, 'x' + t + 'y', ' ' + t + ' text')
  return out
}

function randomInputs(): string[] {
  const out: string[] = []
  out.push(...fc.sample(fc.string({ unit: 'grapheme', maxLength: 60 }), { numRuns: 1500, seed: 20260101 }))
  out.push(...fc.sample(fc.string({ unit: 'binary', maxLength: 60 }), { numRuns: 1500, seed: 20260102 }))
  out.push(...fc.sample(fc.string({ maxLength: 60 }), { numRuns: 1000, seed: 20260103 }))
  return out
}

async function compareAll(inputs: string[]): Promise<{ bad: string[]; compared: number }> {
  const bad: string[] = []
  for (const text of inputs) {
    const o = await settle(() => orig.encodeWithTokenizer(text, 'gemma'))
    const p = await settle(() => engine.encodeWithTokenizer(text, 'gemma'))
    if (!same(o, p)) bad.push(`${shape(text)}: 원본=${list(o)} / 프로젝트=${list(p)}`)
  }
  return { bad, compared: inputs.length }
}

describe("encodeWithTokenizer 'gemma' 원본 대조", () => {
  it('원본이 실제로 돈다(hello world)', async () => {
    expect(Array.from(await orig.encodeWithTokenizer('hello world', 'gemma'))).toEqual([15339, 1917])
  })

  it('고정 입력 + added_tokens 3가지 모양 + 임의 문자열', async () => {
    const fixed = fixedInputs()
    const added = addedInputs()
    const random = randomInputs()
    expect(added.length).toBeGreaterThan(0)
    expect(random.length).toBe(4000)
    const { bad, compared } = await compareAll([...fixed, ...added, ...random])
    process.stderr.write(`[gemma parity] 비교 ${compared}개(고정 ${fixed.length}, added_tokens ${added.length}, 임의 ${random.length}), 차이 ${bad.length}개\n`)
    expect(bad).toEqual([])
  }, 600000)

  it('짝 없는 서로게이트: 고정 입력 + 임의 입력', async () => {
    const samples = loneSurrogateSamples(2000, 20261129)
    const withLone = samples.filter((s) => LONE_SURROGATE_RE.test(s)).length
    expect(withLone).toBeGreaterThanOrEqual(1800)
    const { bad, compared } = await compareAll([...loneSurrogateFixed, ...samples])
    process.stderr.write(`[gemma parity 서로게이트] 비교 ${compared}개(고정 ${loneSurrogateFixed.length}, 임의 ${samples.length} 중 짝 없는 것 ${withLone}), 차이 ${bad.length}개\n`)
    expect(bad).toEqual([])
  }, 600000)

  it('최신 유니코드 글자(유니코드 15~16)', async () => {
    const inputs = newUnicodeInputs()
    expect(inputs.length).toBe(NEW_UNICODE_CODE_POINTS.length * 7)
    const { bad, compared } = await compareAll(inputs)
    process.stderr.write(`[gemma parity 최신 유니코드] 비교 ${compared}개(글자 ${NEW_UNICODE_CODE_POINTS.length}개 x 모양 7개), 차이 ${bad.length}개\n`)
    expect(bad).toEqual([])
  }, 600000)
})
