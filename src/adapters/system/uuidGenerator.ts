// IdGenerator 의 Node 구현. 원본이 쓰던 uuid 패키지의 v4 와 같은 것이다.
import { v4 } from 'uuid'
import type { IdGenerator } from '../../ports/id'

// 원본: reference/src/ts/bootstrap.ts:11 (import { v4 as uuidv4 } from 'uuid'). 원본 전체가 같은 v4 를 쓴다.
export function createUuidGenerator(): IdGenerator {
    return { uuid: () => v4() }
}
