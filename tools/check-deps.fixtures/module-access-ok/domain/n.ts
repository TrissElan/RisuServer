export const cfg = { require: 1, getBuiltinModule: 2 }
export const a = cfg.require
const o = { call: (x: unknown) => x, apply: (x: unknown) => x }
export const b = o.call(1)
export const c = o.apply(2)
const tag = (s: TemplateStringsArray) => s[0]
export const d = tag`x`
require: for (let i = 0; i < 2; i++) {
  if (i === 0) continue require
  break require
}
