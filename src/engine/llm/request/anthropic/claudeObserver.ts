// Claude 프롬프트 캐시 유지용 관찰자. 마지막 요청을 4분 30초가 지나면 max_tokens 10 으로 다시 보내 캐시를 살려 둔다.
// 원본은 모듈 전역 변수와 setInterval 을 썼다. 여기서는 만드는 함수가 돌려주는 객체 안에 두고, 주기 실행은 인자로 받는다.
import type { Clock } from '../../../../ports/clock'
import type { HttpClient } from '../../../../ports/http'
import { safeStructuredClone } from '../../../../shared/clone'

export interface ClaudeObserverDeps {
    // 원본: globalFetch (observer.svelte.ts:2)
    http: Pick<HttpClient, 'globalFetch'>
    // 원본: Date.now() (observer.svelte.ts:109, 138, 146)
    clock: Clock
    // 원본: setInterval(func, 20000) (observer.svelte.ts:150). 한 번 시작하면 멈추지 않는다.
    setRepeatingTimer(callback: () => void, intervalMs: number): void
}

// 원본: reference/src/ts/observer.svelte.ts:93-151 (registerClaudeObserver 와 claudeObserver)
export function createClaudeObserver(deps: ClaudeObserverDeps) {
    let claudeObserverRunning = false
    let lastClaudeObserverLoad = 0
    let lastClaudeRequestTimes = 0
    let lastClaudeObserverPayload: any = null
    let lastClaudeObserverHeaders: any = null
    let lastClaudeObserverURL: any = null

    function claudeObserver(){
        if(claudeObserverRunning){
            return
        }
        claudeObserverRunning = true

        const fetchIt = async (tries = 0)=>{
            const res = await deps.http.globalFetch(lastClaudeObserverURL, {
                body: lastClaudeObserverPayload,
                headers: lastClaudeObserverHeaders,
                method: "POST"
            })
            if(res.status >= 400){
                if(tries < 3){
                    fetchIt(tries + 1)
                }
            }
        }

        const func = ()=>{
            //request every 4 minutes and 30 seconds
            if(lastClaudeObserverLoad > deps.clock.now() - 1000 * 60 * 4.5){
                return
            }

            if(lastClaudeRequestTimes > 4){
                return
            }
            fetchIt()
            lastClaudeObserverLoad = deps.clock.now()
            lastClaudeRequestTimes += 1
        }

        deps.setRepeatingTimer(func, 20000)
    }

    return {
        // 원본: reference/src/ts/observer.svelte.ts:103-115
        registerClaudeObserver(arg:{
            url:string,
            body:any,
            headers:any,
        }) {
            lastClaudeRequestTimes = 0
            lastClaudeObserverLoad = deps.clock.now()
            lastClaudeObserverPayload = safeStructuredClone(arg.body)
            lastClaudeObserverHeaders = arg.headers
            lastClaudeObserverURL = arg.url
            lastClaudeObserverPayload.max_tokens = 10
            claudeObserver()
        },
    }
}
