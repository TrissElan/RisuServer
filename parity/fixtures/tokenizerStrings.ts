// 토크나이저 교차 확인용 문자열. 직접 만든 글이다(example/ 의 글은 쓰지 않는다).
const english1 = 'The quick brown fox jumps over the lazy dog.'
const english2 = "It's a fine morning; we shouldn't waste it indoors, should we?"
const english3 = 'Tokenizers split text into pieces called tokens, and counts differ per model.'
const korean = '안녕하세요, 오늘은 날씨가 정말 좋네요. 토큰 수를 세어 봅시다.'
const japanese = 'こんにちは、今日はいい天気ですね。トークンを数えてみましょう。'

export const specialTokenShapes = [
  '<|endoftext|>',
  'a<|fim_prefix|>b',
  '<|im_start|>user',
  '<s>',
  '</s>',
  '[INST]',
  '<EOT>',
  '<|begin_of_text|>',
]

const codeSnippet = `function add(a, b) {
  const sum = a + b;
  if (sum > 10) { return sum * 2; }
  return sum;
}
`

function makeLong(): string {
  const parts = [english1, english2, english3, korean, japanese, codeSnippet]
  let out = ''
  let i = 0
  while (out.length < 100_000) {
    out += parts[i % parts.length] + '\n'
    i++
  }
  return out
}

export const tokenizerStrings: { label: string; text: string }[] = [
  { label: '빈 글', text: '' },
  { label: 'hello world', text: 'hello world' },
  { label: '영어 1', text: english1 },
  { label: '영어 2', text: english2 },
  { label: '영어 3', text: english3 },
  { label: '한국어', text: korean },
  { label: '일본어', text: japanese },
  { label: '이모지', text: '😀👍🏽👨‍👩‍👧‍👦 🇰🇷' },
  { label: '공백·줄바꿈·탭', text: '  a\tb\n\n  c \t\n d  \r\n e' },
  { label: '숫자·기호', text: '1234567890 3.14159 $&*' },
  ...specialTokenShapes.map((t) => ({ label: `특수 토큰 ${t}`, text: t })),
  { label: '코드', text: codeSnippet },
  { label: '긴 글', text: makeLong() },
]

export const sampleEnglish = english1
export const sampleKorean = korean
export const sampleSpecial = '<|endoftext|>'
