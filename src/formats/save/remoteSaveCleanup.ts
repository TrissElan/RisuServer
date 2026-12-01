// 원본: reference/src/ts/storage/remoteSaveCleanup.ts:1
export const remoteSavePayloadExtension = '.local.bin'
// 원본: reference/src/ts/storage/remoteSaveCleanup.ts:2
export const remoteSaveCleanupGraceMs = 1000 * 60 * 60 * 24 * 7

// 원본: reference/src/ts/storage/remoteSaveCleanup.ts:4
export type RemoteSaveCleanupAction = 'ignore' | 'keep' | 'create-meta' | 'delete'

// 원본: reference/src/ts/storage/remoteSaveCleanup.ts:6-11
export function getRemoteSavePayloadName(fileName:string){
    if(!fileName.endsWith(remoteSavePayloadExtension)){
        return null
    }
    return fileName.slice(0, -remoteSavePayloadExtension.length)
}

// 원본: reference/src/ts/storage/remoteSaveCleanup.ts:13-38 (현재 시각 now 는 필수 인자다. 원본은 없으면 Date.now() 를 썼다)
export function getRemoteSaveCleanupAction(arg:{
    fileName:string
    activeCharacterIds:Set<string>
    hasMeta:boolean
    metaLastUsed?:unknown
    now:number
}):RemoteSaveCleanupAction{
    const payloadName = getRemoteSavePayloadName(arg.fileName)
    if(!payloadName){
        return 'ignore'
    }
    if(arg.activeCharacterIds.has(payloadName)){
        return 'keep'
    }
    if(!arg.hasMeta){
        return 'create-meta'
    }
    if(
        typeof arg.metaLastUsed === 'number' &&
        Number.isFinite(arg.metaLastUsed) &&
        arg.now - arg.metaLastUsed > remoteSaveCleanupGraceMs
    ){
        return 'delete'
    }
    return 'keep'
}
