// 허브에서 막은 제작자 목록을 다루는 순수 함수들.
import type { BlockedRealmCreator } from '../../domain/misc'

type RealmCreatorData = {
    creator?: string
}

// 원본: reference/src/ts/realmBlocking.ts:7-9
export function isRealmCreatorBlocked(blockedCreators: BlockedRealmCreator[], creator?: string): boolean {
    return !!creator && blockedCreators.some((blockedCreator) => blockedCreator.id === creator)
}

// 원본: reference/src/ts/realmBlocking.ts:11-20
export function addBlockedRealmCreator(
    blockedCreators: BlockedRealmCreator[],
    creator: BlockedRealmCreator,
): BlockedRealmCreator[] {
    if (!creator.id || isRealmCreatorBlocked(blockedCreators, creator.id)) {
        return blockedCreators
    }

    return [...blockedCreators, creator]
}

// 원본: reference/src/ts/realmBlocking.ts:22-27
export function removeBlockedRealmCreator(
    blockedCreators: BlockedRealmCreator[],
    creatorId: string,
): BlockedRealmCreator[] {
    return blockedCreators.filter((blockedCreator) => blockedCreator.id !== creatorId)
}

// 원본: reference/src/ts/realmBlocking.ts:29-34
export function filterBlockedRealmCards<T extends RealmCreatorData>(
    cards: T[],
    blockedCreators: BlockedRealmCreator[],
): T[] {
    return cards.filter((card) => !isRealmCreatorBlocked(blockedCreators, card.creator))
}
