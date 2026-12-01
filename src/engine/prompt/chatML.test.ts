import fc from 'fast-check'
import { expect, test } from 'vitest'
import { parseChatML } from './chatML'

// 원본 테스트: reference/src/ts/parser/tests/chatML.test.ts
// 원본은 vi.mock 으로 risuChatParser 를 항등 함수로 바꿨다. 여기서는 같은 항등 함수를 컨텍스트로 넘긴다.
const ctx = { chatParser: (s: string) => s }

const anythingNotToken = fc
  .string({ unit: 'grapheme' })
  .filter((s) => s !== '<|im_start|>' && s !== '<|im_sep|>' && s !== '<|im_end|>')
const anyRole = fc.constantFrom('assistant', 'system', 'user')

test('returns null if input does not start with <|im_start|>', () => {
  fc.assert(
    fc.property(anythingNotToken, (input) => {
      const result = parseChatML(ctx, input)
      expect(result).toBeNull()
    })
  )
})

test('parses ChatML', () => {
  fc.assert(
    fc.property(
      anyRole,
      anyRole,
      anythingNotToken,
      fc.constantFrom('<|im_sep|>', '\n', ' '),
      (role1, role2, content, sep) => {
        const input = `<|im_start|>${role1}${sep}${content}<|im_end|><|im_start|>${role2}${sep}${content}<|im_end|>`
        const result = parseChatML(ctx, input)

        expect(result).toHaveLength(2)
        // FIXME: Implementation includes <|im_end|> into content, trims, AND THEN removes ending token, thus content only gets leading spaces trimmed
        expect(result).toEqual([
          {
            role: role1,
            content: content.trimStart(),
            thoughts: [],
          },
          {
            role: role2,
            content: content.trimStart(),
            thoughts: [],
          },
        ])
      }
    )
  )
})

// FIXME: Defend against:
/*
<|im_start|>assistant
<|im_start|>assistant
*/
test.skip('parses ChatML without ending token', () => {
  expect(parseChatML(ctx, '<|im_start|>assistant\n<|im_start|>assistant')).toEqual([
    {
      role: 'assistant',
      content: '',
      thoughts: [],
    },
    {
      role: 'assistant',
      content: '',
      thoughts: [],
    },
  ])

  fc.assert(
    fc.property(
      anyRole,
      anyRole,
      anythingNotToken,
      fc.constantFrom('<|im_sep|>', '\n', ' '),
      (role1, role2, content, sep) => {
        const input = `<|im_start|>${role1}${sep}${content}<|im_start|>${role2}${sep}${content}`
        const result = parseChatML(ctx, input)

        expect(result).toHaveLength(2)
        // In this case, since there's no <|im_end|>, trimming removes both ends
        expect(result).toEqual([
          {
            role: role1,
            content: content.trim(),
            thoughts: [],
          },
          {
            role: role2,
            content: content.trim(),
            thoughts: [],
          },
        ])
      }
    ),
    { seed: 1735332051, path: '22:0', endOnFailure: true }
  )
})

test('extracts thoughts', () => {
  // FIXME: Empty thoughts leak <Thoughts> tag
  expect(parseChatML(ctx, '<|im_start|>assistant<|im_sep|><Thoughts></Thoughts> OK')).toEqual([
    {
      role: 'assistant',
      content: '<Thoughts></Thoughts> OK',
      thoughts: [],
    },
  ])

  fc.assert(
    fc.property(
      anythingNotToken.filter((s) => s.length > 0),
      anythingNotToken,
      (thoughts, content) => {
        const input = `<|im_start|>assistant<|im_sep|><Thoughts>${thoughts}</Thoughts>${content}<|im_end|>`
        const result = parseChatML(ctx, input)

        expect(result).toHaveLength(1)
        expect(result?.[0]).toEqual({
          role: 'assistant',
          content,
          thoughts: [thoughts],
        })
      }
    ),
    { seed: 409853665, path: '6:0', endOnFailure: true }
  )
})

// FIXME: /<Thoughts>(.+)<\/Thoughts>/gms
//        => Matches with the whole bulk of <Thoughts>Thought 1</Thoughts> Middle <Thoughts>Thought 2</Thoughts>
test.skip('extracts multiple thoughts', () => {
  const input = `<|im_start|>assistant<|im_sep|>Start <Thoughts>Thought 1</Thoughts> Middle <Thoughts>Thought 2</Thoughts> End<|im_end|>`
  const result = parseChatML(ctx, input)

  expect(result).toHaveLength(1)
  expect(result?.[0]).toEqual({
    role: 'assistant',
    content: 'Start  Middle  End',
    thoughts: ['Thought 1', 'Thought 2'],
  })
})

test('defaults to user role if unknown prefix', () => {
  fc.assert(
    fc.property(
      fc.string().filter((s) => s.trim().length > 0 && s !== 'assistant' && s !== 'system' && s !== 'user'),
      fc.string(),
      // No simple whitespace (ambiguous)
      fc.constantFrom('<|im_sep|>', '\n'),
      (prefix, content, sep) => {
        const input = `<|im_start|>${prefix}${sep}${content}<|im_end|>`
        const result = parseChatML(ctx, input)

        expect(result).toHaveLength(1)
        expect(result?.[0]).toEqual({
          role: 'user',
          // FIXME: Maybe don't include prefix & sep into content
          content: `${prefix}${sep}${content}`.trimStart(),
          thoughts: [],
        })
      }
    )
  )
})

test('handles empty segments', () => {
  const input = `<|im_start|><|im_start|><|im_start|>user<|im_sep|><|im_sep|>Content<|im_sep|><|im_end|><|im_end|><|im_end|>`
  const result = parseChatML(ctx, input)

  expect(result).toHaveLength(1)
  expect(result).toEqual([
    {
      role: 'user',
      content: '<|im_sep|>Content<|im_sep|><|im_end|><|im_end|>',
      thoughts: [],
    },
  ])
})

// 아래는 원본 코드를 읽어 손으로 구한 추가 경우다.
test('빈 문자열과 공백만 있는 입력은 null', () => {
  expect(parseChatML(ctx, '')).toBeNull()
  expect(parseChatML(ctx, '   \n ')).toBeNull()
})

test('앞뒤 공백은 잘라낸 뒤 시작 토큰을 확인한다', () => {
  expect(parseChatML(ctx, '  \n<|im_start|>system hello<|im_end|>\n')).toEqual([
    { role: 'system', content: 'hello', thoughts: [] },
  ])
})

test('시작 토큰만 있으면 빈 배열', () => {
  expect(parseChatML(ctx, '<|im_start|>')).toEqual([])
})

test('역할 접두사가 구분자 없이 이어진 글자(userx)는 user 접두사로 보지 않고 기본 user 에 본문으로 남는다', () => {
  expect(parseChatML(ctx, '<|im_start|>userx hi<|im_end|>')).toEqual([
    { role: 'user', content: 'userx hi', thoughts: [] },
  ])
})

test('<|im_sep|> 구분자는 줄바꿈 구분자보다 먼저 검사한다', () => {
  expect(parseChatML(ctx, '<|im_start|>assistant<|im_sep|>a\nb<|im_end|>')).toEqual([
    { role: 'assistant', content: 'a\nb', thoughts: [] },
  ])
})

test('유니코드 대리 쌍(이모지)이 든 본문을 깨뜨리지 않는다', () => {
  expect(parseChatML(ctx, '<|im_start|>user\n😀😀 안녕<|im_end|>')).toEqual([
    { role: 'user', content: '😀😀 안녕', thoughts: [] },
  ])
})

test('생각 태그는 줄바꿈을 가로질러 하나로 묶인다 (s 플래그), 가장 긴 구간', () => {
  expect(parseChatML(ctx, '<|im_start|>assistant\n<Thoughts>a\nb</Thoughts>본문<|im_end|>')).toEqual([
    { role: 'assistant', content: '본문', thoughts: ['a\nb'] },
  ])
  // 원본 결함(알려진): 생각 태그가 두 번 나오면 첫 시작과 마지막 끝을 한 덩어리로 본다
  expect(parseChatML(ctx, '<|im_start|>assistant\n<Thoughts>1</Thoughts>M<Thoughts>2</Thoughts>E<|im_end|>')).toEqual([
    { role: 'assistant', content: 'E', thoughts: ['1</Thoughts>M<Thoughts>2'] },
  ])
})

test('본문은 chatParser 를 거쳐 나온다', () => {
  const upper = { chatParser: (s: string) => s.toUpperCase() }
  expect(parseChatML(upper, '<|im_start|>user\nabc<|im_end|>')).toEqual([
    { role: 'user', content: 'ABC', thoughts: [] },
  ])
})

test('chatParser 는 생각 태그를 뺀 본문에만 호출된다', () => {
  const seen: string[] = []
  parseChatML({ chatParser: (s) => { seen.push(s); return s } }, '<|im_start|>assistant\n<Thoughts>t</Thoughts>x<|im_end|>')
  expect(seen).toEqual(['x'])
})
