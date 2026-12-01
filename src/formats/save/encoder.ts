// 세이브 파일(RisuSave) 인코더. 데이터베이스를 블록으로 나눠 바이트로 만든다.
import { Packr } from "../../shared/msgpack"
import type { Database } from "../../domain/database"
import {
    KV_BLOCK_PREFIX,
    RisuSaveType,
    gzipBytes,
    magicRisuSaveHeader,
    magicStreamCompressedHeader,
    type RemoteBlockFiles,
    type RisuSaveBlockCache,
    type SaveLog,
} from "./blockFormat"
import type { SaveKVSource } from "./saveKV"

const packr = new Packr({
    useRecords:false
});

// 원본: reference/src/ts/storage/risuSave.ts:53-65
export async function encodeRisuSaveCompressionStream(data:any) {
    let encoded:Uint8Array = packr.encode(data)
    const buf = await gzipBytes(encoded)
    const result = new Uint8Array(buf.length + magicStreamCompressedHeader.length);
    result.set(magicStreamCompressedHeader, 0)
    result.set(buf, magicStreamCompressedHeader.length)
    return result
}

// 원본: reference/src/ts/storage/risuSave.ts:67-77
export type toSaveType = {
    character: string[];
    chat: [string, string][];
    botPreset: boolean;
    modules: boolean;
    loadouts: boolean;
    plugins: boolean;
    pluginCustomStorage: boolean;
    /** 다시 인코딩할 SaveKV 이름 공간 */
    kv?: string[];
}

// 원본: reference/src/ts/storage/risuSave.ts:98-105
export type EncodeBlockArg = {
    compression:boolean
    data:string
    type:RisuSaveType
    name:string
    cache?:boolean
    skipRemoteSaving?:boolean
}

// 원본: reference/src/ts/storage/risuSave.ts:107-109
export type EncodeBlockOption = {
    remote: 'none'|'prefer'|'force'
}

// 원본: reference/src/ts/storage/risuSave.ts:124-127 의 생성자 옵션에 해당한다.
export type RisuSaveEncoderOptions = {
    /** false: 블록을 별도 remote 파일로 쓰지 않는다(자기완결 내보내기). 기본 true. remoteFiles 가 없으면 어차피 쓰지 않는다 */
    remote?: boolean
    /** remote 블록 파일 저장소. 원본의 forageStorage */
    remoteFiles?: RemoteBlockFiles
    /** 블록 캐시. 넘기지 않으면 캐시에 쓰지 않는다(원본의 cache:false) */
    blockCache?: RisuSaveBlockCache
    /**
     * remote 파일 존재를 이미 확인한 캐릭터 id 집합. 원본은 모듈 전역 Set 하나를 모든 인코더가 나눠 썼다.
     * 인코더 여러 개가 같은 집합을 쓰게 하려면 같은 Set 을 넘긴다. 없으면 인코더마다 새로 만든다.
     */
    checkedRemoteExistence?: Set<string>
    log?: SaveLog
}

// 원본: reference/src/ts/storage/risuSave.ts:114-453
export class RisuSaveEncoder {

    private blocks: { [key: string]: Uint8Array } = {};
    private compression: boolean = false;
    private kv: SaveKVSource | null = null;
    /** false: 블록을 별도 remote 파일로 쓰지 않는다 */
    private allowRemote: boolean;
    private remoteFiles: RemoteBlockFiles | null;
    private blockCache: RisuSaveBlockCache | null;
    private checkedRemoteExistence: Set<string>;
    private log: SaveLog | null;
    /** 원본의 disableRemoteSaving(): 원본은 전역 데이터베이스를 읽었고, 여기서는 init/set 에 받은 데이터의 enableRemoteSaving 을 쓴다 */
    private remoteSavingDisabled: boolean = true;

    constructor(options: RisuSaveEncoderOptions = {}){
        this.remoteFiles = options.remoteFiles ?? null;
        this.allowRemote = (options.remote ?? true) && this.remoteFiles !== null;
        this.blockCache = options.blockCache ?? null;
        this.checkedRemoteExistence = options.checkedRemoteExistence ?? new Set<string>();
        this.log = options.log ?? null;
    }

    async init(data:Database,arg:{
        compression?: boolean,
        skipRemoteSavingOnCharacters?: boolean,
        kv?: SaveKVSource | null
    } = {}){
        const {
            compression = false,
            skipRemoteSavingOnCharacters = true,
            kv = null
        } = arg;
        this.compression = compression;
        this.kv = kv;
        this.remoteSavingDisabled = !data.enableRemoteSaving;
        let obj:Record<any,any> = {}
        let keys = Object.keys(data)
        for(const key of keys){
            if(key !== 'characters' && key !== 'botPresets' && key !== 'modules'){
                obj[key] = (data as any)[key]
            }
        }
        this.blocks['root'] = await this.encodeBlock({
            compression,
            data: JSON.stringify(obj),
            type: RisuSaveType.ROOT,
            name: 'root'
        });
        this.blocks['preset'] = await this.encodeBlock({
            compression,
            data: JSON.stringify(data.botPresets),
            type: RisuSaveType.BOTPRESET,
            name: 'preset'
        });
        this.blocks['modules'] = await this.encodeBlock({
            compression,
            data: JSON.stringify(data.modules),
            type: RisuSaveType.MODULES,
            name: 'modules'
        });
        this.blocks['loadouts'] = await this.encodeBlock({
            compression,
            data: JSON.stringify(data.loadouts),
            type: RisuSaveType.LOADOUTS,
            name: 'loadouts'
        });
        this.blocks['plugins'] = await this.encodeBlock({
            compression,
            data: JSON.stringify(data.plugins),
            type: RisuSaveType.PLUGINS,
            name: 'plugins'
        });
        this.blocks['pluginStorage'] = await this.encodeBlock({
            compression,
            data: JSON.stringify(data.pluginCustomStorage),
            type: RisuSaveType.PLUGIN_STORAGE,
            name: 'pluginStorage'
        });
        for( const character of data.characters ?? []) {
            this.blocks[character.chaId] = await this.encodeBlock({
                compression,
                data: JSON.stringify(character),
                type: RisuSaveType.CHARACTER_WITH_CHAT,
                name: character.chaId,
                skipRemoteSaving: skipRemoteSavingOnCharacters
            }, {
                remote: 'prefer'
            });
        }
        for(const ns of kv?.namespaces() ?? []){
            await this.encodeKVBlock(ns);
        }
        this.blocks['config'] = await this.encodeBlock({
            compression,
            data: JSON.stringify({
                version: 1
            }),
            type: RisuSaveType.CONFIG,
            name: "config"
        })
    }

    async set(data:Database, toSave:toSaveType){
        this.remoteSavingDisabled = !data.enableRemoteSaving;
        let obj:Record<any,any> = {}
        let keys = Object.keys(data)
        for(const key of keys){
            if(
                key !== 'characters' && key !== 'botPresets' && key !== 'modules' &&
                key !== 'loadouts' && key !== 'plugins' && key !== 'pluginCustomStorage'
            ){
                obj[key] = (data as any)[key]
            }
        }

        const savedId = new Set<string>();
        for(const character of data.characters) {
            const index = toSave.character.indexOf(character.chaId);
            if (index !== -1) {
                this.blocks[character.chaId] = await this.encodeBlock({
                    compression: this.compression,
                    data: JSON.stringify(character),
                    type: RisuSaveType.CHARACTER_WITH_CHAT,
                    name: character.chaId
                }, {
                    remote: 'prefer'
                });
                savedId.add(character.chaId);
                toSave.character.splice(index, 1);
            }
            else if(!this.blocks[character.chaId]){
                this.blocks[character.chaId] = await this.encodeBlock({
                    compression: this.compression,
                    data: JSON.stringify(character),
                    type: RisuSaveType.CHARACTER_WITH_CHAT,
                    name: character.chaId
                }, {
                    remote: 'prefer'
                });
                savedId.add(character.chaId);
            }
        }
        if(toSave.character.length > 0){
            //probably deleted characters
            for(const chaId of toSave.character){
                if(!savedId.has(chaId)){
                    delete this.blocks[chaId];
                }
            }
        }

        if(toSave.botPreset){
            this.blocks['preset'] = await this.encodeBlock({
                compression: this.compression,
                data: JSON.stringify(data.botPresets),
                type: RisuSaveType.BOTPRESET,
                name: 'preset'
            });
        }
        if(toSave.modules){
            this.blocks['modules'] = await this.encodeBlock({
                compression: this.compression,
                data: JSON.stringify(data.modules),
                type: RisuSaveType.MODULES,
                name: 'modules'
            });
        }

        if(toSave.loadouts){
            this.blocks['loadouts'] = await this.encodeBlock({
                compression: this.compression,
                data: JSON.stringify(data.loadouts),
                type: RisuSaveType.LOADOUTS,
                name: 'loadouts'
            });
        }

        if(toSave.pluginCustomStorage){
            this.blocks['pluginStorage'] = await this.encodeBlock({
                compression: this.compression,
                data: JSON.stringify(data.pluginCustomStorage),
                type: RisuSaveType.PLUGIN_STORAGE,
                name: 'pluginStorage'
            });
        }

        if(toSave.plugins){
            this.blocks['plugins'] = await this.encodeBlock({
                compression: this.compression,
                data: JSON.stringify(data.plugins),
                type: RisuSaveType.PLUGINS,
                name: 'plugins'
            });
        }

        for(const ns of toSave.kv ?? []){
            await this.encodeKVBlock(ns);
        }

        obj["__directory"] = Object.keys(this.blocks).filter(key => key !== 'root');
        this.blocks['root'] = await this.encodeBlock({
            compression: this.compression,
            data: JSON.stringify(obj),
            type: RisuSaveType.ROOT,
            name: 'root'
        });
    }

    encode(arg:{
        compression?: boolean
    } = {}){
        if(!this.blocks['config']){
            return null
        }
        let totalLength = 0
        for(const key in this.blocks){
            totalLength += this.blocks[key].length;
        }
        totalLength += magicRisuSaveHeader.length;
        const arrayBuf = new ArrayBuffer(totalLength);
        const view = new Uint8Array(arrayBuf);
        let offset = 0;
        view.set(magicRisuSaveHeader, offset);
        offset += magicRisuSaveHeader.length;
        for(const key in this.blocks){
            view.set(this.blocks[key], offset);
            offset += this.blocks[key].length;
        }
        return arrayBuf;
    }

    private async encodeKVBlock(ns: string){
        const name = KV_BLOCK_PREFIX + ns
        const content = this.kv ? this.kv.encodeNamespace(ns) : null
        if(content === null){
            delete this.blocks[name]
            return
        }
        this.blocks[name] = await this.encodeBlock({
            compression: this.compression,
            data: content,
            type: RisuSaveType.KV,
            name
        });
    }

    async encodeBlock(arg:EncodeBlockArg, option:EncodeBlockOption = { remote: 'none' }):Promise<Uint8Array>{
        //원본의 조건에서 isTauri || isNodeServer 는 Node 서버판에서 항상 참이다
        if(
            this.allowRemote &&
            (
                option.remote === 'force' ||
                (
                    option.remote === 'prefer' &&
                    !this.remoteSavingDisabled
                )
            )
        ){
            return await this.encodeRemoteBlock(arg);
        }
        return await this.encodeRawBlock(arg);
    }

    async encodeRawBlock(arg:EncodeBlockArg){
        let databuf: Uint8Array;
        const cacheBlock = arg.cache ?? true;
        if(arg.compression){
            databuf = await gzipBytes(new TextEncoder().encode(arg.data));
        }
        else{
            databuf = (new TextEncoder().encode(arg.data));
        }
        const nameBuf = new TextEncoder().encode(arg.name);
        const lengthBuf = new ArrayBuffer(4);
        //길이는 4바이트 리틀 엔디언(원본은 Uint32Array 로 써서 실행 환경의 바이트 순서를 따랐다)
        new DataView(lengthBuf).setUint32(0, databuf.length, true);
        const arrayBuf = new ArrayBuffer(2 + 1 + nameBuf.length + 4 + databuf.length);
        const buf = new Uint8Array(arrayBuf);
        buf.set(new Uint8Array([arg.type, arg.compression ? 1 : 0]), 0);
        buf.set(new Uint8Array([nameBuf.length]), 2);
        buf.set(nameBuf, 3);
        buf.set(new Uint8Array(lengthBuf), 3 + nameBuf.length);
        buf.set(databuf, 7 + nameBuf.length);
        if(this.blockCache && cacheBlock){
            await this.blockCache.set(arg.name, {
                type: arg.type,
                data: arg.data,
                name: arg.name,
            });
        }
        return buf;
    }

    async encodeRemoteBlock(arg:EncodeBlockArg):Promise<Uint8Array>{
        const remoteFiles = this.remoteFiles
        if(!remoteFiles){
            //allowRemote 가 거짓이면 여기까지 오지 않는다
            return await this.encodeRawBlock(arg);
        }
        const encoded = new TextEncoder().encode(arg.data);
        const fileName = `remotes/${arg.name}.local.bin`

        if(arg.skipRemoteSaving && this.checkedRemoteExistence.has(arg.name) === false){
            let fileExists = false;
            const stored = await remoteFiles.keys();
            if(stored.includes(fileName)){
                fileExists = true;
            }
            if(!fileExists){
                this.log?.warn(`Remote file ${fileName} does not exist, disabling skipRemoteSaving for this block.`);
                arg.skipRemoteSaving = false;
            }
            this.checkedRemoteExistence.add(arg.name);
        }

        if(!arg.skipRemoteSaving){
            await remoteFiles.set(fileName, encoded);
        }
        return await this.encodeBlock({
            compression: false,
            data: JSON.stringify({
                v: 1,
                type: arg.type,
                name: arg.name,
            }),
            type: RisuSaveType.REMOTE,
            name: arg.name
        });
    }
}

// 원본: reference/src/ts/storage/risuSave.ts:733-747
/**
 * 자기완결 세이브 파일 하나를 만든다(백업, 내보내기, 이전). remote 파일과 블록 캐시에는 쓰지 않는다.
 */
export async function encodeRisuSave(data:Database|Record<string, never>, arg:{
    compression?: boolean,
    kv?: SaveKVSource | null
} = {}): Promise<Uint8Array>{
    const encoder = new RisuSaveEncoder({ remote: false });
    await encoder.init(data as Database, {
        compression: arg.compression ?? false,
        kv: arg.kv ?? null
    });
    return new Uint8Array(encoder.encode() ?? new ArrayBuffer(0));
}
