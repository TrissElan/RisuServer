// 화면의 원본 교차 확인: 설정의 계정·파일 쪽(UserSettings).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/UserSettings 가 만든 HTML 을 견준다.
// 이 프로젝트는 Node 서버판만 그리고 제외하는 기능(AGENTS.md 원본과 다르게 가는 것 > 제외하는 기능)의 화면을 옮기지 않았다.
// - Google Drive 백업의 두 단추('Save Backup', 'Load Backup')는 원본 쪽에서 지우고 견준다(견주기 전에 한 번만 지운다).
// - Risu 계정이 없을 때(원본 DB 의 account 가 비어 있다)의 모습만 견준다.
// 단추를 누르면 양쪽이 같은 확인창을 띄우는지 견준다(알림 스토어의 종류와 글). 확인창에 답한 뒤의 백업 동작 자체는 src/app/backup 의 시험이 본다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerUserSettingsActions } from '../src/app/actions/Setting/Pages/User'
import { languageFor } from '../src/shared/lang'
import { UserSettings } from '../src/view/Setting/Pages/UserSettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const en = languageFor('en')

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await loadOriginalComponent('lib/Setting/Pages/UserSettings.svelte')
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

async function setup() {
  const Original = await loadOriginalComponent('lib/Setting/Pages/UserSettings.svelte')
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
  mounted = await mountOriginal(Original, {})
  // 제외하는 기능(Google Drive 백업)의 단추를 지운다.
  for (const b of Array.from(mounted.host.querySelectorAll('button'))) {
    const text = (b.textContent ?? '').trim()
    if (text === en.savebackup || text === en.loadbackup) {
      b.remove()
    }
  }
  const t = await createProjectView({ db: plain(db), now: NOW })
  const press = createProjectPress(t)
  const calls: string[] = []
  registerUserSettingsActions(press.registry, {
    logger: t.logger,
    getLanguage: () => (t.ctx as any).language,
    localBackupDeps: () => { throw new Error('시험에서 부르지 않는다') },
    openBackupSink: async () => { calls.push('openBackupSink'); return null },
    pickBackupSource: async () => { calls.push('pickBackupSource'); return null },
    loadInternalBackup: async () => { calls.push('loadInternalBackup') },
    cleanColdStorage: async () => { calls.push('cleanColdStorage') },
  })
  const render = async () => (await UserSettings({}, t.ctx)).html
  const original = mounted
  return {
    t, press, render, calls,
    check: async () => {
      expect(formatDiffs(diffMounted(original.host, await render()))).toBe('')
    },
    async pressBoth(target: PressTarget) {
      pressOriginal(original, target)
      await original.settle()
      await pressProject(press, await render(), target)
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 5))
      }
    },
    async originalAlert() {
      const stores = await import('src/ts/stores.svelte')
      const { get } = await import('svelte/store')
      return get(stores.alertStore) as { type: string, msg: string }
    },
  }
}

const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

describe('UserSettings: 그린 모습이 원본과 같다(계정 없음)', () => {
  it('단추들과 계정 영역', async () => {
    const p = await setup()
    await p.check()
    expect(mounted!.html()).toContain('Not Logged in to Risu Account')
  })
})

describe('UserSettings: 단추를 누르면 원본과 같은 확인창이 뜬다', () => {
  const cases: [string, string][] = [
    ['Save Backup Locally', en.backupConfirm],
    ['Save Partial Backup Locally (Excluding Character Assets)', en.backupConfirm],
    ['Load Backup Locally', en.backupLoadConfirm],
    ['Load Internal Backup', en.backupLoadConfirm],
    ['Clean Unused Cold Storage', en.cleanColdStorageConfirm],
  ]
  for (const [label, message] of cases) {
    it(label, async () => {
      const p = await setup()
      await p.pressBoth(textButton(label))
      const original = await p.originalAlert()
      const mine = p.t.session.stores.alertStore.get()
      expect(original.type).toBe('ask')
      expect(original.msg).toBe(message)
      expect(mine.type).toBe('ask')
      expect(mine.msg).toBe(message)
    })
  }
})
