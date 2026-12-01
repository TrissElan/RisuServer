// 시험 전용: 원본 AlertComp.svelte 의 마크업을 svelte 서버 렌더로 실제로 그린다.
// 원본 파일은 src/ts 의 모듈을 많이 가져와 그대로 컴파일할 수 없다. 그래서 원본 파일의 <script> 에서 import 줄만 빼고(나머지 스크립트는 그대로),
// 가져오던 이름을 시험이 정한 값으로 대신 준 뒤, 원본 마크업(</script> 뒤부터 <style> 앞까지)을 그대로 붙여 컴파일한다.
// 건드리는 곳은 아래 세 가지뿐이다(마크업 글자 바꿈): 빌드 때 정해지는 값 → env.legal, localStorage.getItem('tos2') → env.tos2, Date.now() → env.now.
import fs from 'node:fs'
import { renderSvelteFile, writeSvelteFile } from '../core/svelte.testkit'

const REF = 'D:/project999/reference/src'
const ICONS = 'D:/project999/node_modules/@lucide/svelte/dist/icons'

export interface OriginalEnv {
    alert: Record<string, unknown>
    gen?: unknown
    selId: number
    scheme: string
    db: unknown
    language: unknown
    legal: boolean
    tos2: string | null
    now: number
    imageCss: string
    markdown: string
    tokens: number
    fetchData: unknown
    logs: unknown[]
    branches: unknown[]
    hasAssets: boolean
    aiLaw: boolean
    versionData: { version: string }
    osLabel: string
    userAgent: string
    risuEnvironment: string
    currentChar: unknown
    // 컴포넌트 안의 $state 처음 값
    state: {
        showDetails?: boolean
        translatedStackTrace?: string
        stackTraceTranslationFailed?: boolean
        isTranslating?: boolean
        cardExportType?: string
        cardExportType2?: string
        generationInfoMenuIndex?: number
        branchHover?: unknown
        expandedLogs?: number[]
        allExpanded?: boolean
        copiedKey?: string | null
    }
}

let componentPath: string | null = null

export function buildOriginalAlert(): string {
    if (componentPath) {
        return componentPath
    }
    const source = fs.readFileSync(`${REF}/lib/Others/AlertComp.svelte`, 'utf8')
    const scriptStart = source.indexOf('<script lang="ts">') + '<script lang="ts">'.length
    const scriptEnd = source.indexOf('</script>')
    const styleStart = source.indexOf('<style>')
    const script = source.slice(scriptStart, scriptEnd).split('\n').filter((line) => !/^\s*import .* from .*;?\s*$/.test(line)).join('\n')
    let markup = source.slice(scriptEnd + '</script>'.length, styleStart)
    markup = markup
        .replaceAll('(import.meta.env.VITE_RISU_LEGAL_CONFIGURED || globalThis.__RISU_LEGAL_CONFIGURED__)', 'env.legal')
        .replaceAll("localStorage.getItem('tos2')", 'env.tos2')
        .replaceAll('Date.now()', 'env.now')

    const stubArea = writeSvelteFile('TextAreaInputStub.svelte', '<script>let { value = $bindable() } = $props()</script><i>[TextArea:{value}]</i>')
    const stubHelp = writeSvelteFile('HelpStub.svelte', '<script>let { key } = $props()</script><i>[Help:{key}]</i>')
    const stubModule = writeSvelteFile('ModuleChatMenuStub.svelte', '<i>[ModuleChatMenu]</i>')

    const header = `
import { writable } from 'svelte/store'
import hljs from 'highlight.js/lib/core'
import json from 'highlight.js/lib/languages/json'
import ChevronRightIcon from '${ICONS}/chevron-right.svelte'
import User from '${ICONS}/user.svelte'
import XIcon from '${ICONS}/x.svelte'
import ChevronDownIcon from '${ICONS}/chevron-down.svelte'
import ChevronUpIcon from '${ICONS}/chevron-up.svelte'
import CopyIcon from '${ICONS}/copy.svelte'
import CheckIcon from '${ICONS}/check.svelte'
import BarIcon from '${REF}/lib/SideBars/BarIcon.svelte'
import TextInput from '${REF}/lib/UI/GUI/TextInput.svelte'
import Button from '${REF}/lib/UI/GUI/Button.svelte'
import SelectInput from '${REF}/lib/UI/GUI/SelectInput.svelte'
import OptionInput from '${REF}/lib/UI/GUI/OptionInput.svelte'
import TextAreaInput from '${stubArea}'
import Help from '${stubHelp}'
import ModuleChatMenu from '${stubModule}'
let { env } = $props()
const alertStore = writable(env.alert)
const alertGenerationInfoStore = writable(env.gen)
const selectedCharID = writable(env.selId)
const ColorSchemeTypeStore = writable(env.scheme)
const DBState = { db: env.db }
const language = env.language
const versionData = env.versionData
const hubURL = 'https://hub.invalid'
const getCharImage = (_a, _b) => env.imageCss
const ParseMarkdown = (_m) => env.markdown
const isCharacterHasAssets = (_c) => env.hasAssets
const isTrustedHubOrigin = (_o) => false
const aiLawApplies = () => env.aiLaw
const openURL = (_u) => {}
const getFetchLogs = () => env.logs
const getFetchData = (_id) => env.fetchData
const tokenize = (_d) => env.tokens
const getChatBranches = () => env.branches
const getCurrentCharacter = () => env.currentChar
const translateStackTrace = async (_s) => ({ didTranslate: false, stackTrace: '' })
const getDetailedOSLabel = async () => env.osLabel
const getFallbackOSLabel = () => env.osLabel
const getRisuEnvironmentLabel = () => env.risuEnvironment
const navigator = { userAgent: env.userAgent }
`
    const footer = `
showDetails = env.state.showDetails ?? showDetails
translatedStackTrace = env.state.translatedStackTrace ?? translatedStackTrace
stackTraceTranslationFailed = env.state.stackTraceTranslationFailed ?? stackTraceTranslationFailed
isTranslating = env.state.isTranslating ?? isTranslating
cardExportType = env.state.cardExportType ?? cardExportType
cardExportType2 = env.state.cardExportType2 ?? cardExportType2
generationInfoMenuIndex = env.state.generationInfoMenuIndex ?? generationInfoMenuIndex
branchHover = env.state.branchHover ?? branchHover
expandedLogs = new Set(env.state.expandedLogs ?? [])
allExpanded = env.state.allExpanded ?? allExpanded
copiedKey = env.state.copiedKey ?? copiedKey
`
    const full = `<script lang="ts">${header}${script}${footer}</script>${markup}`
    componentPath = writeSvelteFile('AlertCompOriginal.svelte', full)
    return componentPath
}

export function resetOriginalAlert(): void {
    componentPath = null
}

export async function renderOriginalAlert(env: OriginalEnv): Promise<string> {
    return renderSvelteFile(buildOriginalAlert(), { env })
}
