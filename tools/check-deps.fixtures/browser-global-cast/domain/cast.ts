export const a = (globalThis as any).window
export const b = (<any>globalThis).document
export const c = (globalThis as unknown as Record<string, unknown>).localStorage
export const d = ((globalThis as any)).navigator
export const e = (globalThis as any)['DOMParser']
export const f = (globalThis!).location
export const g = (globalThis satisfies object as any).sessionStorage
export const h = (globalThis as any).requestAnimationFrame
