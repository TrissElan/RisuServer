// 스트림으로 받은 Gemini 응답(SSE)을 StreamResponseChunk 로 바꾼다.
// 원본: reference/src/ts/process/request/google.ts:956-1065
import type { LLMModel } from '../../catalog/types'
import type { StreamResponseChunk } from '../types'
import type { GoogleRequestDeps } from './types'

// 원본: reference/src/ts/process/request/google.ts:956-974
export function initStreamState(state?: {[key:string]:string}): {[key:string]:string} {
    if(!state) {
        return {
            "__sign_text": "",
            "__sign_function": "",
            "__last_thought": "",
            "__thoughts": "",
            "__tool_calls": "[]",
            "0": ""
        };
    }
    state["__sign_text"] = state["__sign_text"] || "";
    state["__sign_function"] = state["__sign_function"] || "";
    state["__last_thought"] = state["__last_thought"] || "";
    state["__thoughts"] = state["__thoughts"] || "";
    state["__tool_calls"] = state["__tool_calls"] || "[]";
    state["0"] = state["0"] || "";
    return state;
}

// 원본: reference/src/ts/process/request/google.ts:976-1065
// 원본처럼 buffer 는 지금까지 받은 전부를 쌓아 두고 chunk 마다 처음부터 다시 읽는다.
export function getTranStream(deps: Pick<GoogleRequestDeps, 'ids' | 'inlay' | 'logger'>, args:{
    modelInfo:LLMModel,
    saveSignature:boolean
}):TransformStream<Uint8Array, StreamResponseChunk> {
    let buffer = '';
    const { modelInfo, saveSignature } = args
    // 원본은 Promise 를 기다리지 않고 버렸다. Node 에서는 처리하지 않은 reject 가 프로세스를 끝낼 수 있어 오류만 기록한다.
    const saveSignatureNoWait = (sigId: string, signature: Parameters<GoogleRequestDeps['inlay']['saveInlayedSignature']>[1]) => {
        deps.inlay.saveInlayedSignature(sigId, signature).catch((e) => deps.logger?.error(e))
    }
    return new TransformStream<Uint8Array, StreamResponseChunk>({
        transform(chunk, control) {
            buffer += new TextDecoder().decode(chunk);
            const lines = buffer.split('\n');

            let readed = initStreamState();

            try {
                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const dataStr = line.slice(6).trim();
                        if (dataStr === '[DONE]') return;

                        const jsonData = JSON.parse(dataStr);

                        if (jsonData.candidates?.[0]?.content?.parts) {
                            const parts = jsonData.candidates[0].content.parts;
                            for (const part of parts) {
                                if (part.text) {
                                    readed["__thoughts"] += readed["__last_thought"];
                                    readed["__last_thought"] = "";
                                    if (part.thought){
                                        readed["__last_thought"] = part.text;
                                    }
                                    else {
                                        readed["0"] += part.text;
                                    }
                                    if (part.thoughtSignature) {
                                        readed["__sign_text"] = part.thoughtSignature;
                                        if(saveSignature){
                                            //Its a promise, but we don't need to await it here
                                            const sigId = deps.ids.uuid()
                                            saveSignatureNoWait(sigId, {
                                                source: modelInfo.internalID || modelInfo.id,
                                                sourceFormat: modelInfo.format,
                                                signatures: [{
                                                    type: 'text',
                                                    content: part.text,
                                                }]
                                            })
                                            readed["0"] += `{{inlayeddata::${sigId}}}`;
                                        }
                                    }
                                }
                                if (part.functionCall) {
                                    const toolCallsData = JSON.parse(readed["__tool_calls"]);
                                    toolCallsData.push(part.functionCall);
                                    readed["__tool_calls"] = JSON.stringify(toolCallsData);
                                    if(part.thoughtSignature){
                                        readed["__sign_function"] = part.thoughtSignature;
                                        const sigId = deps.ids.uuid()

                                        if(saveSignature){
                                            //Its a promise, but we don't need to await it here
                                            saveSignatureNoWait(sigId, {
                                                source: modelInfo.internalID || modelInfo.id,
                                                sourceFormat: modelInfo.format,
                                                signatures: [{
                                                    type: 'function',
                                                    content: `${part.functionCall.name}(${JSON.stringify(part.functionCall.args)})`,
                                                }]
                                            })
                                            readed["0"] += `{{inlayeddata::${sigId}}}`;
                                        }
                                    }
                                }
                            }
                        }

                        if(jsonData.usageMetadata){
                            readed['__usageMetadata'] = JSON.stringify(jsonData.usageMetadata)
                        }
                        if(jsonData.modelStatus){
                            readed['__modelStatus'] = JSON.stringify(jsonData.modelStatus)
                        }
                    }
                }
                control.enqueue(readed)
            } catch (error) {

            }
        }
    });
}
