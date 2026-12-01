// 모듈 목록을 검색어로 거르고 이름순으로 늘어놓는다.
// 원본: reference/src/lib/Setting/Pages/Module/ModuleSettings.svelte:27-36, reference/src/lib/Setting/Pages/Module/ModuleChatMenu.svelte:20-30 (sortModules. 두 곳이 같은 함수를 따로 적었다)
// 원본의 localeCompare 는 사용자 브라우저의 기본 언어로 비교한다. 서버판은 ClientInfo 의 언어로 비교한다(언어 이름이 잘못되면 서버의 기본 언어).
import type { RisuModule } from '../../../../domain/module'

export function sortModules(modules: RisuModule[], search: string, language: string): RisuModule[] {
    return modules.filter((v) => {
        if (search === '') {
            return true
        }
        return v.name.toLowerCase().includes(search.toLowerCase())
    }).sort((a, b) => {
        const left = a.name.toLowerCase()
        const right = b.name.toLowerCase()
        try {
            return left.localeCompare(right, language)
        } catch {
            return left.localeCompare(right)
        }
    })
}
