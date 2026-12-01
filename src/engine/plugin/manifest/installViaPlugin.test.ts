import { describe, expect, it } from 'vitest'
import type { RisuPlugin } from '../../../domain/plugin'
import type { UserDialog } from '../../../ports/userDialog'
import { languageFor } from '../../../shared/lang'
import { handlePluginInstallViaPlugin } from './installViaPlugin'

// 기대값은 원본 reference/src/ts/plugins/plugins.svelte.ts:964-987 를 읽고 구했다.
function setup(installed: RisuPlugin[], answers: boolean[]) {
    const asked: string[] = []
    const warns: string[] = []
    const queue = [...answers]
    const deps = {
        getDatabase: () => ({ plugins: installed }),
        dialog: { alertConfirm: async (m: string) => { asked.push(m); return queue.shift() ?? false } } as unknown as UserDialog,
        getLanguage: () => languageFor('en'),
        logger: { debug() {}, info() {}, warn: (m: string) => { warns.push(m) }, error() {} },
    }
    return { deps, asked, warns }
}
const p = (name: string, script: string, version: any = '3.0') => ({ name, script, version }) as RisuPlugin

describe('handlePluginInstallViaPlugin', () => {
    it('새 3.0 플러그인은 확인 글에 이름을 넣어 묻고 허락한 것만 돌려준다', async () => {
        const t = setup([], [true, false])
        const a = p('A', 'a')
        const b = p('B', 'b')
        expect(await handlePluginInstallViaPlugin(t.deps, [a, b])).toEqual([a])
        const lang = languageFor('en')
        expect(t.asked).toEqual([
            lang.confirmInstallPluginViaPlugin.replace('{plugin}', 'A'),
            lang.confirmInstallPluginViaPlugin.replace('{plugin}', 'B'),
        ])
    })

    it('같은 이름에 다른 스크립트이면 바꾸기 확인 글을 쓴다', async () => {
        const t = setup([p('A', 'old')], [true])
        const a = p('A', 'new')
        expect(await handlePluginInstallViaPlugin(t.deps, [a])).toEqual([a])
        expect(t.asked).toEqual([languageFor('en').confirmReplacePluginViaPlugin.replace('{plugin}', 'A')])
    })

    it('이름과 스크립트가 같으면 묻지 않고 건너뛴다', async () => {
        const t = setup([p('A', 'same')], [true])
        expect(await handlePluginInstallViaPlugin(t.deps, [p('A', 'same')])).toEqual([])
        expect(t.asked).toEqual([])
        expect(t.warns).toEqual(['Plugin "A" already exists, skipping installation via plugin.'])
    })

    it('3.0 이 아닌 판은 묻지 않고 건너뛴다', async () => {
        const t = setup([], [true])
        expect(await handlePluginInstallViaPlugin(t.deps, [p('Old', 'x', '2.1')])).toEqual([])
        expect(t.asked).toEqual([])
        expect(t.warns[0]).toBe('Plugin "Old" has version "2.1", which is not supported for installation via plugin. Only API version 3.0 plugins can be installed via plugin. Skipping installation of this plugin.')
    })

    it('빈 목록은 빈 목록', async () => {
        const t = setup([], [])
        expect(await handlePluginInstallViaPlugin(t.deps, [])).toEqual([])
    })
})
