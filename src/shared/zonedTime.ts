// 시간대별 시각 계산. 이 앱의 데이터를 모르는 순수 도구다.

// 원본: reference/src/ts/parser/parser.svelte.ts:1139-1154 (Date 의 지역 시각 getter 6개가 돌려주던 값의 묶음)
export interface ZonedParts {
    year: number
    // 1~12
    month: number
    day: number
    hour: number
    minute: number
    second: number
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1139-1154, reference/src/ts/cbs.ts:521,1575,1597 (new Date() 의 getFullYear/getMonth+1/getDate/getHours/getMinutes/getSeconds)
// 같은 값을 timeZone 기준으로 구한다.
export function zonedParts(ms: number, timeZone: string): ZonedParts {
    const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
    })
    const out: ZonedParts = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 }
    for(const part of fmt.formatToParts(new Date(ms))){
        switch(part.type){
            case 'year': out.year = Number(part.value); break
            case 'month': out.month = Number(part.value); break
            case 'day': out.day = Number(part.value); break
            case 'hour': out.hour = Number(part.value); break
            case 'minute': out.minute = Number(part.value); break
            case 'second': out.second = Number(part.value); break
        }
    }
    return out
}
