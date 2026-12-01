// 세이브 파일(RisuSave) 디코더. 바이트를 읽어 데이터베이스와 SaveKV 데이터를 돌려준다.
// 전역 상태에 넣지 않고, normalizeDatabase 도 부르지 않는다(원본 디코더도 부르지 않는다).
import * as fflate from "fflate";
import { Unpackr, decode } from "../../shared/msgpack";
import type { botPreset } from "../../domain/botpreset";
import type { Database } from "../../domain/database";
import {
    KV_BLOCK_PREFIX,
    RisuSaveType,
    gunzipBytes,
    magicCompressedHeader,
    magicHeader,
    magicRisuSaveHeader,
    magicStreamCompressedHeader,
    type DecodedBlock,
    type RemoteBlockFiles,
    type RisuSaveBlockCache,
    type SaveLog,
} from "./blockFormat";
import type { SaveKVData } from "./saveKV";

const unpackr = new Unpackr({
    int64AsType: 'number',
    useRecords:false
})

// 원본: reference/src/ts/storage/risuSave.ts:661-665
export type DecodedRisuSave = {
    database: Database
    /** 세이브에 들어 있던 SaveKV 이름 공간(RisuSave 블록 이전 형식이면 비어 있다) */
    kv: SaveKVData
}

// 디코더가 바깥에서 받는 것
export type RisuSaveDecodeOptions = {
    /**
     * 봇 프리셋이 비어 있을 때 `[presetTemplate]` 로 채우는 프리셋 틀.
     * 원본은 모듈 전역 객체를 복제 없이 그대로 배열에 넣었다. 여기서도 복제하지 않고 받은 객체를 그대로 넣는다.
     */
    presetTemplate: botPreset
    /** remote 블록 파일 저장소. 없으면 remote 블록의 파일을 찾지 못한 것으로 처리한다 */
    remoteFiles?: RemoteBlockFiles
    /** 블록 캐시. 없으면 항상 못 찾는 것으로 처리한다 */
    blockCache?: RisuSaveBlockCache
    log?: SaveLog
}

// 원본: reference/src/ts/storage/risuSave.ts:455-659
export class RisuSaveDecoder {
    private options: RisuSaveDecodeOptions

    constructor(options: RisuSaveDecodeOptions){
        this.options = options
    }

    async decode(data: Uint8Array): Promise<DecodedRisuSave> {
        const { presetTemplate, remoteFiles, blockCache, log } = this.options
        const blocks: DecodedBlock[] = []
        let offset = magicRisuSaveHeader.length;
        let db:Record<string, any> = {}
        const kv: SaveKVData = {}
        const loadedBlocks = new Set<string>();
        while (offset < data.length) {
            try {
                const type = data[offset];
                const compression = data[offset + 1] === 1;
                offset += 2;

                const nameLength = data[offset];
                offset += 1;
                const name = new TextDecoder().decode(data.subarray(offset, offset + nameLength));
                offset += nameLength;

                const newArrayBuf = new ArrayBuffer(4);
                const lengthSubUint8Buf = data.slice(offset, offset + 4);
                new Uint8Array(newArrayBuf).set(lengthSubUint8Buf);
                //길이는 4바이트 리틀 엔디언(원본은 Uint32Array 로 읽어 실행 환경의 바이트 순서를 따랐다)
                const length = new DataView(newArrayBuf).getUint32(0, true);
                offset += 4;

                let blockData = data.subarray(offset, offset + length);
                offset += length;

                if (compression) {
                    blockData = await gunzipBytes(blockData);
                }

                loadedBlocks.add(name);
                blocks.push({
                    name,
                    type,
                    compression,
                    content: new TextDecoder().decode(blockData)
                })
            } catch (error) {
                continue
            }
        }
        let directory: string[] = []
        for(let i = 0; i < blocks.length; i++){
            const key = i;
            try {
                switch(blocks[key].type){
                    case RisuSaveType.ROOT:{
                        const rootData = JSON.parse(blocks[key].content);
                        for(const rootKey in rootData){
                            if(!db[rootKey] && !rootKey.startsWith('__')){
                                db[rootKey] = rootData[rootKey];
                            }
                            if(rootKey === '__directory'){
                                directory = rootData[rootKey];
                                for(const dirKey of directory){
                                    if(!loadedBlocks.has(dirKey)){
                                        try {
                                            const dirData = blockCache ? await blockCache.get(dirKey) : null;

                                            if(dirData){
                                                blocks.push({
                                                    name: dirData.name,
                                                    type: dirData.type,
                                                    compression: false,
                                                    content: dirData.data
                                                });
                                                loadedBlocks.add(dirKey);
                                            }
                                        } catch (error) {
                                            log?.error(`Error loading directory block ${dirKey}:`, error);
                                        }
                                    }
                                }
                            }
                        }
                        break;
                    }
                    case RisuSaveType.CHARACTER_WITH_CHAT:
                    case RisuSaveType.CHARACTER_WITHOUT_CHAT:{
                        db.characters ??= [];
                        const character = JSON.parse(blocks[key].content);
                        db.characters.push(character);
                        break
                    }
                    case RisuSaveType.BOTPRESET:{
                        db.botPresets = JSON.parse(blocks[key].content);
                        break;
                    }
                    case RisuSaveType.MODULES:{
                        db.modules = JSON.parse(blocks[key].content);
                        break;
                    }
                    case RisuSaveType.CONFIG:{
                        //ignore for now
                        break;
                    }
                    case RisuSaveType.PLUGINS:{
                        db.plugins = JSON.parse(blocks[key].content);
                        break;
                    }
                    case RisuSaveType.LOADOUTS:{
                        db.loadouts = JSON.parse(blocks[key].content);
                        break;
                    }
                    case RisuSaveType.PLUGIN_STORAGE:{
                        db.pluginCustomStorage = JSON.parse(blocks[key].content);
                        break;
                    }
                    case RisuSaveType.KV:{
                        const name = blocks[key].name;
                        if(name.startsWith(KV_BLOCK_PREFIX)){
                            kv[name.slice(KV_BLOCK_PREFIX.length)] = JSON.parse(blocks[key].content);
                        }
                        break;
                    }
                    case RisuSaveType.REMOTE:{
                        const remoteInfo:{
                            v:number
                            type:RisuSaveType
                            name:string
                        } = JSON.parse(blocks[key].content);
                        const fileName = `remotes/${remoteInfo.name}.local.bin`
                        let remoteData:Uint8Array|null = null
                        const stored = remoteFiles ? await remoteFiles.get(fileName) : null;
                        if(stored){
                            remoteData = stored;
                        }

                        if(!remoteData){
                            log?.warn(`Remote file ${fileName} not found.`);
                            break;
                        }
                        const decoded = new TextDecoder().decode(remoteData)

                        //add to blocks for further processing
                        blocks.push({
                            name: remoteInfo.name,
                            type: remoteInfo.type,
                            compression: false,
                            content: decoded
                        });
                        break;
                    }
                    case RisuSaveType.ROOT_COMPONENT:{
                        const componentData:{
                            data:any
                            key:string
                        } = JSON.parse(blocks[key].content);
                        db[componentData.key] = componentData.data;
                        break;
                    }
                    default:{
                        log?.warn(`Not Implemented RisuSaveType: ${blocks[key].type} for ${blocks[key].name}`);
                    }
                }
            } catch (error) {
                log?.error(`Error processing block ${blocks[key].name}:`, error);

                if(blocks[key].type === RisuSaveType.ROOT){
                    throw new Error('Failed to decode root block, cannot proceed with decoding RisuSave data');
                }
            }
        }
        //to fix botpreset bugs
        if(!Array.isArray(db.botPresets) || db.botPresets.length === 0){
            db.botPresets = [presetTemplate]
            db.botPresetsId = 0
        }
        return { database: db as Database, kv };
    }
}

/**
 * 어떤 형식의 세이브든 읽는다. 데이터베이스와 SaveKV 데이터를 따로 돌려준다.
 * 이것을 실제 데이터베이스로 삼을지는 부르는 쪽이 정한다.
 */
// 원본: reference/src/ts/storage/risuSave.ts:667-684
export async function decodeRisuSave(data:Uint8Array, options: RisuSaveDecodeOptions): Promise<DecodedRisuSave>{
    const header = checkHeader(data)
    if(header === 'risusave'){
        try {
            const decoder = new RisuSaveDecoder(options);
            return await decoder.decode(data);
        } catch (error) {
            //원본 디코더에서 그대로 둔 동작: RisuSave 디코딩이 실패해도 옛 형식 폴백을 시도한다
            options.log?.error('Error decoding RisuSave data:', error);
            return { database: await decodeFallback(data), kv: {} }
        }
    }
    return { database: await decodeLegacyRisuSave(data, header, options.log), kv: {} }
}

// 원본: reference/src/ts/storage/risuSave.ts:686-713
async function decodeLegacyRisuSave(data:Uint8Array, header:ReturnType<typeof checkHeader>, log?: SaveLog){
    try {
        switch(header){
            case "compressed":
                data = data.slice(magicCompressedHeader.length)
                return decode(fflate.decompressSync(data))
            case "raw":
                data = data.slice(magicHeader.length)
                return unpackr.decode(data)
            case "stream":{
                data = data.slice(magicStreamCompressedHeader.length)
                const buf = await gunzipBytes(data)
                return unpackr.decode(buf)
            }
        }
        return unpackr.decode(data)
    }
    catch (error) {
        log?.error('Error decoding RisuSave data:', error);
        //data may already be sliced past the header here, as before
        return await decodeFallback(data)
    }
}

// 원본: reference/src/ts/storage/risuSave.ts:715-731 (옛/특이 형식의 마지막 수단)
async function decodeFallback(data:Uint8Array){
    try {
        const risuSaveHeader = new Uint8Array(Buffer.from("\u0000\u0000RISU",'utf-8'))
        const realData = data.subarray(risuSaveHeader.length)
        const dec = unpackr.decode(realData)
        return dec
    } catch (error) {
        const buf = Buffer.from(fflate.decompressSync(Buffer.from(data)))
        try {
            return JSON.parse(buf.toString('utf-8'))
        } catch (error) {
            return unpackr.decode(buf)
        }
    }
}

// 원본: reference/src/ts/storage/risuSave.ts:749-796
export function checkHeader(data: Uint8Array) {

    let header:'none'|'compressed'|'raw'|'stream'|'risusave' = 'raw'

    if (data.length < magicHeader.length) {
      return false;
    }

    for (let i = 0; i < magicHeader.length; i++) {
      if (data[i] !== magicHeader[i]) {
        header = 'none'
        break
      }
    }

    if(header === 'none'){
        header = 'compressed'
        for (let i = 0; i < magicCompressedHeader.length; i++) {
            if (data[i] !== magicCompressedHeader[i]) {
                header = 'none'
                break
            }
        }
    }

    if(header === 'none'){
        header = 'stream'
        for (let i = 0; i < magicStreamCompressedHeader.length; i++) {
            if (data[i] !== magicStreamCompressedHeader[i]) {
                header = 'none'
                break
            }
        }
    }

    if(header === 'none'){
        header = 'risusave'
        for (let i = 0; i < magicRisuSaveHeader.length; i++) {
            if (data[i] !== magicRisuSaveHeader[i]) {
                header = 'none'
                break
            }
        }
    }

    // All bytes matched
    return header;
}
