import { describe, expect, it } from 'vitest'
import * as fflate from 'fflate'
import type { RisuModule } from '../../domain/module'
import type { CardProgressData } from '../card/common/interfaces'
import type { CardFileImportDeps } from '../card/import/types'
import {
    exportModuleCharxToBuffer,
    getModuleCharxFileName,
    importModuleFromCharx,
    isModuleCharxFileName,
} from './moduleCharx'
import type { ModuleCharxExportDeps } from './moduleCharx'
import { parseRisum } from './moduleFile'
import { CharxModuleUnreadableError } from '../card/import/types'

// 기대값은 reference/src/ts/process/modules.ts:37-59, 266-285 와 reference/src/ts/interchangeability.ts 를 읽고 손으로 적었다.
const NONE = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 9, 9) // 대체 이미지로 쓰는 바이트(내용은 상관없다)
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const text = (u: Uint8Array) => Buffer.from(u).toString()

// 에셋 저장소와 이미지 처리를 메모리로 흉내 낸다. 저장 id 는 내용으로 정한다.
function makeStore(files: Record<string, Uint8Array> = {}) {
    const store = new Map<string, Uint8Array>(Object.entries(files))
    const saves: Uint8Array[] = []
    const saveAsset = async (data: Uint8Array) => {
        saves.push(data)
        const id = `assets/${Buffer.from(data).toString('hex')}.png`
        store.set(id, data)
        return id
    }
    return { store, saves, saveAsset }
}

function makeExportDeps(files: Record<string, Uint8Array> = {}, none: Uint8Array = NONE) {
    const s = makeStore(files)
    const progress: CardProgressData[] = []
    let n = 0
    const deps: ModuleCharxExportDeps = {
        readImage: async (p) => s.store.get(p),
        loadAsset: async (p) => s.store.get(p),
        saveAsset: s.saveAsset,
        reencodeImage: async (i) => i,
        compressImage: async (d) => d,
        reencodeJpeg: async (i) => i,
        getNoneImage: async () => none,
        set: (d) => { progress.push(d) },
        newId: () => `eid-${++n}`,
        sleep: async () => {},
        now: () => 1700000000000,
        timeZone: () => 'UTC',
    }
    return { deps, ...s, progress }
}

function makeImportDeps(opts: { confirm?: boolean } = {}) {
    const s = makeStore()
    let n = 0
    const confirms: number[] = []
    const deps: CardFileImportDeps = {
        assets: { saveAsset: s.saveAsset },
        progress: { set: () => {} },
        prompts: {
            async confirmLowLevelAccess() { confirms.push(1); return opts.confirm ?? true },
            async inputCardPassword() { return '' },
        },
        ids: { newId: () => `iid-${++n}` },
        sleeper: { async sleep() {} },
    }
    return { deps, ...s, confirms }
}

function baseModule(over: Partial<RisuModule> = {}): RisuModule {
    return { name: 'My Module', description: 'about it', id: 'orig-id', ...over }
}

describe('파일 이름', () => {
    it('모듈 이름 뒤에 .module.charx 를 붙인다', () => {
        expect(getModuleCharxFileName('My Module')).toBe('My Module.module.charx')
        expect(getModuleCharxFileName('')).toBe('.module.charx')
    })
    it('가져오기는 소문자 .charx 로 끝나는 이름만 대상이다', () => {
        expect(isModuleCharxFileName('a.charx')).toBe(true)
        expect(isModuleCharxFileName('a.module.charx')).toBe(true)
        expect(isModuleCharxFileName('acharx')).toBe(false)
        expect(isModuleCharxFileName('a.CHARX')).toBe(false)
        expect(isModuleCharxFileName('a.risum')).toBe(false)
    })
})

describe('exportModuleCharxToBuffer', () => {
    it('이미지가 없으면 대체 이미지를 저장해 넣고, 카드에 moduleNoneImage 표시를 남긴다', async () => {
        const e = makeExportDeps()
        const out = await exportModuleCharxToBuffer(baseModule(), e.deps)
        expect(out.fileName).toBe('My Module.module.charx')
        // 대체 이미지가 한 번 저장되었다
        expect(e.saves).toEqual([NONE])
        const files = fflate.unzipSync(out.data)
        const card = JSON.parse(text(files['card.json']))
        expect(card.spec).toBe('chara_card_v3')
        expect(card.data.extensions.moduleNoneImage).toBe(true)
        // 대표 이미지는 ccdefault: 로 들어가고 그 바이트가 대체 이미지다
        const icon = card.data.assets.find((a: { type: string }) => a.type === 'icon')
        expect(icon.uri).toBe('embeded://assets/icon/image/main.png')
        expect(Array.from(files['assets/icon/image/main.png'])).toEqual(Array.from(NONE))
    })

    it('이미지가 있으면 대체 이미지를 저장하지 않고 표시도 없다', async () => {
        const icon = Uint8Array.of(...PNG_SIG, 1, 2, 3)
        const e = makeExportDeps({ 'icons/a.png': icon })
        const out = await exportModuleCharxToBuffer(baseModule({ icon: 'icons/a.png' }), e.deps)
        expect(e.saves).toEqual([])
        const files = fflate.unzipSync(out.data)
        const card = JSON.parse(text(files['card.json']))
        expect('moduleNoneImage' in card.data.extensions).toBe(false)
        expect(Array.from(files['assets/icon/image/main.png'])).toEqual(Array.from(icon))
    })

    it('module.risum 에는 정규식, 트리거, 로어북이 모듈 이름 "<캐릭터 이름> Module" 로 들어가고 card.json 에서는 빠진다', async () => {
        const e = makeExportDeps()
        const mod = baseModule({
            regex: [{ comment: 'r', in: 'a', out: 'b', type: 'editinput' }],
            trigger: [{ comment: 't', type: 'start', conditions: [], effect: [], lowLevelAccess: false }],
            lorebook: [{ key: 'k', secondkey: '', insertorder: 5, comment: 'c', content: 'body', mode: 'normal', alwaysActive: false, selective: false }],
        })
        const out = await exportModuleCharxToBuffer(mod, e.deps)
        const files = fflate.unzipSync(out.data)
        const parsed = await parseRisum(files['module.risum'])
        if (!parsed) throw new Error('module.risum parse failed')
        expect(parsed.module.name).toBe('My Module Module')
        expect(parsed.module.description).toBe('Module for My Module')
        expect(parsed.module.regex).toEqual(mod.regex)
        expect(parsed.module.trigger).toEqual(mod.trigger)
        expect(parsed.module.lorebook).toEqual(mod.lorebook)
        const card = JSON.parse(text(files['card.json']))
        expect('triggerscript' in card.data.extensions.risuai).toBe(false)
        expect('customScripts' in card.data.extensions.risuai).toBe(false)
    })

    it('mcp 모듈은 캐릭터로 바꿀 수 없어 오류를 던진다', async () => {
        const e = makeExportDeps()
        await expect(exportModuleCharxToBuffer(baseModule({ mcp: { url: 'http://x' } }), e.deps)).rejects.toThrow('MCP modules are not supported')
    })
})

describe('모듈 내보내기 뒤 가져오기', () => {
    it('원래 모듈과 같은 내용이 나온다(id 와 아이콘 id 는 새로 만들어진다)', async () => {
        const icon = Uint8Array.of(...PNG_SIG, 4, 5, 6)
        const asset = Uint8Array.of(77, 78, 79)
        const mod = baseModule({
            icon: 'icons/a.png',
            description: '설명\n둘째 줄',
            regex: [{ comment: 'r', in: 'a', out: 'b', type: 'editinput' }],
            trigger: [{ comment: 't', type: 'start', conditions: [], effect: [], lowLevelAccess: false }],
            lorebook: [{ key: 'k', secondkey: '', insertorder: 5, comment: 'c', content: 'body', mode: 'normal', alwaysActive: false, selective: false }],
            hideIcon: true,
            backgroundEmbedding: '<div>bg</div>',
            namespace: 'ns',
            customModuleToggle: 'tg',
            assets: [['pic', 'mod/pic.png', 'png']],
        })
        const e = makeExportDeps({ 'icons/a.png': icon, 'mod/pic.png': asset })
        const out = await exportModuleCharxToBuffer(mod, e.deps)

        const im = makeImportDeps()
        const r = await importModuleFromCharx('My Module.module.charx', out.data, im.deps)
        if (r.status !== 'imported') throw new Error('expected imported: ' + JSON.stringify(r))
        const got = r.module
        expect(got.name).toBe('My Module')
        expect(got.description).toBe('설명\n둘째 줄')
        expect(got.regex).toEqual(mod.regex)
        expect(got.trigger).toEqual(mod.trigger)
        expect(got.lorebook).toEqual(mod.lorebook)
        expect(got.hideIcon).toBe(true)
        expect(got.backgroundEmbedding).toBe('<div>bg</div>')
        expect(got.namespace).toBe('ns')
        expect(got.customModuleToggle).toBe('tg')
        expect(got.lowLevelAccess).toBe(false)
        // 모듈 id 는 가져오는 쪽의 새 id
        expect(got.id).not.toBe('orig-id')
        expect(got.id.startsWith('iid-')).toBe(true)
        // 에셋은 이름과 확장자가 같고, 경로만 새로 저장한 것이며 내용이 같다
        expect(got.assets?.length).toBe(1)
        expect(got.assets?.[0][0]).toBe('pic')
        expect(got.assets?.[0][2]).toBe('png')
        expect(Array.from(im.store.get(got.assets![0][1])!)).toEqual(Array.from(asset))
        // 아이콘은 새로 저장한 에셋이고 내용이 같다
        expect(Array.from(im.store.get(got.icon!)!)).toEqual(Array.from(icon))
    })

    it('이미지 없는 모듈은 대체 이미지가 아이콘으로 저장된 모듈이 된다', async () => {
        const e = makeExportDeps()
        const out = await exportModuleCharxToBuffer(baseModule(), e.deps)
        const im = makeImportDeps()
        const r = await importModuleFromCharx('x.charx', out.data, im.deps)
        if (r.status !== 'imported') throw new Error('x')
        expect(r.module.name).toBe('My Module')
        expect(Array.from(im.store.get(r.module.icon!)!)).toEqual(Array.from(NONE))
    })

    it('설명 글, 첫 메시지 표시용 로어북은 모듈에서 캐릭터로 갈 때 생기지 않는다(빈 값이면 로어북 항목이 늘지 않음)', async () => {
        const e = makeExportDeps()
        const out = await exportModuleCharxToBuffer(baseModule({ lorebook: [] }), e.deps)
        const r = await importModuleFromCharx('x.charx', out.data, makeImportDeps().deps)
        if (r.status !== 'imported') throw new Error('x')
        expect(r.module.lorebook).toEqual([])
    })
})

describe('importModuleFromCharx 실패 구별', () => {
    it('카드가 없는 압축 파일은 notImported 이고 원인 결과를 담는다', async () => {
        const zip = fflate.zipSync({ 'readme.txt': new TextEncoder().encode('hi') })
        const r = await importModuleFromCharx('x.charx', zip, makeImportDeps().deps)
        expect(r).toEqual({
            status: 'error', error: 'noData', reason: 'notImported',
            importResult: { status: 'error', error: 'noData' },
        })
    })

    it('card.json 의 spec 이 chara_card_v3 가 아니면 notImported 다', async () => {
        const zip = fflate.zipSync({ 'card.json': new TextEncoder().encode(JSON.stringify({ spec: 'chara_card_v2', data: {} })) })
        const r = await importModuleFromCharx('x.charx', zip, makeImportDeps().deps)
        expect(r.status).toBe('error')
        if (r.status === 'error') expect(r.reason).toBe('notImported')
    })

    it('lowLevelAccess 확인을 거부하면 notImported(cancelled) 다', async () => {
        const e = makeExportDeps()
        const out = await exportModuleCharxToBuffer(baseModule({ lowLevelAccess: true }), e.deps)
        const im = makeImportDeps({ confirm: false })
        const r = await importModuleFromCharx('x.charx', out.data, im.deps)
        expect(im.confirms.length).toBeGreaterThan(0)
        expect(r).toEqual({
            status: 'error', error: 'noData', reason: 'notImported',
            importResult: { status: 'cancelled', reason: 'lowLevelAccess' },
        })
    })

    it('lowLevelAccess 확인을 승인하면 모듈의 lowLevelAccess 가 참이다', async () => {
        const e = makeExportDeps()
        const out = await exportModuleCharxToBuffer(baseModule({ lowLevelAccess: true }), e.deps)
        const r = await importModuleFromCharx('x.charx', out.data, makeImportDeps({ confirm: true }).deps)
        if (r.status !== 'imported') throw new Error('x')
        expect(r.module.lowLevelAccess).toBe(true)
    })

    it('charx 안 module.risum 이 깨졌으면 exception 이고 cause 는 CharxModuleUnreadableError 다(원본 characterCards.ts:147-163)', async () => {
        const zip = fflate.zipSync({
            'card.json': new TextEncoder().encode(JSON.stringify({ spec: 'chara_card_v3', data: {} })),
            'module.risum': Uint8Array.of(1, 2, 3, 4),
        })
        const r = await importModuleFromCharx('x.charx', zip, makeImportDeps().deps)
        expect(r.status).toBe('error')
        if (r.status === 'error') {
            expect(r.error).toBe('noData')
            expect(r.reason).toBe('exception')
            if (r.reason === 'exception') {
                expect(r.cause).toBeInstanceOf(CharxModuleUnreadableError)
            }
        }
    })

    it('card.json 이 깨진 JSON 이면 exception 이고 던져진 값을 담는다', async () => {
        const zip = fflate.zipSync({ 'card.json': new TextEncoder().encode('{not json') })
        const r = await importModuleFromCharx('x.charx', zip, makeImportDeps().deps)
        expect(r.status).toBe('error')
        if (r.status === 'error' && r.reason === 'exception') {
            expect(r.cause).toBeInstanceOf(SyntaxError)
        } else {
            throw new Error('expected exception: ' + JSON.stringify(r))
        }
    })
})
