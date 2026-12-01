// 화면 교차 확인: 이 프로젝트 쪽. 같은 상태로 세션 스토어와 DB 를 채워 src/view 의 화면 함수를 부른다.
// view 가 아래 계층에서 받는 서비스(ViewServices)는 원본의 실제 함수를 그대로 넘긴다. 그래야 두 쪽의 입력 값이 같아지고, 비교가 view 의 마크업만 본다.
import { createTestView } from '../../src/view/core/view.testkit'
import type { ViewConfig, ViewContext, ViewServices } from '../../src/view/core'
import type { ClientInfo } from '../../src/ports/clientInfo'
import type { Database } from '../../src/domain/database'

// 원본은 날짜·시각을 이 프로세스의 지역 설정으로 적는다. 같은 값이 나오게 브라우저 정보를 그것으로 둔다.
export function localClientInfo(): ClientInfo {
  const resolved = Intl.DateTimeFormat().resolvedOptions()
  return { screenWidth: 1280, screenHeight: 800, language: resolved.locale, timeZone: resolved.timeZone }
}

// 원본의 실제 함수로 채운 ViewServices.
// 원본: reference/src/ts/parser/parser.svelte.ts:740, characters.ts:54, tokenizer.ts, globalApi.svelte.ts:700,1320,2532, gui/branches.ts:69, platform.ts, version.json
export async function originalServices(): Promise<ViewServices> {
  const parser = await import('src/ts/parser/parser.svelte')
  const characters = await import('src/ts/characters')
  const tokenizer = await import('src/ts/tokenizer')
  const api = await import('src/ts/globalApi.svelte')
  const branches = await import('src/ts/gui/branches')
  const platform = await import('src/ts/platform')
  const versionData = (await import('src/../version.json')).default as { version: string }
  const detailed = await platform.getDetailedOSLabel()
  return {
    parseMarkdown: (data) => parser.ParseMarkdown(data) as Promise<string>,
    getCharImage: (loc, type) => characters.getCharImage(loc, type) as Promise<string | null>,
    tokenize: (data) => tokenizer.tokenize(data) as Promise<number>,
    tokenizeAccurate: (data, consistantChar) => tokenizer.tokenizeAccurate(data, consistantChar) as Promise<number>,
    getFileSrc: (loc) => api.getFileSrc(loc) as Promise<string>,
    getFetchLogs: () => api.getFetchLogs() as never,
    getFetchData: (id) => (api.getFetchData(id) ?? null) as never,
    getChatBranches: () => branches.getChatBranches() as never,
    aiLawApplies: () => api.aiLawApplies(),
    readLocalStorage: async (key) => localStorage.getItem(key),
    getEnvironmentInfo: () => ({
      risuVersion: versionData.version,
      risuEnvironment: platform.getRisuEnvironmentLabel(),
      userAgent: typeof navigator === 'undefined' ? 'Unknown' : navigator.userAgent || 'Unknown',
      fallbackOSLabel: platform.getFallbackOSLabel(),
      detailedOSLabel: detailed,
    }),
  }
}

export interface ProjectViewOptions {
  // 원본 DB 와 같은 객체를 넘기면 두 쪽이 같은 DB 를 본다
  db: Database
  now: number
  config?: Partial<ViewConfig>
  services?: Partial<ViewServices>
  client?: ClientInfo
}

// 이 프로젝트 쪽 화면 컨텍스트와 세션. 스토어는 t.session.stores 에 값을 넣어 맞춘다(원본 스토어 이름 그대로).
export async function createProjectView(opts: ProjectViewOptions) {
  const services = { ...(await originalServices()), ...opts.services }
  const t = createTestView({
    db: opts.db as never,
    client: opts.client ?? localClientInfo(),
    config: { legalConfigured: true, ...opts.config },
    services,
  })
  t.clock.value = opts.now
  // 원본: reference/src/ts/globalApi.svelte.ts:1320 (원본 AlertComp 가 읽는 요청 기록. opts.services 로 바꿔 넣은 것과 상관없이 원본 모듈의 것)
  const api = await import('src/ts/globalApi.svelte')
  const originalFetchLogs = () => api.getFetchLogs() as unknown[]
  return Object.assign(t, { originalFetchLogs }) as typeof t & { ctx: ViewContext, originalFetchLogs: () => unknown[] }
}
