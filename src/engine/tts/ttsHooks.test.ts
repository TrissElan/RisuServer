import { describe, it, expect, vi } from 'vitest';
import { sleep } from '../../shared/async';
import {
    createTTSHooks,
    runHookPipeline,
    type BeforeTTSContext,
    type BeforeTTSResult,
    type AfterTTSContext,
    type AfterTTSResult,
    type TTSHookFn,
} from './ttsHooks';

const makeCtx = (overrides: Partial<BeforeTTSContext> = {}): BeforeTTSContext => ({
    text: 'hello',
    ttsMode: 'openai',
    characterId: 'char-1',
    ...overrides,
});

// 원본: reference/src/ts/process/ttsHooks.test.ts (console.error 를 가로채던 자리는 logger 로 바꿨다)
describe('runHookPipeline', () => {
    it('returns the original ctx when no hooks are registered', async () => {
        const ctx = makeCtx();
        const result = await runHookPipeline<BeforeTTSContext, BeforeTTSResult>([], ctx, 1000);
        expect(result.skip).toBe(false);
        expect(result.ctx).toEqual(ctx);
    });

    it('applies a single hook that transforms text', async () => {
        const hook: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + '!' });
        const result = await runHookPipeline([hook], makeCtx(), 1000);
        expect(result.skip).toBe(false);
        expect(result.ctx.text).toBe('hello!');
    });

    it('chains two hooks — second sees the first\'s output', async () => {
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + ' A' });
        const b: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + ' B' });
        const result = await runHookPipeline([a, b], makeCtx(), 1000);
        expect(result.ctx.text).toBe('hello A B');
    });

    it('short-circuits on skip=true and does not call later hooks', async () => {
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async () => ({ skip: true });
        const b = vi.fn<TTSHookFn<BeforeTTSContext, BeforeTTSResult>>(async (c) => ({ text: c.text + ' B' }));
        const result = await runHookPipeline([a, b], makeCtx(), 1000);
        expect(result.skip).toBe(true);
        expect(b).not.toHaveBeenCalled();
    });

    it('isolates a hook that throws — continues with next hook, keeps original ctx for the throwing one', async () => {
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async () => { throw new Error('boom'); };
        const b: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + ' B' });
        const logger = { error: vi.fn() };
        const result = await runHookPipeline([a, b], makeCtx(), 1000, logger);
        expect(result.skip).toBe(false);
        expect(result.ctx.text).toBe('hello B');
        expect(logger.error).toHaveBeenCalled();
    });

    it('isolates a hook that exceeds the timeout', async () => {
        const slow: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => new Promise(() => { /* never resolves */ });
        const fast: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + ' F' });
        const logger = { error: vi.fn() };
        const result = await runHookPipeline([slow, fast], makeCtx(), 50, logger);
        expect(result.skip).toBe(false);
        expect(result.ctx.text).toBe('hello F');
        expect(logger.error).toHaveBeenCalledWith('[TTS hook] timed out, continuing with next hook');
    });

    it('treats an undefined return as a no-op', async () => {
        const noop: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async () => undefined;
        const next: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + ' N' });
        const result = await runHookPipeline([noop, next], makeCtx(), 1000);
        expect(result.ctx.text).toBe('hello N');
    });

    it('ignores undefined fields in a result (does not overwrite ctx with undefined)', async () => {
        const hook: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async () => ({ text: undefined });
        const result = await runHookPipeline([hook], makeCtx({ text: 'keep-me' }), 1000);
        expect(result.ctx.text).toBe('keep-me');
    });

    it('accepts synchronous (non-Promise) returns', async () => {
        const hook: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = (c) => ({ text: c.text + ' S' });
        const result = await runHookPipeline([hook], makeCtx(), 1000);
        expect(result.ctx.text).toBe('hello S');
    });

    // 아래는 원본 테스트에 없는 것: 원본 코드(ttsHooks.ts:61-105)에서 읽은 동작
    it('does not modify the ctx passed in (works on a copy)', async () => {
        const hook: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async () => ({ text: 'changed' });
        const ctx = makeCtx();
        await runHookPipeline([hook], ctx);
        expect(ctx.text).toBe('hello');
    });

    it('waits for a slow hook when no timeout is given', async () => {
        const slow: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => sleep(20).then(() => ({ text: 'late' }));
        const result = await runHookPipeline([slow], makeCtx());
        expect(result.ctx.text).toBe('late');
    });

    it('uses the injected sleep for the timeout', async () => {
        const slow: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => new Promise(() => {});
        const sleeps: number[] = [];
        const result = await runHookPipeline([slow], makeCtx(), 777, undefined, async (ms) => { sleeps.push(ms) });
        expect(sleeps).toEqual([777]);
        expect(result.skip).toBe(false);
    });

    it('treats a zero timeout as no timeout', async () => {
        const hook: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + '0' });
        const sleeps: number[] = [];
        const result = await runHookPipeline([hook], makeCtx(), 0, undefined, async (ms) => { sleeps.push(ms) });
        expect(sleeps).toEqual([]);
        expect(result.ctx.text).toBe('hello0');
    });

    it('skip result keeps the ctx changes made by earlier hooks', async () => {
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async (c) => ({ text: c.text + ' A' });
        const b: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = async () => ({ skip: true, text: 'ignored' });
        const result = await runHookPipeline([a, b], makeCtx());
        expect(result).toEqual({ ctx: makeCtx({ text: 'hello A' }), skip: true });
    });
});

describe('createTTSHooks', () => {
    it('registers and returns hooks in order, as copies', () => {
        const hooks = createTTSHooks();
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => undefined;
        const b: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => undefined;
        hooks.registerTTSPreprocessor(a);
        hooks.registerTTSPreprocessor(b);
        const got = hooks.getTTSPreprocessors();
        expect(got).toEqual([a, b]);
        hooks.unregisterTTSPreprocessor(a);
        expect(got).toEqual([a, b]); // 복사본이라 바뀌지 않는다
        expect(hooks.getTTSPreprocessors()).toEqual([b]);
    });

    it('unregistering a function that is not registered does nothing', () => {
        const hooks = createTTSHooks();
        const a: TTSHookFn<AfterTTSContext, AfterTTSResult> = () => undefined;
        const b: TTSHookFn<AfterTTSContext, AfterTTSResult> = () => undefined;
        hooks.registerTTSPostprocessor(a);
        hooks.unregisterTTSPostprocessor(b);
        expect(hooks.getTTSPostprocessors()).toEqual([a]);
        hooks.unregisterTTSPostprocessor(a);
        expect(hooks.getTTSPostprocessors()).toEqual([]);
    });

    it('pre and post lists are separate', () => {
        const hooks = createTTSHooks();
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => undefined;
        hooks.registerTTSPreprocessor(a);
        expect(hooks.getTTSPostprocessors()).toEqual([]);
    });

    it('each registry has its own lists (no module global)', () => {
        const h1 = createTTSHooks();
        const h2 = createTTSHooks();
        h1.registerTTSPreprocessor(() => undefined);
        expect(h2.getTTSPreprocessors()).toEqual([]);
    });

    it('the same function registered twice is removed one at a time (first match)', () => {
        const hooks = createTTSHooks();
        const a: TTSHookFn<BeforeTTSContext, BeforeTTSResult> = () => undefined;
        hooks.registerTTSPreprocessor(a);
        hooks.registerTTSPreprocessor(a);
        hooks.unregisterTTSPreprocessor(a);
        expect(hooks.getTTSPreprocessors()).toEqual([a]);
    });
});
