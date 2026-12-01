// 순수 함수 교차 확인이 양쪽(원본·이 프로젝트)에 똑같이 주는 바깥 세계.
// 원본 함수는 가짜로 바꾸지 않는다. 바꾸는 것은 원본이 읽는 전역(DBState.db, selectedCharID, CharEmotion, location.hash)에 값을 넣는 일과
// 알림창(alert.ts 의 함수)·파일 고르기·내려받기 같은 바깥 세계뿐이다.
import { get } from 'svelte/store'
import { createBlankChar } from '../../src/domain/characterLookup'
import { prepareOriginalDb } from './originalDb'
import { installOriginalDialogFake } from './chatOriginal'
import { makeDialogFake, plain } from './chatWorld'
import type { DialogCall } from './chatWorld'

// 원본 DB 와 선택된 캐릭터 번호를 원본 스토어에 넣는다. 원본 modules.ts 의 모듈 전역 캐시도 비운다.
export async function setOriginalWorld(db: Record<string, any>, selectedCharID: number, emotion: Record<string, any> = {}): Promise<any> {
  const stores: any = await import('src/ts/stores.svelte')
  const modulesMod: any = await import('src/ts/process/modules')
  const original = await prepareOriginalDb(structuredClone(db))
  stores.selectedCharID.set(selectedCharID)
  stores.CharEmotion.set(structuredClone(emotion))
  modulesMod.refreshModules()
  return original
}

export async function originalCharEmotion(): Promise<any> {
  const stores: any = await import('src/ts/stores.svelte')
  return plain(get(stores.CharEmotion))
}

// 원본 알림창 함수를 기록하는 가짜로 바꿔 fn 을 돌리고 기록을 돌려준다.
export async function withOriginalDialog<T>(answers: string[], fn: () => Promise<T> | T): Promise<{ value: T; calls: DialogCall[] }> {
  const d = await installOriginalDialogFake(answers)
  try {
    const value = await fn()
    return { value, calls: d.fake.calls }
  } finally {
    d.restore()
  }
}

// 이 프로젝트 쪽 알림창 가짜
export function projectDialog(answers: string[] = []) {
  const fake = makeDialogFake(answers)
  return { dialog: fake.dialog, calls: fake.calls }
}

// 캐릭터 하나(원본과 이 프로젝트가 같은 값으로 시작하게 이 프로젝트의 빈 캐릭터 만들기를 쓴다).
export function blankChar(chaId: string, over: Record<string, any> = {}): any {
  const c: any = { ...createBlankChar(() => chaId), ...structuredClone(over) }
  // 원본 setDatabase 는 채팅마다 isStreaming 을 채운다(reference/src/ts/storage/database.svelte.ts). 양쪽이 같은 값으로 시작하게 미리 넣는다.
  if (Array.isArray(c.chats)) c.chats = c.chats.map((x: any) => ({ isStreaming: false, ...x }))
  return c
}

// 값이나 던진 오류(종류와 문구)를 같은 모양으로 만든다.
export type Settled<T> = { ok: T } | { err: string }
export function settleSync<T>(fn: () => T): Settled<T> {
  try {
    return { ok: fn() }
  } catch (e: any) {
    return { err: `${e?.constructor?.name}: ${e?.message}` }
  }
}
export async function settleAsync<T>(fn: () => Promise<T> | T): Promise<Settled<T>> {
  try {
    return { ok: await fn() }
  } catch (e: any) {
    return { err: `${e?.constructor?.name}: ${e?.message}` }
  }
}

// console.log 같은 출력을 기록한다. 끝나면 돌려놓는다.
export async function captureConsoleLog<T>(fn: () => Promise<T> | T): Promise<{ value: T; logs: unknown[][] }> {
  const logs: unknown[][] = []
  const saved = console.log
  console.log = (...a: unknown[]) => void logs.push(structuredClone(a))
  try {
    const value = await fn()
    return { value, logs }
  } finally {
    console.log = saved
  }
}
