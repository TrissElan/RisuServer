// charx(압축 파일 형식의 캐릭터 내보내기) 스트리밍 읽기.
// 에셋 저장과 진행 표시는 인자로 받는다. 입력은 바이트 전체(Uint8Array) 또는 바이트 조각의 비동기 반복이다.
import * as fflate from 'fflate'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import { Semaphore } from '../../shared/async'
import type { CardAssetStore, CardProgress } from '../card/common/interfaces'

// File size and chunk size constants
const MAX_ASSET_SIZE_BYTES = 50 * 1024 * 1024; // 50MB
const CHUNK_SIZE_BYTES = 1024 * 1024; // 1MB

// Queue management constants
const MAX_CONCURRENT_ASSET_SAVES = 10;

// CharXImporter 가 바깥에서 받는 것. progress 는 alertInfo 가 참일 때만 쓴다.
// 원본: reference/src/ts/process/processzip.ts:204-210 (alertStore.set), 397-399 (saveAsset)
export interface CharXImporterDeps {
    assets: Pick<CardAssetStore, 'saveAsset'>
    progress?: CardProgress
}

// 원본: reference/src/ts/process/processzip.ts:160-427 (CharXImporter)
// 뺀 것: skipSaving, hashSignal. Risu 계정 동기화에서만 켜지던 경로라 옮기지 않았다.
export class CharXImporter{
    // ZIP streaming parser
    unzip:fflate.Unzip

    // Asset save semaphore
    private semaphore: Semaphore

    // Completion tracking
    private totalEnqueued: number = 0
    private totalCompleted: number = 0
    private isFinalized: boolean = false
    private completionResolver?: () => void
    private completionRejecter?: (error: Error) => void
    private completionPromise?: Promise<void>
    private completionSettled: boolean = false
    private errors: Error[] = []
    private onProgress?: (done: number, total: number) => void

    // Results: filename -> saved asset ID mapping
    assets:{[key:string]:string} = {}

    // Temporary buffers for accumulating file chunks during streaming
    assetBuffers:{[key:string]:AppendableBuffer} = {}

    // Files excluded due to size limits (> MAX_ASSET_SIZE_BYTES)
    excludedFiles:string[] = []

    // Extracted character card JSON content
    cardData:string|undefined

    // Extracted module binary data
    moduleData:Uint8Array|undefined

    // Configuration
    alertInfo:boolean = false  // Show progress alerts to user

    constructor(private deps:CharXImporterDeps){
        this.unzip = new fflate.Unzip()
        this.unzip.register(fflate.UnzipInflate)
        this.unzip.onfile = (file) => this.#handleFile(file)

        this.semaphore = new Semaphore(MAX_CONCURRENT_ASSET_SAVES)
        this.onProgress = (done, total) => {
            if(this.alertInfo){
                this.deps.progress?.set({
                    type: 'wait',
                    msg: `Loading... (Saving Assets ${done}/${total})`
                })
            }
        }
    }

    /**
     * 입력(바이트 전체, 또는 바이트 조각의 비동기 반복)을 읽어 압축 해제기에 먹인다.
     *
     * parse() 가 끝난 뒤:
     * - cardData 와 moduleData 는 바로 쓸 수 있다
     * - 에셋 저장은 뒤에서 계속된다
     * - 모든 에셋 저장이 끝나기를 기다리려면 done() 을 불러야 한다
     */
    async parse(data:Uint8Array|AsyncIterable<Uint8Array>){
        // Create completion promise at the start of parsing
        this.completionPromise = this.#awaitCompletion()

        for await (const value of this.#toChunks(data)){
            if(value){
                await this.#feedChunk(value, false)
            }
        }
        await this.#feedChunk(new Uint8Array(0), true)
    }

    /**
     * Feeds a chunk of ZIP data to the streaming parser.
     * When final=true, marks input as complete and finalizes the save queue.
     */
    async #feedChunk(data:Uint8Array, final:boolean = false){
        this.unzip.push(data, final)

        if(final){
            await this.#finalize()
        }
    }

    /**
     * Returns a promise that resolves when all assets have been processed.
     * Must be called after parse() has been invoked.
     */
    async done(){
        if (!this.completionPromise) {
            throw new Error('parse() must be called before done()')
        }
        return this.completionPromise
    }

    #awaitCompletion(): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            this.completionResolver = resolve
            this.completionRejecter = reject
            this.completionSettled = false
            this.errors = []
            this.#checkCompletion()
        })
    }

    #checkCompletion(): void {
        if (!this.completionSettled && this.isFinalized && this.totalCompleted >= this.totalEnqueued) {
            this.completionSettled = true
            if (this.errors.length > 0) {
                const error = this.errors.length === 1
                    ? this.errors[0]
                    : new AggregateError(this.errors, `Failed to save ${this.errors.length} assets`)
                this.completionRejecter?.(error)
                return
            }
            this.completionResolver?.()
        }
    }

    /**
     * 입력을 바이트 조각의 비동기 반복으로 통일한다.
     * Uint8Array 는 1MB 씩 잘라 내보낸다(빈 배열이면 조각이 없다).
     */
    async *#toChunks(data: Uint8Array|AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
        if(!(data instanceof Uint8Array)){
            yield* data
            return
        }
        let offset = 0
        while(offset < data.byteLength){
            const end = Math.min(offset + CHUNK_SIZE_BYTES, data.byteLength)
            yield data.subarray(offset, end)
            offset = end
        }
    }

    /**
     * Called when a new file is discovered in the ZIP archive.
     * Sets up streaming handlers and starts processing if file size is acceptable.
     */
    #handleFile(file: fflate.UnzipFile) {
        const assetIndex = file.name
        this.assetBuffers[assetIndex] = new AppendableBuffer()

        file.ondata = (_err, dat, final) => this.#handleFileData(assetIndex, dat, final)

        // Only process files smaller than MAX_ASSET_SIZE_BYTES (50MB)
        // 원본의 식 그대로: ?? 가 < 보다 우선순위가 낮아 `originalSize ?? (0 < MAX)` 로 계산된다.
        if(file.originalSize ?? 0 < MAX_ASSET_SIZE_BYTES){
            file.start()
        }
    }

    /**
     * Called for each chunk of file data as it streams in.
     * Accumulates chunks into buffer until file is complete.
     */
    #handleFileData(fileName: string, data: Uint8Array, final: boolean) {
        this.assetBuffers[fileName].append(data)
        if(final){
            this.#handleFileComplete(fileName)
        }
    }

    /**
     * Called when a file has been completely read from the ZIP.
     * Routes files to appropriate handlers based on filename/extension.
     */
    #handleFileComplete(fileName: string) {
        const assetData = this.assetBuffers[fileName].buffer

        if(assetData.byteLength > MAX_ASSET_SIZE_BYTES){
            this.excludedFiles.push(fileName)
        }
        else if(fileName === 'card.json'){
            this.cardData = new TextDecoder().decode(assetData)
        }
        else if(fileName === 'module.risum'){
            this.moduleData = assetData
        }
        else if(fileName.endsWith('.json')){
            // Ignore other JSON files
        }
        else{
            // All other files are treated as assets (images, etc.)
            this.#processAssetQueue({
                id: fileName,
                data: assetData
            })
        }

        delete this.assetBuffers[fileName]
    }

    /**
     * Queues an asset for saving with concurrency control.
     */
    async #processAssetQueue(asset:{id:string, data:Uint8Array}){
        this.totalEnqueued += 1
        let acquired = false
        try {
            await this.semaphore.acquire()
            acquired = true
            const assetSaveId = await this.deps.assets.saveAsset(asset.data)

            this.assets[asset.id] = assetSaveId
        } catch (error) {
            this.errors.push(error instanceof Error ? error : new Error(String(error)))
        } finally {
            if (acquired) {
                this.semaphore.release()
            }
            this.totalCompleted += 1
            this.onProgress?.(this.totalCompleted, this.totalEnqueued)
            this.#checkCompletion()
        }
    }

    /**
     * Finalizes processing when all ZIP data has been pushed.
     * Marks the queue as complete.
     */
    async #finalize(){
        this.isFinalized = true
        this.#checkCompletion()
    }
}
