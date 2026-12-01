// 원본은 브라우저(Chromium)에서 돌았고 parity 의 원본은 Node 위에서 돈다. 그 차이의 오류 문구를 이 한 곳에 둔다.
// 문구는 src/adapters/http/browserFetchErrors.ts, parity/llmHttp.test.ts 와 같다.

export type FetchEngine = 'chromium' | 'node'

// 연결 실패(거절, 이름 해석 실패, 끊김 등)에 fetch 가 던지는 오류. Chromium 은 'Failed to fetch', Node(undici)는 'fetch failed'.
export function networkFailureError(engine: FetchEngine): TypeError {
  return new TypeError(engine === 'chromium' ? 'Failed to fetch' : 'fetch failed')
}

// 원본 코드가 Node 위에서 스스로 만든 오류 글 중 브라우저에서 글이 달라지는 것.
// 표에 없는 차이는 그대로 비교에서 실패한다.
const NODE_TO_CHROMIUM: ReadonlyArray<readonly [string, string]> = [['TypeError: Invalid URL', "TypeError: Failed to construct 'URL': Invalid URL"]]

// 값 안의 글(배열·일반 객체 안쪽 포함)에서 Node 의 오류 글을 Chromium 의 글로 바꾼 새 값을 돌려준다. 원래 값은 고치지 않는다.
export function toChromiumErrorText<T>(v: T): T {
  if (typeof v === 'string') {
    let s: string = v
    for (const [from, to] of NODE_TO_CHROMIUM) s = s.replaceAll(from, to)
    return s as unknown as T
  }
  if (Array.isArray(v)) return v.map((x) => toChromiumErrorText(x)) as unknown as T
  if (v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = toChromiumErrorText(x)
    return out as T
  }
  return v
}
