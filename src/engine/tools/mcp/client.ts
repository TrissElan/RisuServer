// 외부 MCP 서버에 연결하는 클라이언트(스트리밍 HTTP 전송, 안 되면 SSE 전송).
// 원본: reference/src/ts/process/mcp/mcplib.ts:80-860 (MCPClient)
// 원본에서 바뀐 자리:
//  - document 의 "mcp-sse" 이벤트 → 연결마다 가진 SseBus
//  - v4() → IdGenerator, fetchNative → HttpClient, openURL·alertInput → OAuth 쪽에서 인자로 받은 인터페이스
//  - console.log/warn → Logger(선택)
import type { HttpClient } from '../../../ports/http'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { UrlOpener } from '../../../ports/urlOpener'
import type { UserDialog } from '../../../ports/userDialog'
import { oauthLogin } from './oauth'
import { SseBus } from './sseBus'
import type {
    JsonPing, JsonRPC, MCPPrompt, MCPTool, McpConnection, McpRefreshToken, McpServerInfo,
    RPCRequestResult, RPCToolCallContent, SseEventDetail,
} from './types'

export interface MCPClientDeps {
    http: HttpClient
    ids: IdGenerator
    userDialog: UserDialog
    urlOpener: UrlOpener
    logger?: Logger
}

function headersToObject(headers: Headers): Record<string, string> {
    const result: Record<string, string> = {}
    headers.forEach((value, key) => {
        result[key] = value
    })
    return result
}

export class MCPClient implements McpConnection {
    mcpClientObjectId:string
    sessionId:string|null = null
    initialized:boolean = false
    url:string
    sseEndpoint?:string|null
    accessToken:string|null = null
    sseResponses:Record<string, JsonRPC> = {}
    sseIdDone:Set<string|number> = new Set()
    protocolVersion:'2025-03-26' | '2024-11-05' = '2025-03-26'
    sses:{
        stream:ReadableStream,
        abortController?:AbortController
    }[] = []
    customTransport?: {
        send: (message:JsonRPC) => void|Promise<void>,
        addListener: (callback:(message:JsonRPC) => void|Promise<void>) => void,
        removeListener: (callback:(message:JsonRPC) => void|Promise<void>) => void
    }
    onDestroy: (() => void) | null = null
    serverInfo!: McpServerInfo
    cached:{
        prompts?: MCPPrompt[],
        tools?: MCPTool[]
    } = {
        prompts: [],
        tools: []
    }
    registerRefreshToken: ((arg: McpRefreshToken) => void) | null = null

    getRefreshToken: (() => Promise<McpRefreshToken | undefined>) | null = null

    private readonly deps: MCPClientDeps
    private readonly sseBus = new SseBus()

    constructor(url:string, deps: MCPClientDeps, arg:{
        accessToken?:string
        debug?:boolean
    } = {}){
        this.deps = deps
        this.mcpClientObjectId = deps.ids.uuid()
        this.url = url
        if(arg.accessToken){
            this.accessToken = arg.accessToken
        }
    }

    // 원본은 이 비동기 함수를 기다리지 않고 불렀다(오류가 처리되지 않은 약속으로 남음). 서버가 죽지 않게 오류를 로그로 돌린다.
    private connectSSEDetached(stream:ReadableStream, abortController?:AbortController){
        this.connectSSE(stream, abortController).catch((error) => {
            this.deps.logger?.warn('MCP SSE stream ended with error:', error)
        })
    }

    async connectSSE(stream:ReadableStream, abortController?:AbortController){
        const reader = stream.getReader()
        const decoder = new TextDecoder("utf-8")
        let buffer = ""
        this.sses.push({
            stream: stream,
            abortController: abortController
        })

        while(true){
            const {done, value} = await reader.read()
            if(done) break

            buffer += decoder.decode(value, {stream: true})

            let parts = buffer.split("\n\n")
            buffer = parts.pop() || ""

            for(const part of parts){
                let lines = part.split("\n")
                let data = ""
                let eventName = ""
                for(const line of lines){
                    if(line.startsWith("data: ")){
                        data += line.slice(6) + "\n"
                    }
                    else if(line.startsWith("event: ")){
                        eventName = line.slice(7).trim()
                    }
                }

                data = data.trim()
                if(data){
                    this.deps.logger?.debug("MCP SSE Data", {
                        eventName: eventName,
                        data: data
                    })

                    if(eventName === 'endpoint'){
                        const sseEventDetail:SseEventDetail = {
                            mcpClientObjectId: this.mcpClientObjectId,
                            data: {
                                jsonrpc: "2.0",
                                id: 'connected',
                                result: {
                                    endpoint: data
                                }
                            }
                        }
                        this.sseBus.dispatch(sseEventDetail)
                    }
                    else{
                        try {
                            const jsonData = JSON.parse(data) as JsonRPC|JsonPing
                            if(this.sseIdDone.has(jsonData.id)){
                                continue
                            }

                            if((jsonData as JsonPing).method === 'ping'){
                                await this.request('response', {}, {
                                    notifications: true,
                                    initMethod: 'none',
                                    id: jsonData.id
                                })
                                this.sseIdDone.add(jsonData.id)
                                continue
                            }

                            const sseEventDetail:SseEventDetail = {
                                mcpClientObjectId: this.mcpClientObjectId,
                                data: jsonData as JsonRPC,
                            }
                            this.sseBus.dispatch(sseEventDetail)
                            this.sseIdDone.add(jsonData.id)
                        } catch (error) {}
                    }
                }
            }
        }
    }

    async request(method:string, params?:any, options:{
        notifications?:boolean,
        initMethod?:'init' | 'none',
        id?: string|number
    } = {}):Promise<RPCRequestResult>{
        options ??= {}
        const initMethod = options.initMethod || 'none'
        let httpStatus = 500
        const url = this.sseEndpoint ?? this.url


        const body: {
            jsonrpc: "2.0",
            id?: string|number,
            method?: string,
            params?: any,
            result?: any
        } = method === 'response' ? {
            jsonrpc: "2.0",
            id: options?.id ?? this.deps.ids.uuid(),
            result: params
        } : {
            jsonrpc: "2.0",
            id: options?.id ?? this.deps.ids.uuid(),
            method: method,
            params: params
        }

        if(method !== 'response'){
            if(options.notifications){
                delete body.params
                delete body.id
            }

            else if(!params){
                delete body.params
            }
        }

        if(this.customTransport){
            const transport = this.customTransport
            return new Promise<RPCRequestResult>((resolve) => {
                const func = (message:JsonRPC) => {
                    if(message.id === body.id){
                        resolve({
                            rpc: message,
                            http: {
                                status: 200,
                                headers: {}
                            }
                        })
                        transport.removeListener(func)
                    }
                }
                Promise.resolve(transport.addListener(func))
                    .then(() => transport.send(body as JsonRPC))
                    // TODO: handle send errors properly (e.g. timeout, reject with RPC error)
                    .catch(() => {})
            })
        }

        try {

            const headers:Record<string, string> = !this.sseEndpoint ? {
                "Content-Type": "application/json",
                "Accept":  "application/json, text/event-stream"
            } : {
                "Content-Type": "application/json",
                "Accept":  "*/*"
            }

            if(this.sessionId){
                headers['Mcp-Session-Id'] = this.sessionId
            }

            if(this.accessToken){
                headers['Authorization'] = `Bearer ${this.accessToken}`
            }

            const abortController = new AbortController()
            const requestParams = {
                body: JSON.stringify(body),
                method:  "POST",
                headers: headers,
                signal: abortController.signal
            } as {
                body?: string,
                method: "GET" | "POST",
                headers: Record<string, string>,
                signal?: AbortSignal
            }

            if(requestParams.method === "GET"){
                delete requestParams.body
            }

            let responsePromise:Promise<RPCRequestResult> | null = null
            if(this.sseEndpoint && !options.notifications){
                responsePromise = new Promise<RPCRequestResult>((resolve) => {
                    const sseListener = (detail:SseEventDetail) => {
                        if(detail.mcpClientObjectId !== this.mcpClientObjectId) return
                        const data = detail.data
                        if(data.id === body.id){
                            this.sseBus.remove(sseListener)
                            resolve({
                                rpc: data,
                                http: {
                                    status: 200,
                                    headers: {}
                                }
                            })
                        }
                    }
                    this.sseBus.add(sseListener)
                })
            }

            const response = await this.deps.http.fetchNative(url, requestParams)

            if(this.sseEndpoint && options.notifications){
                return {
                    rpc: {
                        jsonrpc: "2.0",
                        id: body.id as string|number,
                        result: null // No result for notifications
                    },
                    http: {
                        status: response.status,
                        headers: headersToObject(response.headers)
                    }
                }
            }

            if(response.status > 299 && responsePromise){
                //invoke error handler
                const details:SseEventDetail = {
                    mcpClientObjectId: this.mcpClientObjectId,
                    data: {
                        jsonrpc: "2.0",
                        id: body.id as string|number,
                        error: {
                            code: response.status,
                            message: response.statusText,
                            data: {
                                method: method,
                                params: params
                            }
                        }
                    }
                }

                this.sseBus.dispatch(details)
            }


            if(responsePromise){
                return responsePromise
            }

            if(
                (this.sessionId && response.status === 404) ||
                (this.accessToken && response.status === 401)
            ){
                this.destroy()
                return this.request(method, params, options)
            }

            const contentType = response.headers.get('Content-Type') || ''


            if(contentType.includes('text/event-stream')){

                this.connectSSEDetached(response.body as ReadableStream, abortController)


                const v = new Promise<RPCRequestResult>((resolve) => {
                    const sseListener = (detail:SseEventDetail) => {
                        if(detail.mcpClientObjectId !== this.mcpClientObjectId) return
                        const data = detail.data
                        if(data.id === body.id){
                            this.sseBus.remove(sseListener)
                            resolve({
                                rpc: data,
                                http: {
                                    status: response.status,
                                    headers: headersToObject(response.headers)
                                }
                            })
                        }
                    }
                    this.sseBus.add(sseListener)
                })
                return v
            }

            if(!contentType.includes('application/json')){
                return {
                    rpc: {
                        jsonrpc: "2.0",
                        id: body.id as string|number,
                        error: {
                            code: -32603,
                            message: "Invalid Content-Type",
                            data: {
                                contentType: contentType
                            }
                        }
                    },
                    http: {
                        status: response.status,
                        headers: headersToObject(response.headers)
                    }
                }
            }

            if(response.headers.has('Mcp-Session-Id') && initMethod !== 'none'){
                this.sessionId = response.headers.get('Mcp-Session-Id')
            }
            return {
                rpc: await response.json() as JsonRPC,
                http: {
                    status: response.status,
                    headers: headersToObject(response.headers)
                }
            }
        } catch (error) {
            return {
                rpc: {
                    jsonrpc: "2.0",
                    id: '',
                    error: {
                        code: httpStatus,
                        message: "Internal Error"
                    }
                },
                http: {
                    status: httpStatus,
                    headers: {}
                }
            }
        }
    }


    async getCapabilities(){
        await this.checkHandshake()
        return this.serverInfo?.capabilities || {}
    }


    async loadPrompt(mcpPrompt:MCPPrompt){
        await this.checkHandshake()
        const d = await this.request("prompts/get", {
            name: mcpPrompt.name
        })

        return d
    }

    checkHandshake():Promise<McpServerInfo>|McpServerInfo{
        if(this.initialized){
            return this.serverInfo
        }
        else{
            return this.handshake()
        }
    }

    async handshake():Promise<McpServerInfo>{

        this.deps.logger?.debug("MCP Handshake", this.url, this.mcpClientObjectId)
        this.protocolVersion = '2025-03-26' //default to latest version
        let {rpc:d,http} = await this.request('initialize', {
            "protocolVersion": this.protocolVersion,
            "capabilities": {},
            "clientInfo": {
                name: "RS-MCP-CLIENT",
                version: "1.0.0"
            }
        }, {
            initMethod: 'init'
        })

        if(http.status === 404){
            this.deps.logger?.warn("MCP: Streamed transport not supported, falling back to SSE")
            this.protocolVersion = '2024-11-05'

            const headers:Record<string, string> = {
                "Accept": "text/event-stream",
            }

            if(this.sessionId){
                headers['Mcp-Session-Id'] = this.sessionId
            }

            if(this.accessToken){
                headers['Authorization'] = `Bearer ${this.accessToken}`
            }

            const connection = await this.deps.http.fetchNative(this.url, {
                method: "GET",
                headers: headers
            })

            if(connection.status !== 200){
                throw new Error(`Failed to connect to MCP server: ${connection.status} ${connection.statusText}`)
            }

            this.connectSSEDetached(connection.body as ReadableStream)

            const connectionResult = await (new Promise<RPCRequestResult>((resolve) => {
                const sseListener = (detail:SseEventDetail) => {
                    if(detail.mcpClientObjectId !== this.mcpClientObjectId) return
                    const data = detail.data
                    if(data.id === 'connected'){
                        this.sseBus.remove(sseListener)
                        resolve({
                            rpc: data,
                            http: {
                                status: connection.status,
                                headers: headersToObject(connection.headers)
                            }
                        })
                    }
                }
                this.sseBus.add(sseListener)
            }))

            const endpoint = connectionResult.rpc.result.endpoint

            if(!endpoint){
                throw new Error("Failed to get endpoint from MCP server")
            }

            const baseUrl = (new URL(this.url)).origin


            this.sseEndpoint = `${baseUrl}${endpoint}`

            let r = await this.request('initialize', {
                "protocolVersion": this.protocolVersion,
                "capabilities": {},
                "clientInfo": {
                    name: "RS-MCP-CLIENT",
                    version: "1.0.0"
                }
            }, {
                initMethod: 'init'
            })

            d = r.rpc
            http = r.http
        }

        if(http.status === 401){
            await this.oauthLogin()
            return this.handshake()
        }

        if(d?.result?.serverInfo){
            this.serverInfo = d.result

            await this.request('notifications/initialized', null, {
                notifications: true
            })


            if(d?.result?.protocolVersion !== "2025-03-26" && d?.result?.protocolVersion !== "2024-11-05"){
                this.deps.logger?.warn("MCP Server is using an unsupported protocol version", d.result.protocolVersion)
            }
            else{
                this.protocolVersion = d.result.protocolVersion
            }

            this.deps.logger?.debug("MCP Handshake Successful", this.serverInfo, this.mcpClientObjectId)
            this.initialized = true

            return this.serverInfo
        }
        else{
            throw "MCP Handshake Failed"
        }
    }

    async oauthLogin(){
        this.accessToken = await oauthLogin({
            http: this.deps.http,
            ids: this.deps.ids,
            userDialog: this.deps.userDialog,
            urlOpener: this.deps.urlOpener,
            url: this.url,
            getRefreshToken: this.getRefreshToken,
            registerRefreshToken: this.registerRefreshToken,
        })
    }

    async getPromptList():Promise<MCPPrompt[]>{
        await this.checkHandshake()
        if(!this.serverInfo.capabilities?.prompts){
            return []
        }
        if(this.cached.prompts!.length > 0){
            return this.cached.prompts!
        }
        let prompts:MCPPrompt[] = []
        let cursor:string|null = null
        while(true){
            const args = {
                cursor: cursor
            } as Record<string, any>

            if(!args.cursor){
                delete args.cursor
            }

            const response = await this.request("prompts/list", args)
            if(response.rpc.result?.prompts){
                prompts.push(...response.rpc.result.prompts)
                if(response.rpc.result.nextCursor){
                    cursor = response.rpc.result.nextCursor
                }
                else{
                    break
                }
            }
            else{
                break
            }
        }

        this.cached.prompts = prompts

        return prompts
    }

    async getToolList():Promise<MCPTool[]>{
        await this.checkHandshake()
        if(!this.serverInfo.capabilities?.tools){
            return []
        }
        if(this.cached.tools!.length > 0){
            return this.cached.tools!
        }
        let tools:MCPTool[] = []
        let cursor:string|null = null
        while(true){
            const args = {
                cursor: cursor
            } as Record<string, any>

            if(!args.cursor){
                delete args.cursor
            }

            const response = await this.request("tools/list", args)
            this.deps.logger?.debug("MCP Tools List Response", response)
            if(response.rpc.result?.tools){
                tools.push(...response.rpc.result.tools)
                if(response.rpc.result.nextCursor){
                    cursor = response.rpc.result.nextCursor
                }
                else{
                    break
                }
            }
            else{
                break
            }
        }

        this.cached.tools = tools

        return tools
    }

    async callTool(toolName:string, args:any):Promise<RPCToolCallContent[]>{
        await this.checkHandshake()
        if(!this.serverInfo.capabilities?.tools){
            throw new Error("MCP Server does not support tools")
        }

        const response = await this.request("tools/call", {
            name: toolName,
            arguments: args
        })

        if(response.rpc.error){
            return [{
                type: 'text',
                text: `Error calling ${toolName}: ${JSON.stringify(response.rpc.error)}`
            }]
        }

        return response.rpc?.result?.content
    }

    destroy(){
        this.initialized = false
        this.sessionId = null
        this.accessToken = null
        this.sseEndpoint = null
        this.sseResponses = {}
        for(const sse of this.sses){
            sse.abortController?.abort()
        }
        this.sseIdDone.clear()
        this.sses = []
        this.onDestroy?.()
    }

    ping(){
        return this.request("ping")
    }
}
