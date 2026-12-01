// 브라우저에서만 되는 일(소리, 알림, 내려받기, 주소 열기, 파일 고르기, 클립보드, 전체 화면, 뿌리 요소 쓰기, 요소 만지기)을 이벤트 명령으로 보내고 답을 받는다.
// 연결된 브라우저가 없으면 예외로 끝난다(AGENTS.md '플러그인': 연결된 브라우저가 없으면 그 호출은 오류로 끝난다).
// 답을 기다리는 호출은 연결이 모두 끊기면 바로 오류로 끝난다(기다림에 타이머를 쓰지 않는다).
import type { ElementOp, NotificationQuery, NotificationRequest, RootElementUpdate } from '../../ports/browserActions'
import type { IdGenerator } from '../../ports/id'
import type { BrowserBridge } from '../contracts'
import type { BrowserCommand, ReplyRequest, UploadedFile, UploadedFileRef } from '../protocol'
import type { DownloadStore } from '../transfer/downloadStore'
import type { UploadStore } from '../transfer/uploadStore'
import type { EventHub, EventStream } from './eventHub'
import type { RootStore } from './rootState'

export interface CommandCenter {
    bridgeFor(sessionId: string): BrowserBridge
    // 브라우저가 보낸 답. 기다리는 호출이 없으면 false
    reply(sessionId: string, reply: ReplyRequest): boolean
    // 연결이 끊겼을 때 부른다. 남은 연결이 없으면 답을 기다리던 호출을 오류로 끝낸다.
    onDisconnect(sessionId: string, remaining: number): void
    dropSession(sessionId: string): void
    // 이벤트 줄이 열렸을 때 그 연결에만 뿌리 요소의 지금 값을 보낸다.
    replayRoot(sessionId: string, stream: EventStream): void
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

interface Pending {
    resolve: (value: unknown) => void
    reject: (error: Error) => void
}

export function createCommandCenter(deps: { hub: EventHub, ids: IdGenerator, downloads: DownloadStore, uploads: UploadStore, root: RootStore }): CommandCenter {
    // 세션별로 답을 기다리는 호출
    const pending = new Map<string, Map<string, Pending>>()

    function rejectAll(sessionId: string, message: string): void {
        const map = pending.get(sessionId)
        if (!map) {
            return
        }
        pending.delete(sessionId)
        for (const entry of map.values()) {
            entry.reject(new Error(message))
        }
    }

    function bridgeFor(sessionId: string): BrowserBridge {
        const ensureConnected = () => {
            if (deps.hub.count(sessionId) === 0) {
                throw new Error('연결된 브라우저가 없다')
            }
        }
        const fire = (command: BrowserCommand) => {
            ensureConnected()
            deps.hub.send(sessionId, 'command', command)
        }
        const ask = <T>(command: DistributiveOmit<Extract<BrowserCommand, { id: string }>, 'id'>): Promise<T> => {
            ensureConnected()
            const id = deps.ids.uuid()
            return new Promise<T>((resolve, reject) => {
                let map = pending.get(sessionId)
                if (!map) {
                    map = new Map()
                    pending.set(sessionId, map)
                }
                map.set(id, { resolve: resolve as (v: unknown) => void, reject })
                deps.hub.send(sessionId, 'command', { ...command, id })
            })
        }

        return {
            isConnected: () => deps.hub.count(sessionId) > 0,
            async playAudio(audio, mimeType, options) {
                ensureConnected()
                const url = deps.downloads.create(sessionId, { name: 'audio', mimeType, bytes: audio })
                await ask<unknown>({ type: 'playAudio', url, mimeType, volume: options?.volume })
            },
            async speak(text, voiceName) {
                await ask<unknown>({ type: 'speak', text, voiceName })
            },
            stopAudio() {
                if (deps.hub.count(sessionId) > 0) {
                    fire({ type: 'stopAudio' })
                }
            },
            async getVoiceNames() {
                const result = await ask<unknown>({ type: 'getVoices' })
                return Array.isArray(result) ? result.filter((v): v is string => typeof v === 'string') : []
            },
            async notify(title, options) {
                const result = await ask<unknown>({ type: 'notify', title, body: options?.body, icon: options?.icon })
                return result === true
            },
            startDownload(file) {
                ensureConnected()
                const url = deps.downloads.create(sessionId, file)
                fire({ type: 'download', url, name: file.name })
            },
            openUrl(url) {
                fire({ type: 'openUrl', url })
            },
            async copyText(text, options) {
                await ask<unknown>({ type: 'copyText', text, html: options?.html, legacyFallback: options?.legacyFallback })
            },
            toggleFullscreen() {
                if (deps.hub.count(sessionId) > 0) {
                    fire({ type: 'fullscreen', mode: 'toggle' })
                }
            },
            setFullscreen(value) {
                if (deps.hub.count(sessionId) > 0) {
                    fire({ type: 'fullscreen', mode: value ? 'enter' : 'exit' })
                }
            },
            async getNotificationPermission(): Promise<NotificationQuery> {
                const result = await ask<unknown>({ type: 'notificationPermission', request: false })
                return result === 'granted' || result === 'prompt' ? result : 'denied'
            },
            async requestNotificationPermission(): Promise<NotificationRequest> {
                const result = await ask<unknown>({ type: 'notificationPermission', request: true })
                return result === 'granted' || result === 'default' ? result : 'denied'
            },
            updateRootElement(update: RootElementUpdate) {
                // 연결이 없어도 값은 남긴다(다음에 문서를 읽을 때 담긴다).
                const clean = deps.root.apply(sessionId, update)
                if (clean && deps.hub.count(sessionId) > 0) {
                    fire({ type: 'rootElement', update: clean })
                }
            },
            async elementOps(ops: ElementOp[], options) {
                if (deps.hub.count(sessionId) === 0) {
                    return false
                }
                const waitMs = Math.min(Math.max(Math.trunc(options?.waitMs ?? 0) || 0, 0), 5000)
                const result = await ask<unknown>({ type: 'elementOps', ops, waitMs })
                return result === true
            },
            async pickFiles(options) {
                const result = await ask<{ uploads?: UploadedFileRef[] }>({ type: 'pickFile', accept: options?.accept, multiple: options?.multiple })
                const ids = Array.isArray(result?.uploads) ? result.uploads.map((u) => u.uploadId) : []
                if (ids.length === 0) {
                    return []
                }
                const files: UploadedFile[] | null = deps.uploads.take(sessionId, ids)
                if (!files) {
                    throw new Error('올린 파일을 찾을 수 없다')
                }
                return files
            },
        }
    }

    return {
        bridgeFor,
        reply(sessionId, reply) {
            const map = pending.get(sessionId)
            const entry = map?.get(reply.id)
            if (!map || !entry) {
                return false
            }
            map.delete(reply.id)
            if (map.size === 0) {
                pending.delete(sessionId)
            }
            if (reply.ok) {
                entry.resolve(reply.result)
            } else {
                entry.reject(new Error(typeof reply.error === 'string' && reply.error !== '' ? reply.error : '브라우저가 명령을 처리하지 못했다'))
            }
            return true
        },
        onDisconnect(sessionId, remaining) {
            if (remaining === 0) {
                rejectAll(sessionId, '브라우저 연결이 끊겼다')
            }
        },
        replayRoot(sessionId, stream) {
            for (const update of deps.root.snapshot(sessionId)) {
                deps.hub.sendTo(stream, 'command', { type: 'rootElement', update })
            }
        },
        dropSession(sessionId) {
            deps.root.drop(sessionId)
            rejectAll(sessionId, '세션이 끝났다')
        },
    }
}
