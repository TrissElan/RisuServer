import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createBlankChar } from '../../domain/characterLookup'
import { createPresetTemplate } from '../../domain/preset'
import { decodeRisuSave } from '../../formats/save/decoder'
import { createDbSaver } from './dbSaver'
import { databaseKey, dbBackupKey, parseDbBackupKey } from './dbBackups'
import {
    MemoryBlobStore, makeDatabase, makeDialog, makeFakeTime, makeIds, makeKV, makeLogger, makeRecordingStore, makeStore,
} from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/globalApi.svelte.ts:294-497 (saveDb)
//   시작 후 1000ms 쉼(411), 바뀐 것이 없으면 500ms 쉼(414-417), 저장 뒤 500ms 쉼(482),
//   저장 파일과 백업 파일을 쓰고(469-471) 백업을 정리(478), 연속 5번째 실패에 알림(486-489), 그 전에는 로그만(491)

function setup(initial?: Database, wrapSleep?: (sleep: (ms: number) => Promise<void>) => (ms: number) => Promise<void>) {
    const time = makeFakeTime()
    const blob = new MemoryBlobStore()
    const db = makeStore<Database | null>(initial ?? makeDatabase())
    const kv = makeKV()
    const saving = makeRecordingStore(false)
    const { logger, errors } = makeLogger()
    const { dialog, calls } = makeDialog()
    const saver = createDbSaver({
        db, blobStore: blob, kv, clock: time.clock, sleep: wrapSleep ? wrapSleep(time.sleep) : time.sleep, timers: time.timers,
        dialog, logger, stores: { saving },
    })
    return { time, blob, db, kv, saving, errors, dialog, calls, saver }
}

async function decode(blob: MemoryBlobStore, key = databaseKey) {
    return await decodeRisuSave(blob.map.get(key)!, { presetTemplate: createPresetTemplate() })
}

function backupKeys(blob: MemoryBlobStore) {
    return [...blob.map.keys()].filter((k) => parseDbBackupKey(k) !== null)
}

describe('dbSaver 시작', () => {
    it('시작하고 1초가 지나면 첫 저장이 이뤄진다(저장 파일과 백업 하나)', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(999)
        expect(s.blob.map.size).toBe(0)
        await s.time.advance(1)
        expect(s.blob.map.has(databaseKey)).toBe(true)
        expect(backupKeys(s.blob)).toEqual([dbBackupKey(s.time.clock.now())])
        expect(s.blob.map.get(dbBackupKey(s.time.clock.now()))).toEqual(s.blob.map.get(databaseKey))
    })

    it('저장하는 동안 saving 이 켜져 있고 끝나면 꺼진다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1000)
        expect(s.saving.get()).toBe(true) // 저장 뒤 500ms 쉬는 동안
        await s.time.advance(500)
        expect(s.saving.get()).toBe(false)
        expect(s.saving.history).toEqual([true, false])
    })

    it('아무것도 바뀌지 않으면 더 쓰지 않는다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500)
        const count = s.blob.setCalls.length
        await s.time.advance(10_000)
        expect(s.blob.setCalls.length).toBe(count)
    })

    it('두 번 시작해도 반복은 하나다', async () => {
        const s = setup()
        await s.saver.start()
        await s.saver.start()
        await s.time.advance(1000)
        expect(s.blob.setCalls.filter((k) => k === databaseKey)).toHaveLength(1)
    })

    it('데이터베이스가 없으면 시작할 수 없다', async () => {
        const s = setup()
        s.db.set(null)
        await expect(s.saver.start()).rejects.toThrow('Database is not loaded')
    })
})

describe('dbSaver 바뀐 뒤 저장', () => {
    it('바뀌었다고 알리면 저장되고 되살리면 바뀐 값이다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500)
        s.db.get()!.username = '바뀐 이름'
        s.saver.changes.markRoot()
        await s.time.advance(500) // 디바운스
        await s.time.advance(1000) // 반복이 알아채고 저장
        const decoded = await decode(s.blob)
        expect(decoded.database.username).toBe('바뀐 이름')
        expect(s.blob.setCalls.filter((k) => k === databaseKey)).toHaveLength(2)
    })

    it('저장 한 번마다 백업이 하나 늘고(시각이 다르면) 20개를 넘지 않는다', async () => {
        const s = setup()
        await s.saver.start()
        for (let i = 0; i < 25; i++) {
            s.time.setNow(1_700_000_000_000 + (i + 1) * 1000)
            await s.saver.flush()
        }
        const keys = backupKeys(s.blob)
        expect(keys).toHaveLength(20)
        const numbers = keys.map((k) => parseDbBackupKey(k)!).sort((a, b) => a - b)
        // 가장 새 20개가 남는다: 마지막 저장은 25번째
        expect(numbers[19]).toBe(Number((1_700_000_025_000 / 100).toFixed()))
        expect(numbers[0]).toBe(Number((1_700_000_006_000 / 100).toFixed()))
    })

    it('같은 100ms 안의 저장은 같은 이름의 백업을 덮어쓴다', async () => {
        const s = setup()
        await s.saver.start()
        await s.saver.flush()
        await s.saver.flush()
        expect(backupKeys(s.blob)).toHaveLength(1)
    })

    it('저장하는 도중에 바뀐 것은 다음 저장에 들어가고, 저장은 겹치지 않는다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500) // 첫 저장 끝
        s.blob.setCalls.length = 0
        s.blob.maxRunning = 0

        s.db.get()!.username = '첫째'
        s.saver.changes.markRoot()
        s.blob.holdSet = true
        await s.time.advance(1500) // 두 번째 저장이 파일을 쓰다 멈춘다
        expect(s.blob.running).toBe(1)

        s.db.get()!.username = '둘째'
        s.saver.changes.markRoot()
        await s.time.advance(1500) // 쓰는 중에도 디바운스는 끝난다
        expect(s.blob.setCalls.filter((k) => k === databaseKey)).toHaveLength(1)

        s.blob.release()
        await s.time.advance(3000)
        expect(s.blob.maxRunning).toBe(1)
        expect((await decode(s.blob)).database.username).toBe('둘째')
    })

    it('SaveKV 만 바뀌어도 저장하고 그 이름 공간 블록이 들어간다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500)
        s.kv.set('ns', 'key', { a: 1 })
        await s.time.advance(1000)
        const decoded = await decode(s.blob)
        expect(decoded.kv.ns.entries).toEqual([{ k: 'key', v: { a: 1 } }])
        expect(s.kv.hasDirty()).toBe(false)
    })

    it('알리지 않은 캐릭터 안의 변경은 전체 다시 만들기를 요청하기 전에는 들어가지 않는다', async () => {
        const db = makeDatabase()
        db.characters = [createBlankChar(makeIds('c').uuid)]
        const s = setup(db)
        await s.saver.start()
        await s.saver.flush()
        expect((await decode(s.blob)).database.characters[0].name).toBe('')

        db.characters[0].name = '바뀐 캐릭터'
        await s.saver.flush()
        expect((await decode(s.blob)).database.characters[0].name).toBe('')

        s.saver.requestFullEncoderReload()
        await s.saver.flush()
        expect((await decode(s.blob)).database.characters[0].name).toBe('바뀐 캐릭터')
    })

    it('알린 캐릭터는 그 캐릭터 블록만 다시 만든다', async () => {
        const db = makeDatabase()
        db.characters = [createBlankChar(makeIds('c').uuid), createBlankChar(makeIds('d').uuid)]
        const s = setup(db)
        await s.saver.start()
        await s.saver.flush()
        db.characters[0].name = '첫째 캐릭터'
        db.characters[1].name = '둘째 캐릭터'
        s.saver.changes.markCharacter(db.characters[1].chaId, db.characters[1].chats[0].id ?? 'x')
        await s.saver.flush()
        const decoded = (await decode(s.blob)).database
        expect(decoded.characters.map((c) => c.name)).toEqual(['', '둘째 캐릭터'])
    })
})

describe('dbSaver 실패', () => {
    it('연속 4번 실패까지는 로그만 남기고 5번째에 사용자에게 알린다', async () => {
        const s = setup()
        await s.saver.start()
        s.blob.failSet = new Error('disk full')
        for (let i = 0; i < 4; i++) {
            await s.saver.flush()
        }
        expect(s.errors).toHaveLength(4)
        expect(s.calls.filter((c) => c.name === 'alertError')).toHaveLength(0)
        await s.saver.flush()
        const alerts = s.calls.filter((c) => c.name === 'alertError')
        expect(alerts).toHaveLength(1)
        expect((alerts[0].args[0] as Error).message).toBe('disk full')
        expect(s.saving.get()).toBe(false)
    })

    it('성공하면 실패 횟수가 0 으로 돌아간다', async () => {
        const s = setup()
        await s.saver.start()
        s.blob.failSet = new Error('disk full')
        for (let i = 0; i < 4; i++) await s.saver.flush()
        s.blob.failSet = null
        await s.saver.flush()
        s.blob.failSet = new Error('disk full')
        for (let i = 0; i < 4; i++) await s.saver.flush()
        expect(s.calls.filter((c) => c.name === 'alertError')).toHaveLength(0)
    })

    it('쓰지 못한 SaveKV 는 다음 저장 때 다시 인코딩한다', async () => {
        const s = setup()
        await s.saver.start()
        s.kv.set('ns', 'key', 1)
        s.blob.failSet = new Error('disk full')
        await s.saver.flush()
        expect(s.kv.hasDirty()).toBe(true)
        s.blob.failSet = null
        await s.saver.flush()
        expect(s.kv.hasDirty()).toBe(false)
        expect((await decode(s.blob)).kv.ns.entries).toEqual([{ k: 'key', v: 1 }])
    })

    it('저장 파일을 쓰지 못하면 백업도 쓰지 않는다', async () => {
        const s = setup()
        await s.saver.start()
        s.blob.failSet = new Error('disk full')
        await s.saver.flush()
        expect(s.blob.map.size).toBe(0)
    })
})

describe('dbSaver 멈춤과 마지막 저장', () => {
    it('멈춘 뒤에는 바뀌어도 저장하지 않는다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500)
        await s.saver.stop()
        const count = s.blob.setCalls.length
        s.saver.changes.markRoot()
        await s.time.advance(5000)
        expect(s.blob.setCalls.length).toBe(count)
    })

    it('flush 는 디바운스를 기다리지 않고 지금 저장한다', async () => {
        const s = setup()
        await s.saver.start()
        s.db.get()!.username = '끝날 때 이름'
        await s.saver.flush()
        expect((await decode(s.blob)).database.username).toBe('끝날 때 이름')
    })

    it('시작하기 전의 flush 는 아무것도 하지 않는다', async () => {
        const s = setup()
        await s.saver.flush()
        expect(s.blob.map.size).toBe(0)
    })

    it('멈춘 뒤 다시 시작하면 저장이 다시 돈다(바꾼 뒤 세이브가 새로 쓰인다)', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500)
        await s.saver.stop()
        s.db.get()!.username = '다시 시작한 뒤 이름'
        await s.saver.start()
        await s.time.advance(1500)
        expect((await decode(s.blob)).database.username).toBe('다시 시작한 뒤 이름')
        s.db.get()!.username = '그 뒤에 바뀐 이름'
        s.saver.changes.markRoot()
        await s.time.advance(2500)
        expect((await decode(s.blob)).database.username).toBe('그 뒤에 바뀐 이름')
    })

    it('멈춘 직후 바로 다시 시작해도 반복은 하나만 돈다', async () => {
        // 지금 기다리는 중인 sleep 수를 센다(부를 때 +1, 풀릴 때 -1). 반복이 둘 돌면 둘이 동시에 기다리는 때가 생긴다
        let waiting = 0
        let maxWaiting = 0
        const s = setup(undefined, (sleep) => async (ms) => {
            waiting += 1
            maxWaiting = Math.max(maxWaiting, waiting)
            try {
                await sleep(ms)
            } finally {
                waiting -= 1
            }
        })
        await s.saver.start()
        await s.time.advance(500)
        await s.saver.stop()
        await s.saver.start()
        // 옛 반복의 첫 sleep(1000)이 풀리는 시각(시작 후 1000ms)을 지나게 한다
        await s.time.advance(1000)
        maxWaiting = 0
        await s.time.advance(5000)
        expect(maxWaiting).toBe(1)
        // 다시 시작한 뒤 처음 저장은 한 번이어야 한다. 옛 반복이 함께 돌았다면 이 횟수가 늘어난다
        expect(s.blob.setCalls.filter((k) => k === databaseKey)).toHaveLength(1)
        s.saver.changes.markRoot()
        s.blob.setCalls.length = 0
        await s.time.advance(3000)
        expect(s.blob.setCalls.filter((k) => k === databaseKey)).toHaveLength(1)
        expect(s.blob.maxRunning).toBe(1)
    })

    it('다시 시작하면 그때의 데이터베이스로 인코더를 새로 만든다', async () => {
        const s = setup()
        await s.saver.start()
        await s.time.advance(1500)
        await s.saver.stop()
        const replaced = makeDatabase()
        replaced.username = '바뀐 객체'
        s.db.set(replaced)
        await s.saver.start()
        await s.time.advance(1500)
        expect((await decode(s.blob)).database.username).toBe('바뀐 객체')
    })
})
