import type { character } from '../../domain/character'

// 원본: reference/src/ts/util.ts:242-254 (못 찾으면 'Unknown Character' 빈 캐릭터를 돌려주며 null 은 없다. 구현은 src/domain/characterLookup.ts 의 findCharacterbyId 를 연결하는 쪽이 넘긴다)
export type FindCharacterById = (id: string) => character
