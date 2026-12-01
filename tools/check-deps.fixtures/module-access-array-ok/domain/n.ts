declare const arr: unknown[]
const [getBuiltinModule] = arr
export function f([getBuiltinModule]: unknown[]) { return getBuiltinModule }
export function g({ a: [getBuiltinModule] }: { a: unknown[] }) { return getBuiltinModule }
export { getBuiltinModule }
