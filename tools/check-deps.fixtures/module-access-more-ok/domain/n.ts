declare const obj: { a: unknown, require: unknown, sub: { require: unknown } }
const { a: getBuiltinModule } = obj
const { 'require': r1 } = obj
export const r2 = obj['require']
export const r3 = obj.sub.require
export const s = { getBuiltinModule: 2, module: 1 }
export { getBuiltinModule, r1 }
