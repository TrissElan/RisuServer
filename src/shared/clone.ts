import rfdc from 'rfdc'

const rfdcClone = rfdc({
  circles: false,
})

// 원본: reference/src/ts/polyfill.ts:15-21
export function safeStructuredClone<T>(data: T): T {
  try {
    return structuredClone(data)
  } catch {
    return rfdcClone(data)
  }
}
