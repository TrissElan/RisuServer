// charx(압축 파일 형식의 캐릭터 내보내기) 쓰기.
// 파일 선택·다운로드·canvas 는 쓰지 않는다. 출력은 CharXByteWriter 로, JPEG 재인코딩과 시각은 인자로 받는다.
import * as fflate from 'fflate'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import { dosDateTime, patchCentralDirectoryTimes, patchLocalHeaderTime } from '../../shared/zipDosTime'
import { zonedParts } from '../../shared/zonedTime'
import type { CardClock, CardImageProcessor, CardTimeZone } from '../card/common/interfaces'

// fflate 에 넘기는 자리표시 시각. 어느 서버 시간대에서도 지역 년도가 1999~2000 이라 fflate 가 던지지 않는다. 실제 값은 아래에서 덮어쓴다.
const PLACEHOLDER_MTIME = Date.UTC(2000, 5, 15, 12, 0, 0)

// 출력 대상. 원본 LocalWriter/VirtualWriter 가 CharXWriter 에서 쓰이는 자리(write, close)만 뽑은 모양이다.
// 원본: reference/src/ts/process/processzip.ts:51,104,109,139,143 (this.writer.write, this.writer.close)
export interface CharXByteWriter {
    write(data: Uint8Array): Promise<void> | void
    close(): Promise<void> | void
}

// CharXWriter 가 바깥에서 받는 것.
// reencodeJpeg: 원본 writeJpeg 의 canvas 재인코딩. now: 원본 sanitize 의 Date.now()(밀리초)와 zip 항목 시각(add 때와 end 때). timeZone: zip 항목 시각을 적을 사용자의 시간대.
// 원본: reference/src/ts/process/processzip.ts:68-87 (writeJpeg), 119-121 (Date.now), 99-101 (zip 항목 시각), 102,138 (zip.add, zip.end 안의 Date.now)
export type CharXWriterDeps = Pick<CardImageProcessor, 'reencodeJpeg'> & CardClock & CardTimeZone

// 원본: reference/src/ts/process/processzip.ts:46-145 (CharXWriter)
export class CharXWriter{
    zip:fflate.Zip
    writeEnd:boolean = false
    apb = new AppendableBuffer()
    #takenFilenames:Set<string> = new Set()
    #pendingLocal:number|null = null
    #centralStamps:number[]|null = null
    #entryCount = 0
    #ended = false
    constructor(private writer:CharXByteWriter, private deps:CharXWriterDeps){
        const handlerAsync = (_err:fflate.FlateError|null, dat:Uint8Array, final:boolean) => {
            if(dat){
                if(this.#pendingLocal !== null){
                    dat = patchLocalHeaderTime(dat, this.#pendingLocal)
                    this.#pendingLocal = null
                }
                else if(final && this.#centralStamps !== null){
                    dat = patchCentralDirectoryTimes(dat, this.#centralStamps)
                    this.#centralStamps = null
                }
                this.apb.append(dat)
            }
            if(final){
                this.writeEnd = true
            }
        }

        this.zip = new fflate.Zip()
        this.zip.ondata = handlerAsync
    }
    async init(){
        //do nothing, just to make compatible with other writer
    }

    // JPEG 를 재인코딩해 버퍼 맨 앞에 둔다. 다음 write 나 end 가 이 바이트를 먼저 내보내므로, 결과는 JPEG 바이트 뒤에 압축 파일이 붙은 모양이 된다.
    async writeJpeg(img: Uint8Array){
        const encoded = await this.deps.reencodeJpeg(img)
        if(!encoded){
            return
        }
        this.apb.append(encoded)
    }

    async write(key:string,data:Uint8Array|string, level?:0|1|2|3|4|5|6|7|8|9){
        key = this.#sanitizeZipFilename(key)
        let dat:Uint8Array
        if(typeof data === 'string'){
            dat = new TextEncoder().encode(data)
        }
        else{
            dat = data
        }
        this.writeEnd = false
        const file = new fflate.ZipDeflate(key, {
            level: level ?? 0
        });
        // 원본: reference/src/ts/process/processzip.ts:99-103 (mtime 을 주지 않아 fflate 가 add 때 로컬 머리, end 때 중앙 디렉터리 시각을 Date.now() 와 브라우저 지역 시각으로 적는다)
        // 여기서는 사용자 시간대의 벽시계 값으로 DOS 시각을 직접 계산해, fflate 가 낸 조각의 그 자리에 덮어쓴다. 서버의 지역 시각 함수는 쓰지 않는다.
        file.mtime = PLACEHOLDER_MTIME
        if(!this.#ended){
            this.#pendingLocal = this.#stamp()
            this.#entryCount++
        }
        this.zip.add(file)
        file.push(dat, true)
        if(this.#pendingLocal !== null){
            this.#pendingLocal = null
            throw new Error('charx: zip 로컬 파일 머리 조각이 나오지 않았다')
        }
        await this.writer.write(this.apb.buffer)
        this.apb.clear()
        if(this.writeEnd){
            await this.writer.close()
        }

    }

    #stamp():number{
        return dosDateTime(zonedParts(this.deps.now(), this.deps.timeZone()))
    }

    #sanitizeZipFilename(filename:string) {
        let sanitized = filename.replace(/[<>:"\\|?*\x00-\x1F]/g, '_');
        sanitized = sanitized.replace(/[. ]+$/, '');
        const reservedNames = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
        if (reservedNames.test(sanitized)) {
            sanitized = '_' + sanitized;
        }
        if (!sanitized || sanitized === '.' || sanitized === '..') {
            sanitized = 'file_' + this.deps.now();
        }

        const splitName = sanitized.split('.');
        let baseName = splitName.slice(0, -1).join('.');
        const extension = splitName.length > 1 ? '.' + splitName[splitName.length - 1] : '';
        let counter = 1;
        let uniqueName = baseName + extension;
        while (this.#takenFilenames.has(uniqueName)) {
            uniqueName = `${baseName}_${counter}${extension}`;
            counter++;
        }

        this.#takenFilenames.add(uniqueName);
        return uniqueName;
    }

    async end(){
        if(!this.#ended){
            const stamps:number[] = []
            for(let i = 0; i < this.#entryCount; i++){
                stamps.push(this.#stamp())
            }
            this.#centralStamps = stamps
            this.#ended = true
        }
        this.zip.end()
        if(this.#centralStamps !== null){
            this.#centralStamps = null
            throw new Error('charx: zip 중앙 디렉터리 조각이 나오지 않았다')
        }
        await this.writer.write(this.apb.buffer)
        this.apb.clear()
        if(this.writeEnd){
            await this.writer.close()
        }
    }
}
