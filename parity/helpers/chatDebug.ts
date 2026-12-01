// CHAT_DEBUG 환경 변수가 있을 때만 원본 쪽 결과를 표준 오류로 보여 준다(사례가 의도한 일을 하는지 볼 때 쓴다).
import type { ChatOutcome } from './chatWorld'

export function debugOutcome(label: string, o: ChatOutcome): void {
  if (!process.env.CHAT_DEBUG) return
  const msgs = o.db.characters?.[0]?.chats?.[0]?.message
  process.stderr.write(
    JSON.stringify(
      {
        label,
        result: o.result,
        thrown: o.thrown,
        stack: o.thrownStack,
        dialog: o.dialog,
        stages: o.stages,
        doing: o.doing,
        requests: o.requests.map((r) => ({ url: r.url, body: r.body })),
        last: msgs?.slice(-2),
      },
      null,
      1,
    ) + '\n',
  )
}
