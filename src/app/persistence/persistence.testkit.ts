// 저장·불러오기 테스트 전용 도우미.
import type { Database } from '../../domain/database'
import { normalizeDatabase } from '../../domain/normalize'
import { createPresetTemplate } from '../../domain/preset'
import { SaveKVStore } from '../../formats/save/saveKV'
import type { BlobStore } from '../../ports/blobStore'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { ChangeTimers } from './changeTracker'

export class MemoryBlobStore implements BlobStore {
    readonly map = new Map<string, Uint8Array>()
    /** set 이 실패하게 한다 */
    failSet: Error | null = null
    /** 참이면 set 이 release 를 부를 때까지 기다린다 */
    holdSet = false
    private held: (() => void)[] = []
    setCalls: string[] = []
    running = 0
    maxRunning = 0

    async get(key: string) { return this.map.get(key) ?? null }
    async set(key: string, data: Uint8Array) {
        this.setCalls.push(key)
        this.running += 1
        this.maxRunning = Math.max(this.maxRunning, this.running)
        try {
            if (this.holdSet) {
                await new Promise<void>((resolve) => this.held.push(resolve))
            }
            if (this.failSet) throw this.failSet
            this.map.set(key, data)
        } finally {
            this.running -= 1
        }
    }
    release() {
        this.holdSet = false
        for (const r of this.held.splice(0)) r()
    }
    async remove(key: string) { this.map.delete(key) }
    async keys(prefix?: string) {
        return [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix))
    }
}

export function makeStore<T>(initial: T): Store<T> {
    let value = initial
    return { get: () => value, set: (v) => { value = v } }
}

/** 값이 바뀐 기록을 남기는 Store */
export function makeRecordingStore<T>(initial: T): Store<T> & { history: T[] } {
    let value = initial
    const history: T[] = []
    return { get: () => value, set: (v) => { value = v; history.push(v) }, history }
}

export function makeLogger() {
    const errors: unknown[][] = []
    const warns: unknown[][] = []
    const logger: Logger = {
        debug() {},
        info() {},
        warn(...a) { warns.push(a) },
        error(...a) { errors.push(a) },
    }
    return { logger, errors, warns }
}

// 부른 메서드 이름과 인자를 기록하는 UserDialog. 답은 answers 로 정한다.
export function makeDialog(answers: { alertConfirm?: boolean[], alertSelect?: string[] } = {}) {
    const calls: { name: string, args: unknown[] }[] = []
    const confirmAnswers = [...(answers.alertConfirm ?? [])]
    const selectAnswers = [...(answers.alertSelect ?? [])]
    const dialog = new Proxy({} as Record<string, unknown>, {
        get(_t, name: string) {
            return (...args: unknown[]) => {
                calls.push({ name, args })
                if (name === 'alertConfirm') return Promise.resolve(confirmAnswers.shift() ?? false)
                if (name === 'alertSelect') return Promise.resolve(selectAnswers.shift() ?? '0')
                if (name === 'waitAlert') return Promise.resolve()
                return undefined
            }
        },
    }) as unknown as UserDialog
    return { dialog, calls }
}

/**
 * 가짜 시간. sleep 과 setTimeout 이 같은 가짜 시계를 쓴다. advance 가 시계를 앞으로 돌린다.
 */
export function makeFakeTime(start = 1_700_000_000_000) {
    let now = start
    let seq = 0
    const waiters: { at: number, seq: number, fn: () => void, cancelled: boolean }[] = []
    const timers: ChangeTimers = {
        setTimeout(fn, ms) {
            const w = { at: now + ms, seq: seq++, fn, cancelled: false }
            waiters.push(w)
            return w
        },
        clearTimeout(handle) {
            ;(handle as { cancelled: boolean }).cancelled = true
        },
    }
    function sleep(ms: number) {
        return new Promise<void>((resolve) => { timers.setTimeout(resolve, ms) })
    }
    async function settle() {
        for (let i = 0; i < 20; i++) {
            await new Promise<void>((r) => setImmediate(r))
        }
    }
    async function advance(ms: number) {
        const target = now + ms
        await settle()
        for (;;) {
            const next = waiters
                .filter(w => !w.cancelled && w.at <= target)
                .sort((a, b) => a.at - b.at || a.seq - b.seq)[0]
            if (!next) break
            waiters.splice(waiters.indexOf(next), 1)
            now = Math.max(now, next.at)
            next.fn()
            await settle()
        }
        now = target
        await settle()
    }
    return { clock: { now: () => now }, timers, sleep, advance, settle, setNow(v: number) { now = v } }
}

/** 새 데이터베이스. 프리셋 틀은 하나를 만들어 같이 쓴다 */
export function makeDatabase(presetTemplate = createPresetTemplate()): Database {
    return normalizeDatabase({} as Database, presetTemplate)
}

export function makeKV() {
    return new SaveKVStore()
}

let idCounter = 0
export function makeIds(prefix = 'id') {
    return { uuid: () => `${prefix}-${++idCounter}` }
}
