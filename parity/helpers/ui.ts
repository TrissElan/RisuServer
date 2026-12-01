// 알림·입력창·내려받기·파일 선택의 가짜. 바깥 세계(화면, 브라우저)만 가짜로 바꾼다.
// 원본 구성요소(화면)가 하던 일(알림창에 답을 넣기)을 대신한다.

const g = globalThis as any

export interface AlertRecord {
  type: string
  msg: string
  // 확인·입력창을 띄운 원본 함수 이름(호출 스택에서 찾는다)
  origin?: string
  // 가짜가 넣은 답. 준비한 답이 없었으면 undefined
  answer?: string
}

export const alertHistory: AlertRecord[] = []
export const answers: string[] = []
export const unanswered: string[] = []
const fileChoices: { name: string; bytes: Uint8Array }[] = []
let alertInstalled = false

// 원본 alertStore(reference/src/ts/stores.svelte.ts:54)를 구독해 기록하고, 'ask'/'input' 에 답을 넣는다.
// 원본 alertConfirm(alert.ts:195-205), alertInput(261-273)은 type 이 'none' 이 될 때까지 기다린다.
// 원본: reference/src/ts/alert.ts:195-205 (alertConfirm 이 alertStore.set 을 동기로 부른다)
// 원본: reference/src/ts/characterCards.ts:159,969-974, reference/src/ts/process/modules.ts:254-256,311-315 (같은 문구 lowLevelAccessConfirm 이라 띄운 함수로 구별한다)
const ORIGIN_PATTERN = /\bat (?:async )?(?:Object\.)?(readModule|importCharacterCardSpec|importModule|importCharacterProcess)\b/

function findOrigin(): string {
  const limit = Error.stackTraceLimit
  Error.stackTraceLimit = 100
  const stack = new Error().stack ?? ''
  Error.stackTraceLimit = limit
  for (const line of stack.split('\n')) {
    const m = ORIGIN_PATTERN.exec(line)
    if (m) return m[1]
  }
  return 'unknown'
}

export async function installAlertFake(): Promise<void> {
  if (alertInstalled) return
  const { alertStore } = await import('src/ts/stores.svelte')
  alertStore.subscribe((v: any) => {
    if (v.type === 'ask' || v.type === 'input') {
      const record: AlertRecord = { type: v.type, msg: v.msg, origin: findOrigin() }
      alertHistory.push(record)
      queueMicrotask(() => {
        if (answers.length === 0) {
          unanswered.push(`${v.type}: ${v.msg}`)
          alertStore.set({ type: 'none', msg: '' } as any)
          return
        }
        const answer = answers.shift() as string
        record.answer = answer
        alertStore.set({ type: 'none', msg: answer } as any)
      })
      return
    }
    alertHistory.push({ type: v.type, msg: v.msg })
  })
  alertInstalled = true
}

export function alertMark(): number {
  return alertHistory.length
}

// 알림 문구를 언어 키로 바꾼다. 모르는 문구는 그대로 둔다.
// 문구 근거: reference/src/lang/en.ts:20 (errors.noData), 25 (errors.wrongPassword), 788 (successImport)
const ALERT_TEXT: Record<string, string> = {
  "The file is invalid, or it's data is corrupted.": 'noData',
  'Wrong Password': 'wrongPassword',
  'Successfuly imported': 'successImport',
}
export function alertKey(msg: string): string {
  return ALERT_TEXT[msg] ?? msg
}

// 알림 기록에서 'error', 'normal' 만 순서대로 '<종류> <키>' 로 만든다. 'wait', 'none', 'ask' 등은 담지 않는다.
// 종류: reference/src/ts/alert.ts:9 (alertData.type), alertError 31-74 ('error'), alertNormal 85-90 ('normal')
export function noticeList(records: AlertRecord[]): string[] {
  return records.filter((a) => a.type === 'error' || a.type === 'normal').map((a) => `${a.type} ${alertKey(a.msg)}`)
}

// 원본 exportCharacterCard 등은 예외를 잡아 alertError(alert.ts:31-74)로 'error' 를 넣고 끝나므로 호출 뒤에 확인한다.
export function expectNoAlertError(sinceIndex: number): void {
  const bad = alertHistory.slice(sinceIndex).filter((a) => a.type === 'error')
  if (bad.length > 0) {
    throw new Error(`원본이 오류 알림을 냈다: ${bad.map((b) => b.msg).join(' | ')}`)
  }
}

export function queueAnswer(a: string): void {
  answers.push(a)
}

export interface DownloadRecord {
  name: string
  data?: Uint8Array
  blob?: Blob
}

function downloads(): DownloadRecord[] {
  return (g.__parityDownloads ??= [])
}

// 내려받은 것을 꺼내고 목록을 비운다.
export async function takeDownloads(): Promise<{ name: string; data: Uint8Array }[]> {
  const list = downloads().splice(0)
  const out: { name: string; data: Uint8Array }[] = []
  for (const d of list) {
    if (d.data) out.push({ name: d.name, data: d.data })
    else if (d.blob) out.push({ name: d.name, data: new Uint8Array(await d.blob.arrayBuffer()) })
  }
  return out
}

export function queueFileChoice(name: string, bytes: Uint8Array): void {
  fileChoices.push({ name, bytes })
}

let domInstalled = false

// 원본 downloadFile(globalApi.svelte.ts:69-98, isTauri 거짓 경로)과 selectFileByDom(util.ts:166-201)이 쓰는 DOM 동작을 가로챈다.
export function installDomFakes(): void {
  if (domInstalled) return
  domInstalled = true
  const blobs = new Map<string, Blob>()
  let n = 0
  ;(URL as any).createObjectURL = (blob: Blob) => {
    n += 1
    const u = `blob:parity/${n}`
    blobs.set(u, blob)
    return u
  }
  ;(URL as any).revokeObjectURL = (_u: string) => {
    // 원본은 10초 뒤 해제한다. 가짜는 이미 잡은 blob 을 유지한다.
  }

  const anchorClick = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    const name = this.getAttribute('download')
    if (name !== null && name !== undefined) {
      const href = this.getAttribute('href') ?? ''
      const blob = blobs.get(href)
      if (blob) {
        downloads().push({ name, blob })
        return
      }
    }
    return anchorClick.call(this)
  }

  const inputClick = HTMLInputElement.prototype.click
  HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
    if (this.type === 'file') {
      const choice = fileChoices.shift()
      if (!choice) {
        throw new Error('파일 선택창이 떴는데 queueFileChoice 로 넣은 파일이 없다')
      }
      const file = new File([choice.bytes], choice.name)
      Object.defineProperty(this, 'files', { value: [file], configurable: true })
      this.dispatchEvent(new Event('change'))
      return
    }
    return inputClick.call(this)
  }
}

export function resetUi(): void {
  alertHistory.length = 0
  answers.length = 0
  unanswered.length = 0
  fileChoices.length = 0
  downloads().length = 0
  g.__parityFetched = []
}
