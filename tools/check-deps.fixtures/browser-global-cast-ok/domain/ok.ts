export const p = (globalThis as any).process
export const q = (globalThis as any).fetch
export const r = (globalThis as any).notAGlobalName
export const s = (globalThis as any).setTimeout
export function t(globalThis: any) { return (globalThis as any).window }
const other = { window: 1, document: 2 }
export const u = (other as any).window
export const v = (other as any)['document']
export const w = (globalThis as any)['doc' + 'ument']
