// 트리거 교차 확인 사례를 짧게 쓰는 도우미. 원본·이 프로젝트에 같은 값을 넣는다.
import type { TriggerScenario } from '../helpers/trigger'

export const MSGS = (): any[] => [
  { role: 'user', data: 'u0 apple' },
  { role: 'char', data: 'c1 {{char}} banana' },
  { role: 'user', data: 'u2 Cherry' },
]

export const trig = (effect: any[], o: Record<string, any> = {}): any => ({
  comment: 't',
  type: 'manual',
  conditions: [],
  effect,
  ...o,
})

// V2 효과. indent 는 맨 위 0.
export const v2 = (type: string, props: Record<string, any> = {}, indent = 0): any => ({ type, indent, ...props })

// 값(value) 형 인자 하나를 짧게
export const val = (x: string) => ({ value: x, valueType: 'value' as const })

// 효과 목록을 수동 트리거 't' 하나로 실행하는 사례
export function sc(effects: any[], extra: Partial<TriggerScenario> = {}, triggerOpts: Record<string, any> = {}): TriggerScenario {
  const { char, chat, ...rest } = extra
  return {
    mode: 'manual',
    arg: { manualName: 't' },
    char: { lowLevelAccess: true, triggerscript: [trig(effects, triggerOpts)], ...char },
    chat: { message: MSGS(), scriptstate: {}, note: 'NOTE', ...chat },
    ...rest,
  }
}

// 사례 결과의 채팅 변수
export const vars = (o: { state: any }): Record<string, string> => o.state.char0.chats[0].scriptstate

// processMultiCommand 로 돌리는 사례
export function cmd(command: string, extra: Partial<TriggerScenario> = {}): TriggerScenario {
  const { char, chat, ...rest } = extra
  return {
    command,
    char: { ...char },
    chat: { message: MSGS(), scriptstate: {}, note: 'NOTE', ...chat },
    ...rest,
  }
}
