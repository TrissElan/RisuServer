// jsdom 은 타입 선언이 없다(@types/jsdom 미설치). 쓰는 것만 선언한다.
declare module 'jsdom' {
    export class JSDOM {
        constructor(html?: string, options?: Record<string, unknown>)
        readonly window: unknown
    }
}
