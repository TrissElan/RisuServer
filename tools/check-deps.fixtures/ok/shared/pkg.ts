import crc32 from 'crc/crc32'
import rfdc from 'rfdc'
import { describe } from 'vitest'
import type { V4Options } from '@types/uuid'
import { readFileSync } from 'node:fs'
export const lazy = () => import(`./util.ts`)
export { crc32, rfdc, describe, readFileSync }
export type U = V4Options
