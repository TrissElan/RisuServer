// 시험용: 127.0.0.1 의 임의 포트에 서버를 띄워 받은 요청을 기록한다. 바깥 인터넷에는 나가지 않는다.
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export interface RecordedRequest {
    method: string
    url: string
    headers: http.IncomingHttpHeaders
    rawHeaders: string[]
    body: Buffer
}

export type TestHandler = (req: RecordedRequest, res: http.ServerResponse) => void

export interface TestServer {
    origin: string
    requests: RecordedRequest[]
    close(): Promise<void>
}

export async function startTestServer(handler: TestHandler): Promise<TestServer> {
    const requests: RecordedRequest[] = []
    const server = http.createServer((req, res) => {
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
            const recorded: RecordedRequest = {
                method: req.method ?? '',
                url: req.url ?? '',
                headers: req.headers,
                rawHeaders: req.rawHeaders,
                body: Buffer.concat(chunks),
            }
            requests.push(recorded)
            handler(recorded, res)
        })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as AddressInfo).port
    return {
        origin: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise<void>((resolve) => {
            server.closeAllConnections()
            server.close(() => resolve())
        }),
    }
}

// 아무도 듣지 않는 포트(연결 거절 시험용)
export async function unusedOrigin(): Promise<string> {
    const server = http.createServer()
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as AddressInfo).port
    await new Promise<void>((resolve) => server.close(() => resolve()))
    return `http://127.0.0.1:${port}`
}
