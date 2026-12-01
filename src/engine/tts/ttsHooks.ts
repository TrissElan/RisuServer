import { sleep as defaultSleep } from '../../shared/async'
import type { Logger } from '../../ports/logger'
import type {
    AfterTTSContext,
    AfterTTSResult,
    BeforeTTSContext,
    BeforeTTSResult,
    TTSHookFn,
    TTSHookRegistry,
} from '../contracts/tts'

export type {
    AfterTTSContext,
    AfterTTSResult,
    BeforeTTSContext,
    BeforeTTSResult,
    TTSHookFn,
    TTSHookRegistry,
} from '../contracts/tts'

// 원본: reference/src/ts/process/ttsHooks.ts:29-59 (모듈 전역 배열 preprocessors, postprocessors 를 이 객체 안에 둔다)
export function createTTSHooks(): TTSHookRegistry {
    const preprocessors: TTSHookFn<BeforeTTSContext, BeforeTTSResult>[] = [];
    const postprocessors: TTSHookFn<AfterTTSContext, AfterTTSResult>[] = [];

    return {
        registerTTSPreprocessor(fn) {
            preprocessors.push(fn);
        },
        unregisterTTSPreprocessor(fn) {
            const idx = preprocessors.indexOf(fn);
            if (idx !== -1) preprocessors.splice(idx, 1);
        },
        registerTTSPostprocessor(fn) {
            postprocessors.push(fn);
        },
        unregisterTTSPostprocessor(fn) {
            const idx = postprocessors.indexOf(fn);
            if (idx !== -1) postprocessors.splice(idx, 1);
        },
        getTTSPreprocessors() {
            // 원본 주석: 훅이 도는 동안 등록·해제가 일어나도(예: 플러그인이 내려갈 때) 반복이 건너뛰거나 겹치지 않게 복사본을 준다.
            return preprocessors.slice();
        },
        getTTSPostprocessors() {
            return postprocessors.slice();
        },
    };
}

// 원본: reference/src/ts/process/ttsHooks.ts:61-105
// 원본은 console.error 로 남기던 것을 logger 가 있으면 logger.error 로 남긴다. 기다리는 함수(sleep)는 원본의 setTimeout 자리다.
export async function runHookPipeline<Ctx extends object, Res extends { skip?: boolean }>(
    hooks: ReadonlyArray<TTSHookFn<Ctx, Res>>,
    ctx: Ctx,
    timeoutMs?: number,
    logger?: Pick<Logger, 'error'>,
    sleep: (ms: number) => Promise<unknown> = defaultSleep,
): Promise<{ ctx: Ctx; skip: boolean }> {
    const TIMEOUT = Symbol('TIMEOUT');
    let current: Ctx = { ...ctx };

    for (const hook of hooks) {
        let result: Res | void | typeof TIMEOUT;
        try {
            const hookPromise = Promise.resolve().then(() => hook(current));
            if (timeoutMs !== undefined && timeoutMs > 0) {
                result = await Promise.race<Res | void | typeof TIMEOUT>([
                    hookPromise,
                    sleep(timeoutMs).then(() => TIMEOUT),
                ]);
            } else {
                result = await hookPromise;
            }
        } catch (err) {
            logger?.error('[TTS hook] threw, continuing with next hook:', err);
            continue;
        }

        if (result === TIMEOUT) {
            logger?.error('[TTS hook] timed out, continuing with next hook');
            continue;
        }

        if (!result) continue;

        if (result.skip) {
            return { ctx: current, skip: true };
        }

        for (const key of Object.keys(result) as (keyof Res)[]) {
            if (key === 'skip') continue;
            const v = (result as any)[key];
            if (v !== undefined) (current as any)[key] = v;
        }
    }

    return { ctx: current, skip: false };
}
