// 도구 호출 기록을 저장해 두고, 본문에 넣은 표시 문자열로 다시 찾는다.
// 원본: reference/src/ts/process/mcp/mcp.ts:355-383 (localforage 'mcp-tool-calls' 저장소, encodeToolCall, decodeToolCall)
// 원본은 IndexedDB(구조화 복제)에 둔다. 같은 값이 되돌아오게 structuredClone 뒤 msgpackr(structuredClone 방식)로 바이트로 만든다.
// -0 은 0 으로 돌아온다(바깥으로 나가는 요청은 JSON 이라 차이가 없다).
import { Packr, Unpackr, type MsgpackOptions } from '../../../shared/msgpack'
import type { BlobStore } from '../../../ports/blobStore'
import type { IdGenerator } from '../../../ports/id'
import type { DecodeToolCall, EncodeToolCall, toolCallData } from '../../contracts/tools'

// 원본의 localforage 저장소 이름 'mcp-tool-calls' 를 키 앞에 붙인다.
const KEY_PREFIX = 'mcp-tool-calls/'

export interface ToolCallCodec {
    encodeToolCall: EncodeToolCall
    decodeToolCall: DecodeToolCall
}

export interface ToolCallCodecDeps {
    store: BlobStore
    ids: IdGenerator
}

export function createToolCallCodec(deps: ToolCallCodecDeps): ToolCallCodec {
    const options: MsgpackOptions = { structuredClone: true }
    const packr = new Packr(options)
    const unpackr = new Unpackr(options)

    // 원본: reference/src/ts/process/mcp/mcp.ts:360-364
    async function encodeToolCall(call:toolCallData){
        call.call.id = call.call.id || deps.ids.uuid();
        // 넣는 순간의 값을 복제한다. 복제할 수 없는 값(함수 등)이면 DataCloneError 로 거부된다(원본 IndexedDB put 과 같다).
        const snapshot = structuredClone(call)
        // pack 의 결과 버퍼는 다음 pack 때 다시 쓰이므로 복사해 저장한다.
        await deps.store.set(KEY_PREFIX + call.call.id, new Uint8Array(packr.encode(snapshot)))
        return `<tool_call>${call.call.id}\uf100${call.call.name}</tool_call>\n\n`;
    }

    // 원본: reference/src/ts/process/mcp/mcp.ts:366-383
    async function decodeToolCall(text:string):Promise<toolCallData|undefined> {
        text = text.trim();
        if(text.startsWith('<tool_call>')){
            text = text.slice('<tool_call>'.length, 0).trim();
        }
        if(text.endsWith('</tool_call>')){
            text = text.slice(0, -'</tool_call>'.length).trim();
        }
        const [callId, callName] = text.split('\uf100');
        if(!callId) {
            return undefined;
        }
        const bytes = await deps.store.get(KEY_PREFIX + callId)
        if(!bytes) {
            return undefined;
        }
        return unpackr.decode(bytes) as toolCallData;
    }

    return { encodeToolCall, decodeToolCall }
}
