// 원본: reference/src/ts/globalApi.svelte.ts:2181-2183
export function textifyReadableStream(stream: ReadableStream<Uint8Array>): Promise<string> {
    return new Response(stream).text()
}
