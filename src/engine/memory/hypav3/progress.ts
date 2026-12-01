// 진행 표시를 띄우고 닫는 두 가지 모양(원본이 hypaV3ProgressStore.set 으로 같은 모양을 여러 번 적었다).
import { logPrefix } from './constants'
import type { HypaV3Environment } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:399-405 (요약 대기열)
export function showSummarizingProgress(env: HypaV3Environment, queuedCount: number): void {
    env.setProgress({
        open: true,
        miniMsg: `${queuedCount}`,
        msg: `${logPrefix} Summarizing...`,
        subMsg: `${queuedCount} queued`,
    });
}

// 원본: reference/src/ts/process/memory/hypav3.ts:640-647 (임베딩 대기열)
export function showSimilarityProgress(env: HypaV3Environment, queuedCount: number): void {
    env.setProgress({
        open: true,
        miniMsg: `${queuedCount}`,
        msg: `${logPrefix} Similarity searching...`,
        subMsg: `${queuedCount} queued`,
    });
}

// 원본: reference/src/ts/process/memory/hypav3.ts:430-435 외 (닫기)
export function closeProgress(env: HypaV3Environment): void {
    env.setProgress({
        open: false,
        miniMsg: "",
        msg: "",
        subMsg: "",
    });
}
