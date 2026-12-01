// 채팅 보내기 교차 확인용 바깥 서버 응답 도우미. 기억(요약·임베딩)이 몇 번 요청할지 미리 알 수 없는 사례에서 요청을 보고 답한다.
// 양쪽(원본·이 프로젝트)이 같은 요청을 보내므로 같은 답을 받는다. 어긋나면 요청이 달라진 것이다.
import { fakeVector } from '../../src/engine/memory/embedding/embedding.testkit'
import type { OuterRequest, Responder } from './llmCoreNet'
import { jsonRes } from './llmCoreNet'
import { hashText } from './memoryWorld'

export function oaiBodyOf(text: string): any {
  return { choices: [{ message: { role: 'assistant', content: text } }] }
}

// 요약 요청을 알아보는 규칙: 메시지 글에 summar 가 있고 메시지가 적다.
function isSummary(messages: any[]): boolean {
  if (messages.length > 4) return false
  return messages.some((m) => typeof m.content === 'string' && /summar/i.test(m.content))
}

// 요청 종류에 따라 답한다. 임베딩은 가짜 벡터, 요약은 입력에서 정해지는 글, 나머지는 main.
export function smartResponder(main: string, seen?: { kinds: string[] }): Responder {
  return (req: OuterRequest) => {
    const body = req.body ? JSON.parse(req.body) : {}
    if (req.url.endsWith('/embeddings')) {
      seen?.kinds.push('embed')
      const inputs: string[] = Array.isArray(body.input) ? body.input : [body.input]
      return jsonRes({ data: inputs.map((t) => ({ embedding: fakeVector(t) })) })(req)
    }
    const messages: any[] = body.messages ?? []
    if (isSummary(messages)) {
      seen?.kinds.push('summary')
      const text = JSON.stringify(messages)
      const h = hashText(text)
      return jsonRes(oaiBodyOf(`Sum#${h} alpha.\n\nBeta#${h} beta.`))(req)
    }
    seen?.kinds.push('main')
    return jsonRes(oaiBodyOf(main))(req)
  }
}
