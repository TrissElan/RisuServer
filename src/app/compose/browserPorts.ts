// 브라우저에서만 되는 일을 하는 포트(AudioPlayer, UrlOpener, 알림, 내려받기)의 구현. 이 세션의 브라우저 연결(BrowserLink)로 명령을 보낸다.
// 연결된 브라우저가 없을 때(AGENTS.md "연결할 때 지킬 것" / "플러그인"):
//  - 채팅이 끝났을 때의 브라우저 알림은 버린다.
//  - 소리 재생·음성 목록·내려받기는 BrowserLink 가 던지는 오류를 그대로 호출한 쪽에 올린다(호출한 쪽이 알린다).
//  - 주소 열기는 돌려주는 값이 없는 함수라 던지지 않고 기록에 남긴다.
//  - 플러그인이 화면을 건드리는 PluginUi 는 늘 오류로 끝난다(아래 createUnconnectedPluginUi).
//  - actions(src/ports/browserActions.ts): 클립보드·알림 권한 묻기·파일 고르기는 오류로 끝난다. 전체 화면·요소 만지기는 버린다(요소 만지기는 false). 알림 권한을 읽는 것은 'denied'.
//    뿌리 요소(CSS 변수 등)는 연결이 없어도 서버가 값을 들고 있다가 브라우저가 문서를 읽을 때 담는다(src/web/events/rootState.ts).
import type { AudioPlayer } from '../../ports/audioPlayer'
import type { BrowserActions, BrowserPickedFile, PickFilesOptions } from '../../ports/browserActions'
import type { PluginUi } from '../../ports/pluginUi'
import type { UrlOpener } from '../../ports/urlOpener'
import type { Session } from '../session/session'
import type { ServerContext } from './context'
import { NotConnectedError } from './notConnected'
import type { BrowserLink } from './types'

export interface BrowserPorts {
    link(): BrowserLink
    audio: AudioPlayer
    urlOpener: UrlOpener
    // 브라우저에서만 되는 그 밖의 일(클립보드, 전체 화면, 알림 권한, 뿌리 요소 쓰기, 요소 만지기, 파일 고르기)
    actions: BrowserActions
    // 원본: reference/src/ts/process/index.svelte.ts:1947-1961 (new Notification(title, {body})). 연결된 브라우저가 없으면 버린다. 던진 오류는 삼킨다(원본과 같다).
    notify(title: string, body: string): Promise<void>
    // 원본: reference/src/ts/globalApi.svelte.ts:69 (downloadFile)
    download(name: string, data: Uint8Array, mimeType?: string): void
}

// 원본: reference/src/ts/util.ts:166-201 (selectFileByDom). 고른 파일 가운데 acceptAll 이 아니면 확장자(소문자)가 allowedExtensions 에 있는 것만 남긴다.
// 원본은 확장자를 file.name.split('.').pop().toLowerCase() 로 얻고 allowedExtensions.includes 로 견준다(allowedExtensions 가 비어 있어도 includes 는 거짓이라 모두 걸러진다).
export function filterPickedFiles(files: BrowserPickedFile[], options: PickFilesOptions): BrowserPickedFile[] {
    if (options.acceptAll) {
        return files
    }
    return files.filter((file) => options.extensions.includes((file.name.split('.').pop() as string).toLowerCase()))
}

// 원본: reference/src/ts/util.ts:171-179 (input.accept). acceptAll 이면 '*', 아니고 확장자가 있으면 '.a,.b', 확장자가 없으면 accept 를 정하지 않는다.
export function acceptOf(options: PickFilesOptions): string | undefined {
    if (options.acceptAll) {
        return '*'
    }
    return options.extensions.length > 0 ? options.extensions.map((ext) => `.${ext}`).join(',') : undefined
}

export function createBrowserPorts(server: ServerContext, session: Session): BrowserPorts {
    const link = () => server.browserOf(session.id)
    return {
        link,
        audio: {
            playAudio: (audio, mimeType, options) => link().playAudio(new Uint8Array(audio), mimeType, options),
            speakWithBrowserVoice: (text, voiceName) => link().speak(text, voiceName),
            stop: () => link().stopAudio(),
            getBrowserVoiceNames: () => link().getVoiceNames(),
        },
        actions: {
            copyText: (text, options) => link().copyText(text, options),
            toggleFullscreen() {
                if (link().isConnected()) {
                    link().toggleFullscreen()
                }
            },
            setFullscreen(value) {
                if (link().isConnected()) {
                    link().setFullscreen(value)
                }
            },
            async getNotificationPermission() {
                const current = link()
                if (!current.isConnected()) {
                    return 'denied'
                }
                try {
                    return await current.getNotificationPermission()
                } catch {
                    // 원본 NotificationToggle.svelte:17-19 의 catch: 알 수 없으면 'denied'
                    return 'denied'
                }
            },
            requestNotificationPermission: () => link().requestNotificationPermission(),
            updateRootElement: (update) => link().updateRootElement(update),
            async elementOps(ops, options) {
                const current = link()
                if (!current.isConnected()) {
                    return false
                }
                return current.elementOps(ops, options)
            },
            async pickFiles(options) {
                return filterPickedFiles(await link().pickFiles({ accept: acceptOf(options), multiple: options.multiple }), options)
            },
        },
        urlOpener: {
            openURL(url) {
                try {
                    link().openUrl(url)
                } catch (error) {
                    server.deps.logger.warn('주소를 열 브라우저가 없다:', url, error)
                }
            },
        },
        async notify(title, body) {
            const current = link()
            if (!current.isConnected()) {
                return
            }
            try {
                await current.notify(title, { body })
            } catch (error) {
                server.deps.logger.debug('브라우저 알림 실패', error)
            }
        },
        download(name, data, mimeType = 'application/octet-stream') {
            link().startDownload({ name, mimeType, bytes: data })
        },
    }
}

// 원본 new Audio(sendSound).play().catch(() => {}) (DefaultChatScreen.svelte:326-329, translator.ts:293-296). 연결된 브라우저의 소리 재생으로 튼다.
// 실패(브라우저 없음, 재생 거절)는 원본처럼 무시하고 기록만 남긴다.
export async function playSendSound(server: ServerContext, session: Session): Promise<void> {
    try {
        const bytes = await server.deps.getSendSound()
        const audio = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        await createBrowserPorts(server, session).audio.playAudio(audio, 'audio/mpeg')
    } catch (error) {
        server.deps.logger.debug('보내기 소리 재생 실패', error)
    }
}

// 플러그인이 화면(DOM)을 건드리는 호출. 서버가 브라우저에 보낼 수 있는 명령(web 계층의 브라우저 명령)에 DOM 조작이 없어 아직 연결하지 못했다.
// 모든 호출은 오류로 끝난다(AGENTS.md "플러그인": 연결된 브라우저가 없으면 그 호출은 오류로 끝난다).
export function createUnconnectedPluginUi(): PluginUi {
    return new Proxy({} as PluginUi, {
        get(_target, property) {
            if (property === 'then') {
                return undefined
            }
            return () => Promise.reject(new NotConnectedError(`PluginUi.${String(property)}`))
        },
    })
}
