// 짝 없는 서로게이트 입력 모음. 토크나이저 교차 확인(parity/tokenizer.test.ts, parity/tokenizerGemma.test.ts)이 함께 쓴다.
import fc from 'fast-check'

export const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

export const loneSurrogateFixed: string[] = [
  '\uD800', '\uDBFF', '\uDC00', '\uDFFF',
  'a\uDC00b', '\uDC00\uD800', '\uD800\uD800', 'x\uD83D',
  '\uD83D😀', '😀\uDE00', ' \uD800 ', '\uD800abc', '1\uD8002',
  '\uD800<|eot_id|>\uDC00', '가\uD800나', '\n\uDFFF\n', '\u{10FFFF}',
  'a\uD800'.repeat(500),
]

// 무작위 서로게이트끼리 새 짝이 생기지 않게 만든다: 낮은 것들 다음 높은 것들 순서로만 잇고(높은 것 바로 뒤에 낮은 것이 오지 않는다),
// 그 앞뒤에는 서로게이트가 아닌 글을 둔다. 무작위로 짝이 생기면 최신 유니코드 글자가 되는데, 그런 글자는
// 짝 없는 서로게이트와 다른 확인 대상이라(최신 유니코드 글자는 tokenizerGemma.test.ts 의 별도 사례가 확인한다), 서로게이트 확인과 섞이지 않게 한다.
export function loneSurrogateSamples(numRuns: number, seed: number): string[] {
  const alphabet = fc.constantFrom('a', 'Z', '1', '9', ' ', '  ', '\n', '\t', '\r\n', '!', '.', "'s", '가', '한', '日', '😀', '\uFFFD', '<|eot_id|>', '<|begin_of_text|>')
  const run = fc
    .tuple(
      fc.array(fc.integer({ min: 0xdc00, max: 0xdfff }), { maxLength: 2 }),
      fc.array(fc.integer({ min: 0xd800, max: 0xdbff }), { maxLength: 2 }),
    )
    .map(([lows, highs]) => String.fromCharCode(...lows) + String.fromCharCode(...highs))
  const text = fc
    .array(fc.tuple(alphabet, run), { minLength: 1, maxLength: 12 })
    .map((pairs) => pairs.map(([a, r]) => a + r).join(''))
  return fc.sample(text, { numRuns, seed })
}
