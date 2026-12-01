/// <reference path="./u.ts" />
/// <reference types="node" />
import { createRequire } from 'node:module'
import fs = require('node:fs')
const req = createRequire(import.meta.url)
export const x = require('./u.ts')
export const y = req('./u.ts')
export { fs }
