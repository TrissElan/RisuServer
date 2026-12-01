import type { RandomSource } from '../../ports/random'

// 원본: reference/src/ts/process/stableDiff.ts:10 (lodash/random(lower, upper), 정수 둘)
// lodash 의 baseRandom 과 같은 식이다: lower + floor(random * (upper - lower + 1))
export function randomInt(random: RandomSource, lower: number, upper: number): number {
    return lower + Math.floor(random.random() * (upper - lower + 1))
}
