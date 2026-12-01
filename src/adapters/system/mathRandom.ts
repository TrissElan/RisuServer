// RandomSource 의 Node 구현. 원본이 Math.random() 으로 구하던 난수이다.
import type { RandomSource } from '../../ports/random'

// 원본: reference/src/ts/**/* 의 Math.random()
export function createMathRandom(): RandomSource {
    return { random: () => Math.random() }
}
