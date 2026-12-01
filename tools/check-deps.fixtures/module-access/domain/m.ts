import * as M from 'node:module'
import type { Module } from 'module'
const r = require
const viaProp = (globalThis as any).module.require('./u.ts')
const b = process.getBuiltinModule('node:fs')
const c = (M as any)['createRequire']
export const cfg = { require: 1 }
export const p = cfg.require
export { r, viaProp, b, c }
export type { Module }
