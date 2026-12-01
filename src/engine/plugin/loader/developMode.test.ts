import { describe, expect, it, vi } from 'vitest'
import type { PluginUiFileSnapshot } from '../../../ports/pluginUi'
import { hotReloadPluginFiles, type HotReloadDeps } from './developMode'

function setup(snapshots: PluginUiFileSnapshot[], options: { supported?: boolean, picked?: { id: string } | null | 'throws' } = {}) {
    const imports: { code: string, argu: unknown }[] = []
    const errors: string[] = []
    const logs: { level: string, args: unknown[] }[] = []
    let readCount = 0
    const picked = options.picked === undefined ? { id: 'f' } : options.picked
    const deps: HotReloadDeps = {
        ui: {
            isFilePickerSupported: async () => options.supported ?? true,
            pickPluginFile: async () => {
                if (picked === 'throws') throw new Error('aborted')
                return picked
            },
            readPickedFile: async () => {
                const s = snapshots[Math.min(readCount, snapshots.length - 1)]
                readCount++
                if (!s) throw new Error('unreadable')
                return s
            },
        },
        dialog: { alertError: (m) => { errors.push(String(m)) } },
        logger: {
            debug: (...args) => logs.push({ level: 'debug', args }),
            info: (...args) => logs.push({ level: 'info', args }),
            warn: (...args) => logs.push({ level: 'warn', args }),
            error: (...args) => logs.push({ level: 'error', args }),
        },
        importPlugin: async (code, argu) => { imports.push({ code, argu }) },
    }
    return { deps, imports, errors, logs, reads: () => readCount }
}

describe('hotReloadPluginFiles', () => {
    it('파일 선택을 지원하지 않으면 알리고 끝낸다', async () => {
        const t = setup([], { supported: false })
        await hotReloadPluginFiles(t.deps)
        expect(t.errors).toEqual(['Your browser does not support the File System Access API, which is required for hot-reloading plugin files.'])
        expect(t.reads()).toBe(0)
    })
    it('사용자가 고르지 않거나 고르기가 실패하면 조용히 끝낸다', async () => {
        const none = setup([], { picked: null })
        await hotReloadPluginFiles(none.deps)
        const failed = setup([], { picked: 'throws' })
        await hotReloadPluginFiles(failed.deps)
        expect(none.imports).toEqual([])
        expect(failed.imports).toEqual([])
        expect(none.errors).toEqual([])
    })
    it('0.5초마다 읽어 수정 시각이 바뀔 때만 핫 리로드로 가져온다', async () => {
        vi.useFakeTimers()
        try {
            const t = setup([
                { name: 'p.js', lastModified: 10, text: 'v1' },
                { name: 'p.js', lastModified: 10, text: 'v1' },
                { name: 'p.ts', lastModified: 20, text: 'v2' },
            ])
            const ac = new AbortController()
            const run = hotReloadPluginFiles(t.deps, ac.signal)
            await vi.advanceTimersByTimeAsync(0)
            expect(t.imports).toEqual([{ code: 'v1', argu: { isHotReload: true, isUpdate: true, isTypescript: false } }])
            await vi.advanceTimersByTimeAsync(500)
            expect(t.imports).toHaveLength(1)
            await vi.advanceTimersByTimeAsync(500)
            expect(t.imports[1]).toEqual({ code: 'v2', argu: { isHotReload: true, isUpdate: true, isTypescript: true } })
            ac.abort()
            await vi.advanceTimersByTimeAsync(500)
            await run
            expect(t.reads()).toBe(3)
            expect(t.logs.filter((l) => l.args[0] === 'Detected change in plugin file, reloading...')).toHaveLength(2)
        } finally {
            vi.useRealTimers()
        }
    })
    it('읽기가 실패하면 기록하고 반복은 계속한다', async () => {
        vi.useFakeTimers()
        try {
            const t = setup([])
            const ac = new AbortController()
            const run = hotReloadPluginFiles(t.deps, ac.signal)
            await vi.advanceTimersByTimeAsync(1000)
            ac.abort()
            await vi.advanceTimersByTimeAsync(500)
            await run
            expect(t.logs.filter((l) => l.level === 'error' && l.args[0] === 'Error reading file:').length).toBeGreaterThanOrEqual(2)
            expect(t.imports).toEqual([])
        } finally {
            vi.useRealTimers()
        }
    })
})
