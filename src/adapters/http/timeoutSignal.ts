// 원본: reference/src/ts/globalApi.svelte.ts:721-749 (buildTimeoutSignal)
// 시간 제한이 없으면 원래 신호를 그대로 돌려준다. 있으면 원래 신호와 시간 제한 어느 쪽이든 먼저 오는 것으로 끊는 새 신호를 만든다.
export function buildTimeoutSignal(originalSignal?: AbortSignal, timeoutMs?: number) {
    if (!timeoutMs || timeoutMs <= 0) {
        return {
            signal: originalSignal,
            cleanup: () => { /* no-op */ }
        };
    }

    // 이유 없는 abort() 의 reason: 원본은 브라우저(Chromium)에서 돌았고 그쪽 기본 reason 은 이 DOMException 이다
    // (`${e}` 가 'AbortError: signal is aborted without reason'). Node 의 기본 reason 은 문구가 다르다.
    const abortWithoutReason = () => controller.abort(new DOMException('signal is aborted without reason', 'AbortError'));
    const controller = new AbortController();
    const onAbort = () => abortWithoutReason();
    if (originalSignal) {
        if (originalSignal.aborted) {
            abortWithoutReason();
        }
        else {
            originalSignal.addEventListener('abort', onAbort, { once: true });
        }
    }

    const timeoutId = setTimeout(() => abortWithoutReason(), timeoutMs);

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timeoutId);
            originalSignal?.removeEventListener('abort', onAbort);
        }
    };
}
