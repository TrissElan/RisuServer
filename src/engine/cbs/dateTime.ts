// 시각 계산. 원본이 브라우저의 지역 시각(getHours() 등)과 toLocale* 로 구하던 값을 시간대 이름과 언어 태그로 구한다.

import { zonedParts } from '../../shared/zonedTime'

// zonedParts 는 shared/zonedTime.ts 로 옮겼다. 기존 사용처를 위해 다시 내보낸다.
export { zonedParts } from '../../shared/zonedTime'
export type { ZonedParts } from '../../shared/zonedTime'

function utcFromWall(year: number, monthIndex: number, day: number, hour: number, minute: number, second: number): number {
    const d = new Date(0)
    d.setUTCFullYear(year, monthIndex, day)
    d.setUTCHours(hour, minute, second, 0)
    return d.getTime()
}

// timeZone 의 ms 시점 UTC 오프셋(밀리초)
function offsetMs(ms: number, timeZone: string): number {
    const p = zonedParts(ms, timeZone)
    return utcFromWall(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1144 (new Date(date.getFullYear(), 0, 0))
// timeZone 의 벽시계 시각(year-monthIndex-day 00:00)에 해당하는 시점. new Date(year, monthIndex, day) 의 지역 시각 버전.
export function zonedMidnightMs(timeZone: string, year: number, monthIndex: number, day: number): number {
    const wall = utcFromWall(year, monthIndex, day, 0, 0, 0)
    const guess = wall - offsetMs(wall, timeZone)
    return wall - offsetMs(guess, timeZone)
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1127-1156
// now 는 time 이 0 일 때 쓰는 현재 시각(밀리초). time 이 0 이 아니면 그 값을 밀리초로 본다(원본의 단위 혼동 포함).
export function createDateTimeFormat(now: () => number, timeZone: string): (main: string, time?: number) => string {
    return (main: string, time = 0) => {
        const date = time === 0 ? (new Date(now())) : (new Date(time))
        if(!main){
            return ''
        }
        if(main.startsWith(':')){
            main = main.substring(1)
        }
        if(main.length > 300){
            return ''
        }
        const ms = date.getTime()
        const p = zonedParts(ms, timeZone)
        return main
            .replace(/YYYY/g, p.year.toString())
            .replace(/YY/g, p.year.toString().substring(2))
            .replace(/MMMM/g, Intl.DateTimeFormat('en', { month: 'long', timeZone }).format(date))
            .replace(/MMM/g, Intl.DateTimeFormat('en', { month: 'short', timeZone }).format(date))
            .replace(/MM/g, p.month.toString().padStart(2, '0'))
            .replace(/DDDD/g, Math.floor((ms - zonedMidnightMs(timeZone, p.year, 0, 0)) / (1000 * 60 * 60 * 24)).toString())
            .replace(/DD/g, p.day.toString().padStart(2, '0'))
            .replace(/dddd/g, Intl.DateTimeFormat('en', { weekday: 'long', timeZone }).format(date))
            .replace(/ddd/g, Intl.DateTimeFormat('en', { weekday: 'short', timeZone }).format(date))
            .replace(/HH/g, p.hour.toString().padStart(2, '0'))
            .replace(/hh/g, (p.hour % 12 || 12).toString().padStart(2, '0'))
            .replace(/mm/g, p.minute.toString().padStart(2, '0'))
            .replace(/ss/g, p.second.toString().padStart(2, '0'))
            .replace(/X/g, Math.floor(ms / 1000).toString())
            .replace(/x/g, ms.toString())
            .replace(/A/g, p.hour >= 12 ? 'PM' : 'AM')
    }
}

// 원본: reference/src/ts/cbs.ts:463-464 (messagetime 의 new Date(message.time).toLocaleTimeString())
// 원본의 new Date(ms).toLocaleTimeString() 를 language, timeZone 으로 계산한다. 올바르지 않은 언어 태그면 'en-US' 로 계산한다.
export function localeTimeString(ms: number, language: string, timeZone: string): string {
    try {
        return new Date(ms).toLocaleTimeString(language, { timeZone })
    } catch (e) {
        if(e instanceof RangeError && !isValidTag(language)){
            return new Date(ms).toLocaleTimeString('en-US', { timeZone })
        }
        throw e
    }
}

// 원본: reference/src/ts/cbs.ts:486-487 (messagedate 의 new Date(message.time).toLocaleDateString())
// 원본의 new Date(ms).toLocaleDateString() 를 language, timeZone 으로 계산한다. 올바르지 않은 언어 태그면 'en-US' 로 계산한다.
export function localeDateString(ms: number, language: string, timeZone: string): string {
    try {
        return new Date(ms).toLocaleDateString(language, { timeZone })
    } catch (e) {
        if(e instanceof RangeError && !isValidTag(language)){
            return new Date(ms).toLocaleDateString('en-US', { timeZone })
        }
        throw e
    }
}

function isValidTag(language: string): boolean {
    try {
        Intl.getCanonicalLocales(language)
        return true
    } catch {
        return false
    }
}
