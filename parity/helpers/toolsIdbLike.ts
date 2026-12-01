// 도구 호출 기록(mcp.ts:355-364)의 원본 저장소를 IndexedDB 처럼 만드는 바깥 세계 가짜.
// 원본은 localforage 로 브라우저 IndexedDB 에 call 객체를 그대로 넣는다(구조화 복제). parity 환경(happy-dom)에는 indexedDB 가 없어
// localforage 가 localStorage 드라이버(JSON)를 쓰므로, 드라이버가 값을 글자로 바꾸는 자리(serializer)만 structuredClone 으로 바꾼다.
// localforage 와 원본 코드는 바꾸지 않는다. storeHarness 의 cloneValue 는 undefined 키를 버려 IndexedDB 와 다르므로 쓰지 않는다.
import localforage from 'localforage'

let installed = false
export async function installStructuredCloneStorage(): Promise<void> {
  if (installed) return
  installed = true
  const probe = localforage.createInstance({ name: '__probe-structured', storeName: '__probe-structured' })
  await probe.ready()
  const ser = (probe as any)._dbInfo.serializer
  const table = new Map<string, unknown>()
  const PREFIX = 'idb-structured:'
  let n = 0
  const origDeserialize = ser.deserialize
  // localforage 의 localStorage 드라이버 setItem 은 콜백의 두 번째 인자(오류)가 있으면 reject 한다(localforage.js:2357-2360).
  ser.serialize = (value: unknown, cb: (s: string | null, e?: unknown) => void) => {
    try {
      const key = PREFIX + ++n
      table.set(key, structuredClone(value))
      cb(key)
    } catch (e) {
      cb(null, e)
    }
  }
  ser.deserialize = (s: string) => (typeof s === 'string' && s.startsWith(PREFIX) ? structuredClone(table.get(s)) : origDeserialize(s))
}
