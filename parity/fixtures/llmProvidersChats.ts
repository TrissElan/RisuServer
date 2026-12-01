// Google·Anthropic·NovelAI 교차 확인에 쓰는 채팅 입력. 기대값은 없다(원본과 이 프로젝트의 결과를 서로 비교한다).
// 그림 데이터 주소는 만든 값이다(실제 그림이 아니다).
export const PNG_DATA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
export const JPEG_DATA = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='
export const WAV_DATA = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA='
export const MP4_DATA = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDE='

export function sigModal(source: string, content = 'SIGCONTENT'): any {
  const json = JSON.stringify({ source, sourceFormat: 0, signatures: [{ type: 'text', content }] })
  return { type: 'signature', base64: Buffer.from(json, 'utf-8').toString('base64') }
}

export const chatPlain: any[] = [
  { role: 'system', content: 'You are a helpful roleplay partner.' },
  { role: 'user', content: 'Hello there.' },
  { role: 'assistant', content: 'Hi! How can I help?' },
  { role: 'user', content: 'Tell me a story.' },
]

export const chatNoSystem: any[] = [
  { role: 'user', content: 'Only user message.' },
]

export const chatSystemOnly: any[] = [
  { role: 'system', content: 'Only a system prompt.' },
]

export const chatEmptySystem: any[] = [
  { role: 'system', content: '' },
  { role: 'user', content: 'After empty system.' },
]

export const chatSameRole: any[] = [
  { role: 'system', content: 'SYS' },
  { role: 'user', content: 'first user' },
  { role: 'user', content: 'second user' },
  { role: 'assistant', content: 'first reply' },
  { role: 'assistant', content: 'second reply' },
  { role: 'system', content: 'mid system after assistant' },
  { role: 'user', content: 'third user' },
  { role: 'system', content: 'mid system after user' },
  { role: 'function', content: 'function output', name: 'fn' },
  { role: 'user', content: 'last' },
]

export const chatStartsWithAssistant: any[] = [
  { role: 'system', content: 'SYS' },
  { role: 'assistant', content: 'assistant first' },
  { role: 'user', content: 'then user' },
]

export const chatMultimodal: any[] = [
  { role: 'system', content: 'SYS' },
  { role: 'user', content: 'look at these', multimodals: [
    { type: 'image', base64: PNG_DATA },
    { type: 'audio', base64: WAV_DATA },
    { type: 'video', base64: MP4_DATA },
  ] },
  { role: 'assistant', content: 'seen' },
  { role: 'user', content: 'another', multimodals: [{ type: 'image', base64: JPEG_DATA }] },
]

export const chatCache: any[] = [
  { role: 'system', content: 'SYS', cachePoint: true },
  { role: 'user', content: 'cached user', cachePoint: true },
  { role: 'assistant', content: 'cached assistant' },
  { role: 'user', content: 'uncached user' },
  { role: 'user', content: 'cached merged user', cachePoint: true },
]

export function chatWithToolCall(id: string, name: string): any[] {
  return [
    { role: 'system', content: 'SYS' },
    { role: 'user', content: 'use a tool' },
    { role: 'assistant', content: `before call\n<tool_call>${id}\uF100${name}</tool_call>\n\nafter call` },
    { role: 'user', content: 'thanks' },
  ]
}

export const toolDef = {
  name: 'get_weather',
  description: 'Get the weather',
  inputSchema: {
    type: 'object',
    properties: { city: { type: 'string', description: 'City name' }, unit: { type: 'string', enum: ['c', 'f'] } },
    required: ['city'],
    additionalProperties: false,
    $schema: 'http://json-schema.org/draft-07/schema#',
  },
}

export const toolDef2 = {
  name: 'roll',
  description: 'Roll dice',
  inputSchema: { type: 'object', properties: { sides: { type: 'number' } } },
}

export const JSON_SCHEMA_INTERFACE = `interface Reply {
  answer: string
  score: number
  tags: string[]
}`
