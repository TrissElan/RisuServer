// 모듈 파일 형식(.risum 과 JSON). 바이트와 RisuModule 사이의 변환만 한다.
// 파일 선택·다운로드·알림창·화면 갱신·전역 상태 대입은 하지 않는다. .charx 모듈은 charx 형식 쪽에서 다룬다.
import { BrowserBuffer } from '../../shared/browserBuffer'
import { decodeRPack, encodeRPack } from '../../shared/rpack'
import { safeStructuredClone } from '../../shared/clone'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import type { RisuModule } from '../../domain/module'
import type { loreBook } from '../../domain/lorebook'
import type { customscript } from '../../domain/script'

// 에셋 한 개를 읽는 곳. 없는 에셋이면 null/undefined 를 돌려준다.
// 원본: reference/src/ts/globalApi.svelte.ts:211-226 (readImage)
export interface RisumAssetReader {
    readImage(path: string): Promise<Uint8Array | null | undefined>
}

// 이미지 압축. 이미지 처리는 아직 없으므로 인자로 받는다.
// 원본: reference/src/ts/media/compressImage/compressImage.ts:5 (compressImage)
export interface RisumImageCompressor {
    compressImage(data: Uint8Array): Promise<Uint8Array>
}

// 에셋을 저장하고 저장된 경로를 돌려주는 곳.
// 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset, 데이터 인자만 쓴다)
export interface RisumAssetSaver {
    saveAsset(data: Uint8Array): Promise<string>
}

// 재시도 대기. 원본: reference/src/ts/util.ts:40-42 (sleep)
export interface RisumSleeper {
    sleep(ms: number): Promise<void>
}

// 새 식별자 만들기. 원본: modules.ts 의 uuid v4()
export interface RisumIdMaker {
    newId(): string
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:732-750 (convertExternalLorebook)
export interface ExternalLorebookConverter {
    convertExternalLorebook(entries: { [key: string]: any }): loreBook[]
}

// .risum 을 읽어 낸 중간 결과. 에셋 바이트는 아직 저장되지 않았다.
export interface ParsedRisum {
    module: RisuModule
    // 각 항목이 module.assets[index] 에 해당하는 rpack 으로 싼 에셋 바이트
    assetData: Uint8Array[]
}

export interface RisumReadResult {
    module: RisuModule
    // 참이면 사용자에게 lowLevelAccess 확인을 받아야 한다. 거절하면 applyRisumLowLevelAccessAnswer(module, false).
    needsLowLevelAccessConfirm: boolean
}

// 원본: reference/src/ts/process/modules.ts:61-123 (exportModuleLegacy 의 파일 만들기 부분. 다운로드·알림은 뺐다)
export async function encodeRisum(module: RisuModule, deps: RisumAssetReader & RisumImageCompressor): Promise<Uint8Array> {
    const apb = new AppendableBuffer()
    const writeLength = (len: number) => {
        const lenbuf = BrowserBuffer.alloc(4)
        lenbuf.writeUInt32LE(len, 0)
        apb.append(lenbuf)
    }
    const writeByte = (byte: number) => {
        //byte is 0-255
        const buf = BrowserBuffer.alloc(1)
        buf.writeUInt8(byte, 0)
        apb.append(buf)
    }

    const assets = module.assets ?? []
    module = safeStructuredClone(module)
    module.assets ??= []
    module.assets = module.assets.map((asset) => {
        return [asset[0], '', asset[2]] as [string, string, string]
    })

    const mainbuf = await encodeRPack(BrowserBuffer.from(JSON.stringify({
        module: module,
        type: 'risuModule'
    }, null, 2), 'utf-8'))

    writeByte(111) //magic number
    writeByte(0) //version
    writeLength(mainbuf.length)
    apb.append(mainbuf)

    for (let i = 0; i < assets.length; i++) {
        const asset = assets[i]
        writeByte(1) //mark as asset
        let rData = await deps.readImage(asset[1])
        if (!rData) {
            rData = new Uint8Array(0) //blank buffer
        }
        let encoded = await encodeRPack(BrowserBuffer.from(await deps.compressImage(rData)))
        writeLength(encoded.length)
        apb.append(encoded)
    }

    writeByte(0) //end of file

    return apb.buffer
}

// .risum 의 파일 이름. 원본: reference/src/ts/process/modules.ts:116 (module.name + '.risum')
export function getRisumFileName(moduleName: string): string {
    return moduleName + '.risum'
}

// 원본: reference/src/ts/process/modules.ts:125-170,217-235 (readModule 의 앞부분: 머리 확인, 본문 읽기, 에셋 덩어리 나누기)
// 머리 바이트·버전·종류가 틀리면 원본은 noData 알림 후 undefined 를 돌려준다. 여기서도 undefined 를 돌려준다.
// 길이를 읽다 버퍼를 넘어가는 등의 오류와 JSON 오류는 원본처럼 그대로 던진다.
export async function parseRisum(input: Uint8Array): Promise<ParsedRisum | undefined> {
    const buf = BrowserBuffer.isBuffer(input) ? input : BrowserBuffer.from(input.buffer as ArrayBuffer, input.byteOffset, input.byteLength)
    let pos = 0

    const readLength = () => {
        const len = buf.readUInt32LE(pos)
        pos += 4
        return len
    }
    const readByte = () => {
        const byte = buf.readUInt8(pos)
        pos += 1
        return byte
    }
    const readData = (len: number) => {
        const data = buf.subarray(pos, pos + len)
        pos += len
        return data
    }

    if (readByte() !== 111) {
        return undefined
    }
    if (readByte() !== 0) { //Version check
        return undefined
    }

    const mainLen = readLength()
    const mainData = readData(mainLen)
    const main: {
        type: 'risuModule'
        module: RisuModule
    } = JSON.parse(BrowserBuffer.from(await decodeRPack(mainData)).toString())

    if (main.type !== 'risuModule') {
        return undefined
    }

    const module = main.module

    // 원본은 에셋 개수를 여기서 구한다(진행 표시용). module 이 없으면 원본도 여기서 TypeError 가 난다.
    void module.assets?.length

    const assetData: Uint8Array[] = []
    while (true) {
        const mark = readByte()
        if (mark === 0) {
            break
        }
        if (mark !== 1) {
            return undefined
        }
        const len = readLength()
        const data = readData(len)
        assetData.push(data)
    }

    return { module, assetData }
}

// 원본: reference/src/ts/process/modules.ts:170-250 (readModule 의 에셋 저장 부분)
// 동시 저장 10개, 실패한 것은 5000ms 쉬고 최대 3번 다시 시도, 끝내 실패하면 Error 를 던진다.
// onProgress 는 원본의 진행 표시(alertWait) 자리다. 던지면 안 된다.
export async function saveRisumAssets(
    parsed: ParsedRisum,
    deps: RisumAssetSaver & RisumSleeper & { onProgress?: (completed: number, total: number) => void }
): Promise<void> {
    const module = parsed.module
    const maxConcurrentAssetSaves = 10
    const retryDelayMs = 5000
    const maxRetries = 3
    const totalAssets = module.assets?.length ?? 0
    let completed = 0

    type AssetTask = {
        index: number
        data: Uint8Array
    }

    const runAssetTasks = async (tasks: AssetTask[]) => {
        if (tasks.length === 0) {
            return []
        }
        const inFlight = new Set<Promise<void>>()
        const failed: AssetTask[] = []
        const runTask = (task: AssetTask) => {
            const promise = (async () => {
                try {
                    const decoded = await decodeRPack(task.data)
                    if (!module.assets?.[task.index]) {
                        throw new Error(`Missing asset metadata for index ${task.index}`)
                    }
                    module.assets[task.index][1] = await deps.saveAsset(decoded)
                    completed += 1
                } catch (error) {
                    failed.push(task)
                } finally {
                    deps.onProgress?.(completed, totalAssets)
                }
            })()
            inFlight.add(promise)
            promise.finally(() => inFlight.delete(promise))
        }

        for (const task of tasks) {
            while (inFlight.size >= maxConcurrentAssetSaves) {
                await Promise.race(inFlight)
            }
            runTask(task)
        }

        await Promise.all(inFlight)
        return failed
    }

    const tasks: AssetTask[] = parsed.assetData.map((data, index) => ({ index, data }))

    let failed = await runAssetTasks(tasks)
    let retryCount = 0
    while (failed.length > 0 && retryCount < maxRetries) {
        await deps.sleep(retryDelayMs)
        retryCount += 1
        failed = await runAssetTasks(failed)
    }
    if (failed.length > 0) {
        throw new Error(`Failed to save ${failed.length} assets`)
    }
}

// 원본: reference/src/ts/process/modules.ts:252-257 (readModule 의 끝부분. 확인창은 결과 표시로 돌린다)
export function finalizeRisumModule(module: RisuModule, deps: RisumIdMaker): RisumReadResult {
    module.id = deps.newId()
    delete module.mcp
    return { module, needsLowLevelAccessConfirm: !!module.lowLevelAccess }
}

// 원본: reference/src/ts/process/modules.ts:254-256 (확인을 받은 뒤 이어지는 부분)
export function applyRisumLowLevelAccessAnswer(module: RisuModule, confirmed: boolean): RisuModule {
    if (module.lowLevelAccess && !confirmed) {
        module.lowLevelAccess = false
    }
    return module
}

// 원본: reference/src/ts/process/modules.ts:125-258 (readModule 전체. parseRisum -> saveRisumAssets -> finalizeRisumModule)
// 잘못된 파일이면 undefined. 에셋 저장이 끝내 실패하면 Error 를 던진다.
export async function readRisum(
    buf: Uint8Array,
    deps: RisumAssetSaver & RisumSleeper & RisumIdMaker & { onProgress?: (completed: number, total: number) => void }
): Promise<RisumReadResult | undefined> {
    const parsed = await parseRisum(buf)
    if (!parsed) {
        return undefined
    }
    await saveRisumAssets(parsed, deps)
    return finalizeRisumModule(parsed.module, deps)
}

export type ModuleJsonImportResult =
    // alert: 원본이 낸 알림 종류. 'error' = alertError(language.errors.noData)(modules.ts:301-306, risuModule 인데 name 또는 id 가 없음), 'normal' = alertNormal(language.errors.noData)(modules.ts:357, 그 밖)
    | { kind: 'noData', alert: 'error' | 'normal' }
    | {
        kind: 'module'
        module: RisuModule
        // 참이면 사용자에게 lowLevelAccess 확인을 받아야 한다. JSON 모듈은 거절하면 가져오기 자체를 하지 않는다(원본은 false 를 돌려주고 끝낸다).
        needsLowLevelAccessConfirm: boolean
    }

// 원본: reference/src/ts/process/modules.ts:298-359 (importModule 의 JSON 분기. 알림·전역 대입은 뺐다)
// type 'risuModule' 인데 name 또는 id 가 없으면 { noData, alert: 'error' }(301-306).
// 원본의 try/catch 처럼 JSON 오류나 변환 중 오류, 어느 갈래에도 맞지 않는 값은 { noData, alert: 'normal' }(357-359)로 돌려준다.
export function importModuleJson(
    data: Uint8Array,
    deps: RisumIdMaker & ExternalLorebookConverter
): ModuleJsonImportResult {
    try {
        const importData = JSON.parse(BrowserBuffer.from(data).toString())
        if (importData.type === 'risuModule') {
            if (
                (!importData.name)
                || (!importData.id)
            ) {
                return { kind: 'noData', alert: 'error' }
            }
            importData.id = deps.newId()
            delete importData.mcp

            return {
                kind: 'module',
                module: importData,
                needsLowLevelAccessConfirm: !!importData.lowLevelAccess
            }
        }
        // importData.type === 'risu' in conflict with HypaV3 preset exports
        // difference: record vs. array
        if (importData.type === 'risu' && importData.data && Array.isArray(importData.data)) {
            const lores: loreBook[] = importData.data
            const importModule = {
                name: importData.name || 'Imported Lorebook',
                description: importData.description || 'Converted from risu lorebook',
                lorebook: lores,
                id: deps.newId()
            }
            return { kind: 'module', module: importModule, needsLowLevelAccessConfirm: false }
        }
        if (importData.entries) {
            const lores: loreBook[] = deps.convertExternalLorebook(importData.entries)
            const importModule = {
                name: importData.name || 'Imported Lorebook',
                description: importData.description || 'Converted from external lorebook',
                lorebook: lores,
                id: deps.newId()
            }
            return { kind: 'module', module: importModule, needsLowLevelAccessConfirm: false }
        }
        if (importData.type === 'regex' && importData.data) {
            const regexs: customscript[] = importData.data
            const importModule = {
                name: importData.name || 'Imported Regex',
                description: importData.description || 'Converted from risu regex',
                regex: regexs,
                id: deps.newId()
            }
            return { kind: 'module', module: importModule, needsLowLevelAccessConfirm: false }
        }
    } catch (error) {
        // 원본은 console.error 후 noData 로 이어진다
    }

    return { kind: 'noData', alert: 'normal' }
}

// 원본: reference/src/ts/process/modules.ts:266,287 (파일 이름 끝으로 갈래를 정한다)
export function getModuleImportKind(fileName: string): 'charx' | 'risum' | 'json' {
    if (fileName.endsWith('.charx')) {
        return 'charx'
    }
    if (fileName.endsWith('.risum')) {
        return 'risum'
    }
    return 'json'
}
