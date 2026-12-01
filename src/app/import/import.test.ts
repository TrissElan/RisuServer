// 끌어다 놓은 프리셋·모듈 가져오기. 기대하는 알림과 글은 원본(reference/src/App.svelte:86-103, reference/src/ts/process/modules.ts:125-258,
// reference/src/ts/alert.ts, reference/src/ts/storage/database.svelte.ts:2385-2549)을 읽어 구했다.
import { describe, expect, it } from 'vitest'
import { createPresetTemplate } from '../../domain/preset'
import { encodeRisum } from '../../formats/module/moduleFile'
import { exportPresetRisup, importPresetFile } from '../../formats/preset/presetFile'
import { languageFor } from '../../shared/lang'
import { createTestSession, yieldTurn } from '../session/session.testkit'
import { importDroppedFile } from './importDroppedFile'
import type { ImportDroppedFileDeps } from './importDroppedFile'
import { importRisumModuleFile } from './importModule'
import { importPresetFromFile } from './importPreset'

const lang = languageFor('en')

function setup(opts: { saveAsset?: (data: Uint8Array) => Promise<string> } = {}) {
    const t = createTestSession()
    const alerts: { type: string, msg: string }[] = []
    t.session.stores.alertStore.onChange((a) => { alerts.push({ type: a.type, msg: a.msg }) })
    const db = { botPresets: [] as unknown[], modules: [] as unknown[], characters: [] as unknown[], characterOrder: [] as unknown[], statics: { imports: 0 } }
    const presetTemplate = createPresetTemplate()
    const changed: string[] = []
    const sleeps: number[] = []
    let idCount = 0
    const deps: ImportDroppedFileDeps = {
        db: db as never,
        presetTemplate,
        dialog: t.session.dialog,
        lang,
        saveAsset: opts.saveAsset ?? (async () => 'assets/saved.png'),
        sleep: async (ms) => { sleeps.push(ms) },
        newId: () => `new-id-${++idCount}`,
        notifyDatabaseChanged: (field) => { changed.push(field) },
    }
    return { ...t, alerts, db, presetTemplate, changed, sleeps, deps }
}

const settle = async () => {
    for (let i = 0; i < 6; i++) {
        await yieldTurn()
    }
}

async function makeRisum(extra: Record<string, unknown> = {}, assets = true): Promise<Uint8Array> {
    const module = {
        name: 'M', description: 'd', id: 'old-id',
        assets: assets ? [['pic', 'assets/orig.png', 'png']] : [],
        mcp: { url: 'http://mcp.invalid' },
        ...extra,
    }
    return encodeRisum(module as never, { readImage: async () => new Uint8Array([1, 2, 3]), compressImage: async (d) => d })
}

describe('.risup 프리셋 가져오기', () => {
    it('프리셋이 하나 늘고, 읽은 프리셋은 importPresetFile 의 것과 같으며, 성공 알림이 뜬다', async () => {
        const t = setup()
        const preset = { ...createPresetTemplate(), name: 'My Preset' }
        const exported = await exportPresetRisup(preset, 1_700_000_000_000)
        await importDroppedFile(t.deps, { name: 'My Preset_preset.risup', bytes: exported.buf })
        expect(t.db.botPresets).toHaveLength(1)
        expect(t.db.botPresets[0]).toEqual(await importPresetFile({ name: 'x.risup', data: exported.buf }, createPresetTemplate()))
        // 내보낼 때 키를 비운 복제본과 같다
        expect(t.db.botPresets[0]).toEqual(exported.data)
        expect(t.alerts.at(-1)).toEqual({ type: 'normal', msg: lang.successImport })
        expect(t.changed).toEqual(['botPresets'])
    })

    it('botPresets 가 배열이 아니면 마지막 갈래는 빈 배열로 바꾼 뒤 넣는다(원본 2545-2547행)', async () => {
        const t = setup()
        ;(t.db as { botPresets: unknown }).botPresets = undefined
        const exported = await exportPresetRisup({ ...createPresetTemplate(), name: 'P' }, 0)
        await importPresetFromFile({ db: t.db as never, presetTemplate: t.presetTemplate }, { name: 'p.risup', data: exported.buf })
        expect(t.db.botPresets).toHaveLength(1)
    })

    it('NAI 갈래(presetVersion 3 이상)는 배열 확인 없이 바로 넣는다(원본 2435행): 배열이 아니면 TypeError', async () => {
        const t = setup()
        const json = new TextEncoder().encode(JSON.stringify({ presetVersion: 3, name: 'nai', parameters: { temperature: 1 } }))
        ;(t.db as { botPresets: unknown }).botPresets = undefined
        await expect(importPresetFromFile({ db: t.db as never, presetTemplate: t.presetTemplate }, { name: 'n.json', data: json })).rejects.toThrow(TypeError)
        ;(t.db as { botPresets: unknown }).botPresets = []
        await importPresetFromFile({ db: t.db as never, presetTemplate: t.presetTemplate }, { name: 'n.json', data: json })
        expect(t.db.botPresets).toHaveLength(1)
        expect((t.db.botPresets[0] as { name: string }).name).toBe('nai')
    })

    it('.json 프리셋은 이 갈래로 가지 않는다(캐릭터 가져오기 갈래로 간다)', async () => {
        const t = setup()
        const preset = new TextEncoder().encode(JSON.stringify({ name: 'json preset', temperature: 50 }))
        await importDroppedFile(t.deps, { name: 'preset.json', bytes: preset }).catch(() => undefined)
        expect(t.db.botPresets).toHaveLength(0)
        expect(t.changed).not.toContain('botPresets')
    })

    it('이름의 대소문자: 갈래는 소문자로 보지만 importPreset 은 이름을 그대로 비교하므로 .RISUP 은 JSON 으로 읽다 오류가 난다(원본 그대로)', async () => {
        const t = setup()
        const exported = await exportPresetRisup({ ...createPresetTemplate(), name: 'P' }, 0)
        await expect(importDroppedFile(t.deps, { name: 'P.RISUP', bytes: exported.buf })).rejects.toThrow()
        expect(t.db.botPresets).toHaveLength(0)
        expect(t.alerts.some((a) => a.type === 'normal')).toBe(false)
    })
})

describe('.risum 모듈 가져오기', () => {
    it('에셋 하나가 있는 모듈: 모듈이 하나 늘고 id 는 새것이며 mcp 가 없고, 진행 알림 뒤 지우기, 성공 알림이 뜬다', async () => {
        const t = setup({ saveAsset: async () => 'assets/new-saved.png' })
        const bytes = await makeRisum()
        await importDroppedFile(t.deps, { name: 'M.risum', bytes })
        expect(t.db.modules).toHaveLength(1)
        const module = t.db.modules[0] as { id: string, mcp?: unknown, assets: string[][], name: string }
        expect(module.id).toBe('new-id-1')
        expect(module.id).not.toBe('old-id')
        expect('mcp' in module).toBe(false)
        expect(module.name).toBe('M')
        expect(module.assets).toEqual([['pic', 'assets/new-saved.png', 'png']])
        expect(t.alerts).toEqual([
            { type: 'wait', msg: 'Loading... (Adding Assets 1 / 1)' },
            { type: 'none', msg: '' },
            { type: 'normal', msg: lang.successImport },
        ])
        expect(t.changed).toEqual(['modules'])
    })

    it('lowLevelAccess 모듈은 확인을 묻고, 거절하면 lowLevelAccess 가 꺼진다(수락하면 그대로)', async () => {
        for (const [answer, expected] of [['no', false], ['yes', true]] as const) {
            const t = setup()
            const bytes = await makeRisum({ lowLevelAccess: true }, false)
            const pending = importRisumModuleFile({ dialog: t.session.dialog, lang, saveAsset: t.deps.saveAsset, sleep: t.deps.sleep, newId: t.deps.newId }, bytes)
            await settle()
            expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'ask', msg: lang.lowLevelAccessConfirm })
            t.session.stores.alertStore.set({ type: 'none', msg: answer })
            const module = await pending
            expect(module?.lowLevelAccess).toBe(expected)
        }
    })

    it('lowLevelAccess 가 없으면 확인을 묻지 않는다', async () => {
        const t = setup()
        const module = await importRisumModuleFile({ dialog: t.session.dialog, lang, saveAsset: t.deps.saveAsset, sleep: t.deps.sleep, newId: t.deps.newId }, await makeRisum({}, false))
        expect(module?.id).toBe('new-id-1')
        expect(t.alerts.some((a) => a.type === 'ask')).toBe(false)
    })

    it('깨진 .risum 은 noData 오류 뒤 원본대로 undefined 를 넣고 성공 알림을 띄운다(원본 App.svelte:94-96)', async () => {
        const t = setup()
        await importDroppedFile(t.deps, { name: 'bad.risum', bytes: new Uint8Array([1, 2, 3]) })
        expect(t.alerts).toEqual([
            { type: 'error', msg: lang.errors.noData },
            { type: 'normal', msg: lang.successImport },
        ])
        expect(t.db.modules).toEqual([undefined])
        expect(t.changed).toEqual(['modules'])
    })

    it('에셋 저장이 끝내 실패하면 알림을 지우고 오류를 던진다(원본 readModule 이 던진다). 모듈을 넣지도 성공 알림도 띄우지 않는다', async () => {
        const t = setup({ saveAsset: async () => { throw new Error('disk full') } })
        const bytes = await makeRisum()
        await expect(importDroppedFile(t.deps, { name: 'M.risum', bytes })).rejects.toThrow('Failed to save 1 assets')
        expect(t.alerts.at(-1)).toEqual({ type: 'none', msg: '' })
        expect(t.alerts.some((a) => a.type === 'normal')).toBe(false)
        expect(t.db.modules).toHaveLength(0)
        // 원본: 실패한 것은 5000ms 쉬고 세 번 다시 시도한다
        expect(t.sleeps).toEqual([5000, 5000, 5000])
    })
})
