// src/engine/tools 의 테스트가 함께 쓰는 가짜 바깥 것들.
import type { BlobStore } from '../../ports/blobStore'
import type { FetchNativeArgs, HttpClient } from '../../ports/http'
import type { IdGenerator } from '../../ports/id'
import type { UserDialog } from '../../ports/userDialog'
import type { Database } from '../../domain/database'

export function makeIds(prefix = 'id'): IdGenerator & { used: string[] } {
    let n = 0
    const used: string[] = []
    return {
        used,
        uuid() {
            n += 1
            const id = `${prefix}-${n}`
            used.push(id)
            return id
        },
    }
}

export function makeStore(): BlobStore & { map: Map<string, Uint8Array> } {
    const map = new Map<string, Uint8Array>()
    return {
        map,
        async get(key) { return map.get(key) ?? null },
        async set(key, data) { map.set(key, data) },
        async remove(key) { map.delete(key) },
        async keys(prefix) { return [...map.keys()].filter((k) => !prefix || k.startsWith(prefix)) },
    }
}

export interface DialogLog {
    inputs: { msg: string, datalist?: [string, string][], defaultValue?: string }[]
    errors: unknown[]
    normals: string[]
}

// 쓰는 메서드만 채운 가짜 알림·입력창. inputAnswers 를 앞에서부터 하나씩 돌려준다.
export function makeUserDialog(inputAnswers: string[] = []): UserDialog & DialogLog {
    const log: DialogLog = { inputs: [], errors: [], normals: [] }
    const answers = [...inputAnswers]
    const dialog = {
        ...log,
        alertInput: async (msg: string, datalist?: [string, string][], defaultValue?: string) => {
            log.inputs.push({ msg, datalist, defaultValue })
            return answers.shift() ?? ''
        },
        alertError: (msg: unknown) => { log.errors.push(msg) },
        alertNormal: (msg: string) => { log.normals.push(msg) },
    }
    return dialog as unknown as UserDialog & DialogLog
}

export interface FakeCall {
    url: string
    args: FetchNativeArgs
    // JSON 으로 읽은 본문(본문이 없거나 JSON 이 아니면 undefined)
    json: any
}

export function jsonResponse(body: unknown, init: { status?: number, headers?: Record<string, string> } = {}): Response {
    return new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    })
}

// 요청마다 handler 가 응답을 만든다. 모든 요청을 calls 에 쌓는다.
export function makeHttp(handler: (call: FakeCall) => Response | Promise<Response>): { http: HttpClient, calls: FakeCall[] } {
    const calls: FakeCall[] = []
    const http: HttpClient = {
        async globalFetch() {
            throw new Error('globalFetch is not used by tools')
        },
        async fetchNative(url, args) {
            let json: any
            if (typeof args.body === 'string') {
                try { json = JSON.parse(args.body) } catch { json = undefined }
            }
            const call: FakeCall = { url, args, json }
            calls.push(call)
            return handler(call)
        },
    }
    return { http, calls }
}

export function makeDb(over: Partial<Pick<Database, 'authRefreshes' | 'modules'>> = {}): Pick<Database, 'authRefreshes' | 'modules'> {
    return { authRefreshes: [], modules: [], ...over }
}

export function text(content: { type: string, text?: string }[]): string[] {
    return content.map((c) => c.text ?? '')
}
