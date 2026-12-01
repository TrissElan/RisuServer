import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createActionRegistry } from '../../../../session/actions'
import { createCheckedActionRegistry, createTestSession, flushMicrotasks, yieldTurn } from '../../../../session/session.testkit'
import type { ByteSink, ByteSource } from '../../../../shared/fileTransfer'
import { createRunner } from '../../../core/parentActions.testkit'
import { registerUserSettingsActions, USER_SETTINGS_ACTION as A } from './UserSettingsActions'

// 백업 만들기·불러오기 자체는 src/app/backup 의 시험이 본다. 여기서는 동작이 그 함수를 올바른 인자로 부르는지 본다.
const calls = vi.hoisted(() => ({ save: [] as unknown[][], partial: [] as unknown[][], load: [] as unknown[][] }))
vi.mock('../../../../backup/saveLocalBackup', () => ({
    saveLocalBackup: async (...args: unknown[]) => { calls.save.push(args) },
    savePartialLocalBackup: async (...args: unknown[]) => { calls.partial.push(args) },
}))
vi.mock('../../../../backup/loadLocalBackup', () => ({
    loadLocalBackup: async (...args: unknown[]) => { calls.load.push(args) },
}))

const lang = {
    backupConfirm: 'BACKUP?', backupLoadConfirm: 'LOAD?', backupLoadConfirm2: 'LOAD2?', cleanColdStorageConfirm: 'CLEAN?',
}

function setup() {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    const sink: ByteSink = { write: async () => {}, close: async () => {} }
    const source: ByteSource = { size: 3, chunks: (async function* () { yield new Uint8Array([1, 2, 3]) })() }
    const events: string[] = []
    const state = { sinkOpen: true, sourcePicked: true }
    const localBackupDeps = { marker: 'deps', dialog: 'server-dialog' }
    registerUserSettingsActions(registry, {
        logger: t.logger,
        getLanguage: () => lang as never,
        localBackupDeps: () => localBackupDeps as never,
        openBackupSink: async () => (state.sinkOpen ? sink : null),
        pickBackupSource: async () => (state.sourcePicked ? source : null),
        loadInternalBackup: async () => { events.push('internal') },
        cleanColdStorage: async () => { events.push('clean') },
    })
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    // 묻는 창이 뜰 때마다 차례로 답을 넣는다. 답은 문자열이다(확인창은 'yes', 입력창은 쓴 글).
    const answerAll = (answers: string[]) => {
        const seen: { type: string, msg: string }[] = []
        const off = t.session.stores.alertStore.onChange((value) => {
            if (value.type !== 'ask' && value.type !== 'input') {
                return
            }
            seen.push({ type: value.type, msg: value.msg })
            const next = answers.shift()
            queueMicrotask(() => {
                void yieldTurn().then(() => t.session.stores.alertStore.set({ type: 'none', msg: next ?? '' }))
            })
        })
        return { seen, off }
    }
    const start = async (name: string, answers: string[]) => {
        const a = answerAll(answers)
        const result = registry.start(t.session, name, null, null)
        if (result.status !== 'started') {
            throw new Error('거절됨')
        }
        await result.done
        await flushMicrotasks()
        a.off()
        return a.seen
    }
    return { t, registry, run, start, sink, source, events, state, localBackupDeps }
}

beforeEach(() => {
    calls.save.length = 0
    calls.partial.length = 0
    calls.load.length = 0
})

describe('UserSettings 동작: 백업 저장', () => {
    it('확인하면 키를 묻지 않고 암호화 없이 저장한다(47-55행. 원본 Node 서버판)', async () => {
        const t = setup()
        const seen = await t.start(A.saveBackupLocal, ['yes'])
        expect(seen).toEqual([{ type: 'ask', msg: 'BACKUP?' }])
        expect(calls.save.length).toBe(1)
        const [deps, args] = calls.save[0] as [Record<string, unknown>, { openSink: () => Promise<ByteSink | null>, encryptionKey?: string }]
        expect(deps.marker).toBe('deps')
        // 알림창은 동작을 일으킨 세션의 것이다
        expect(deps.dialog).toBe(t.t.session.dialog)
        expect(Object.keys(args)).toEqual(['openSink'])
        expect(await args.openSink()).toBe(t.sink)
    })
    it('확인하지 않으면 저장하지 않는다', async () => {
        const t = setup()
        await t.start(A.saveBackupLocal, ['no'])
        expect(calls.save.length).toBe(0)
    })
    it('부분 백업도 확인을 한 번 거친다(56-64행)', async () => {
        const t = setup()
        const seen = await t.start(A.savePartialLocalBackup, ['yes'])
        expect(seen).toEqual([{ type: 'ask', msg: 'BACKUP?' }])
        expect(calls.partial.length).toBe(1)
        expect(Object.keys(calls.partial[0][1] as object)).toEqual(['openSink'])
        await t.start(A.savePartialLocalBackup, ['no'])
        expect(calls.partial.length).toBe(1)
    })
})

describe('UserSettings 동작: 백업 불러오기', () => {
    it('확인 둘을 거치고 파일을 고르면 불러온다. 평문 백업이면 키를 묻지 않는다(65-73행)', async () => {
        const t = setup()
        const seen = await t.start(A.loadBackupLocal, ['yes', 'yes'])
        expect(seen.map((s) => s.msg)).toEqual(['LOAD?', 'LOAD2?'])
        expect(calls.load.length).toBe(1)
        const args = calls.load[0][1] as { source: ByteSource, encryptionKey?: string, askEncryptionKey: () => Promise<string | undefined> }
        expect(args.source).toBe(t.source)
        expect(args.encryptionKey).toBeUndefined()
        expect(typeof args.askEncryptionKey).toBe('function')
    })
    it('askEncryptionKey 를 부르면 그때 입력창을 띄우고, 빈 글이면 undefined 를 돌려준다', async () => {
        const t = setup()
        await t.start(A.loadBackupLocal, ['yes', 'yes'])
        const args = calls.load[0][1] as { askEncryptionKey: () => Promise<string | undefined> }
        const a = (() => {
            const seen: { type: string, msg: string }[] = []
            const answers = ['k', '']
            const off = t.t.session.stores.alertStore.onChange((value) => {
                if (value.type !== 'input') {
                    return
                }
                seen.push({ type: value.type, msg: value.msg })
                const next = answers.shift()
                queueMicrotask(() => {
                    void yieldTurn().then(() => t.t.session.stores.alertStore.set({ type: 'none', msg: next ?? '' }))
                })
            })
            return { seen, off }
        })()
        expect(await args.askEncryptionKey()).toBe('k')
        expect(await args.askEncryptionKey()).toBeUndefined()
        expect(a.seen.length).toBe(2)
        a.off()
    })
    it('첫째 확인에서 아니라고 하면 둘째를 묻지 않는다', async () => {
        const t = setup()
        const seen = await t.start(A.loadBackupLocal, ['no'])
        expect(seen.length).toBe(1)
        expect(calls.load.length).toBe(0)
    })
    it('파일을 고르지 않으면 불러오지 않는다', async () => {
        const t = setup()
        t.state.sourcePicked = false
        await t.start(A.loadBackupLocal, ['yes', 'yes'])
        expect(calls.load.length).toBe(0)
    })
    it('내부 백업 불러오기도 확인 둘을 거친다(74-82행)', async () => {
        const t = setup()
        await t.start(A.loadInternalBackup, ['yes', 'yes'])
        expect(t.events).toEqual(['internal'])
        await t.start(A.loadInternalBackup, ['yes', 'no'])
        expect(t.events).toEqual(['internal'])
    })
})

describe('UserSettings 동작: 보관 데이터 지우기와 데이터셋', () => {
    it('cleanColdStorage 는 확인한 뒤에만 한다(92-100행)', async () => {
        const t = setup()
        const seen = await t.start(A.cleanColdStorage, ['yes'])
        expect(seen).toEqual([{ type: 'ask', msg: 'CLEAN?' }])
        expect(t.events).toEqual(['clean'])
        await t.start(A.cleanColdStorage, ['no'])
        expect(t.events).toEqual(['clean'])
    })
    it('exportAsDataset 은 아직 연결되지 않아 서버 기록에 오류를 남긴다', async () => {
        const t = setup()
        await t.run(A.exportAsDataset)
        expect(t.t.logger.errors.flat().map(String).join(' ')).toContain('아직 연결되지 않음')
    })
})

describe('UserSettings 동작: DB 깃발', () => {
    it('저장 동작은 DB 를 고치지 않는다고 밝히고 실제로 고치지 않는다', async () => {
        const t = createTestSession()
        const registry = createCheckedActionRegistry(t)
        registerUserSettingsActions(registry, {
            logger: t.logger, getLanguage: () => lang as never, localBackupDeps: () => ({}) as never,
            openBackupSink: async () => null, pickBackupSource: async () => null, loadInternalBackup: async () => {}, cleanColdStorage: async () => {},
        })
        const result = registry.start(t.session, A.exportAsDataset, null, null)
        expect(result.status === 'started' && result.touchesDatabase).toBe(false)
        await (result as { done: Promise<void> }).done
    })
})
