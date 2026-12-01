// 아직 연결되지 않은 자리. 부르면 이름을 담아 던진다. 빈 함수로 메우지 않는다.
export const NOT_CONNECTED_PREFIX = '아직 연결되지 않음: '

export class NotConnectedError extends Error {
    constructor(readonly feature: string) {
        super(`${NOT_CONNECTED_PREFIX}${feature}`)
        this.name = 'NotConnectedError'
    }
}

// 부르면 NotConnectedError 를 던지는 함수(Promise 를 돌려주는 자리에서도 같은 동작이다: 던진 것이 거절로 바뀐다).
export function notConnected<A extends unknown[] = unknown[], R = never>(feature: string): (...args: A) => R {
    return () => {
        throw new NotConnectedError(feature)
    }
}
