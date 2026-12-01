// 테스트 전용. 제품 코드에서 가져오지 않는다.
// RPC 본체 시험용 가짜 샌드박스. 보낸 메시지를 구조 복제로 기록한다(함수나 스트림이 들어 있으면 실제처럼 예외가 난다).
import type { IdGenerator } from '../../../ports/id'
import type {
    PluginSandbox,
    PluginSandboxLauncher,
    PluginSandboxOptions,
    RpcMessage,
} from '../../../ports/pluginSandbox'

export class FakeSandboxLauncher implements PluginSandboxLauncher {
    options!: PluginSandboxOptions
    launched = 0
    // 본체가 샌드박스로 보낸 메시지
    posted: RpcMessage[] = []
    terminateCalls = 0
    // 채우면 다음 postMessage 가 이 예외를 던진다(한 번만).
    failNextPost: Error | null = null

    launch(options: PluginSandboxOptions): PluginSandbox {
        this.options = options
        this.launched++
        return {
            postMessage: (message) => {
                if (this.failNextPost) {
                    const e = this.failNextPost
                    this.failNextPost = null
                    throw e
                }
                this.posted.push(structuredClone(message))
            },
            terminate: () => {
                this.terminateCalls++
            },
        }
    }

    // 샌드박스 쪽이 본체로 메시지를 보낸 것처럼 한다.
    emit(message: RpcMessage): void {
        this.options.onMessage(message)
    }

    // 보낸 메시지 중 조건에 맞는 것
    find(type: RpcMessage['type']): RpcMessage[] {
        return this.posted.filter((m) => m.type === type)
    }
}

export function counterIds(): IdGenerator {
    let n = 0
    return { uuid: () => `u${++n}` }
}
