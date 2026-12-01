// 메모리에 쌓는 출력 대상. 원본에서 파일 대신 메모리에 모으던 VirtualWriter 에 해당한다.
import { AppendableBuffer } from '../../../shared/png/appendableBuffer'

// 원본: reference/src/ts/globalApi.svelte.ts:1459-1477 (VirtualWriter)
export class MemoryByteWriter {
    #buf = new AppendableBuffer()

    write(data: Uint8Array): void {
        this.#buf.append(data)
    }

    close(): void {
        // do nothing
    }

    // 지금까지 쓴 바이트(복사본)
    get bytes(): Uint8Array {
        return this.#buf.buffer
    }
}
