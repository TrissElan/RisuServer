// 플러그인 코드 머리말 해석. 원본: reference/src/ts/plugins/plugins.svelte.ts:157-333 (importPlugin 의 앞부분) 와 343-361 (API 판 확인).
// 원본은 해석하면서 곧바로 오류 알림을 띄우고 return 한다. 여기서는 알림을 띄우지 않고 첫 오류를 결과로 돌려준다.
// 알림(또는 핫리로드 때의 로그)은 가져오기 흐름(importPlugin.ts)이 한다.
import type { ProviderPluginCustomLink } from '../../../domain/plugin'
import { compareVersions } from './versions'

export type PluginHeader = {
    name: string
    displayName: string | undefined
    // 원본의 arg
    arguments: { [key: string]: 'int' | 'string' | string[] }
    realArg: { [key: string]: number | string }
    argMeta: { [key: string]: { [key: string]: string } }
    customLink: ProviderPluginCustomLink[]
    updateURL: string
    // 플러그인 자신의 버전(API 판이 아니다)
    versionOfPlugin: string
    // '2.0' | '2.1' | '3.0'. //@api 가 없거나 지원하지 않는 값뿐이면 '2.0'
    apiVersion: string
    // 원본의 ipcList
    allowedIPC: string[]
}

export type PluginHeaderFailure = {
    ok: false
    // 원본 showError 에 넘기던 글
    message: string
    // 오류를 만난 때의 플러그인 이름(핫리로드 로그에 쓰인다. 원본의 `name` 변수)
    name: string
    // 오류를 만나기 전까지 쌓인 경고(원본의 console.warn)
    warnings: string[]
}

export type PluginHeaderSuccess = {
    ok: true
    header: PluginHeader
    // 원본이 console.warn 으로 남기던 글(지원하지 않는 API 판)
    warnings: string[]
}

export type PluginHeaderResult = PluginHeaderFailure | PluginHeaderSuccess

// 원본: reference/src/ts/plugins/plugins.svelte.ts:195
export const SUPPORTED_PLUGIN_API_VERSIONS = ['2.0', '2.1', '3.0']

// 원본: reference/src/ts/plugins/plugins.svelte.ts:157-333
export function parsePluginHeader(jsFile: string): PluginHeaderResult {
    const splitedJs = jsFile.split('\n')
    let name = ''
    for (const line of splitedJs) {
        if (line.startsWith('//@name')) {
            name = line.slice(7).trim()
            break
        }
    }

    const warnings: string[] = []
    const fail = (message: string): PluginHeaderFailure => ({ ok: false, message, name, warnings })

    let displayName: string | undefined = undefined
    let arg: { [key: string]: 'int' | 'string' | string[] } = {}
    let realArg: { [key: string]: number | string } = {}
    let argMeta: { [key: string]: {[key:string]:string} } = {}
    let customLink: ProviderPluginCustomLink[] = []
    let updateURL: string = ''
    let versionOfPlugin: string = '' //This is the version of the plugin itself, not the API version
    let apiVersion = '2.0'
    let ipcList: string[] = []
    for (const line of splitedJs) {
        if (line.startsWith('//@name')) {
            const provied = line.slice(7)
            if (provied === '') {
                return fail('plugin name must be longer than 0, did you put it correctly?')
            }
            name = provied.trim()
        }
        if(line.startsWith('//@api')){
            const proviedVersions = line.slice(6).trim().split(' ')
            const supportedVersions = SUPPORTED_PLUGIN_API_VERSIONS
            for(const ver of proviedVersions){
                if(supportedVersions.includes(ver)){
                    apiVersion = ver
                    break
                }
                else{
                    warnings.push(`Plugin API version "${ver}" is not supported.`)
                }
            }
        }
        if (line.startsWith('//@display-name')) {
            const provied = line.slice('//@display-name'.length + 1)
            if (provied === '') {
                return fail('plugin display name must be longer than 0, did you put it correctly?')
            }
            displayName = provied.trim()
        }

        if (line.startsWith('//@link')) {
            const link = line.split(" ")[1]
            if (!link || link === '') {
                return fail('plugin link is empty, did you put it correctly?')
            }
            if (!link.startsWith('https')) {
                return fail('plugin link must start with https, did you check it?')
            }
            const hoverText = line.split(' ').slice(2).join(' ').trim()
            if (hoverText === '') {
                // OK, no hover text. It's fine.
                customLink.push({
                    link: link,
                    hoverText: undefined
                });
            }
            else
                customLink.push({
                    link: link,
                    hoverText: hoverText || undefined
                });
        }
        if (line.startsWith('//@risu-arg') || line.startsWith('//@arg')) {
            const provied = line.trim().split(' ')
            if (provied.length < 3) {
                return fail('plugin argument is incorrect, did you put space in argument name?')
            }
            const provKey = provied[1]

            if (provied[2] !== 'int' && provied[2] !== 'string') {
                return fail(`plugin argument type is "${provied[2]}", which is an unknown type.`)
            }
            if (provied[2] === 'int') {
                arg[provKey] = 'int'
                realArg[provKey] = 0
            }
            else if (provied[2] === 'string') {
                arg[provKey] = 'string'
                realArg[provKey] = ''
            }

            if(provied.length > 3){
                const meta: {[key:string]:string} = {}
                //Compatibility layer for unofficial meta
                let metaStr = provied.slice(3).join(' ').replace(
                    /{{(.+?)(::?(.+?))?}}/g,
                    (a,g1:string,g2,g3:string) => {
                        meta[g1] = g3 || '1'
                        return ''
                    }
                ).trim()

                if(metaStr){
                    meta['description'] = metaStr
                }

                argMeta[provKey] = meta
            }
        }

        if(line.startsWith('//@update-url')){
            updateURL = line.split(' ')[1]

            try {
                const url = new URL(updateURL)
                if(url.protocol !== 'https:'){
                    return fail('plugin update URL must start with https, did you put it correctly?')
                }
            } catch (error) {
                return fail('plugin update URL is not a valid URL, did you put it correctly?')
            }
        }

        if(line.startsWith('//@version')){
            versionOfPlugin = line.split(' ').slice(1).join(' ').trim()

            const versionLocation = jsFile.indexOf('//@version')
            const numberOfBytesBefore = new TextEncoder().encode(jsFile.slice(0, versionLocation) + line).length
            if(numberOfBytesBefore > 500){
                return fail('plugin version declaration must be within the first 512 Bytes of the file for proper parsing. move //@version line to the top of the file.')
            }
        }

        if(line.startsWith('//@allowed-ipc')){
            const provied = line.trim().split(' ')
            if(provied.length < 2){
                return fail('plugin allowed IPC declaration is incorrect, did you put space after //@allowed-ipc?')
            }

            const allowedIPCList = provied.slice(1)

            ipcList.push(...allowedIPCList)
        }
    }

    if (name.length === 0) {
        return fail('plugin name not found, did you put it correctly?')
    }

    if(updateURL && versionOfPlugin.length === 0){
        return fail('plugin version not found, did you put it correctly? It is required when update URL is provided.')
    }

    if(versionOfPlugin && compareVersions(versionOfPlugin, '0.0.1') === -1){
        return fail('plugin version must be at least 0.0.1')
    }

    return {
        ok: true,
        header: {
            name,
            displayName,
            arguments: arg,
            realArg,
            argMeta,
            customLink,
            updateURL,
            versionOfPlugin,
            apiVersion,
            allowedIPC: ipcList,
        },
        warnings,
    }
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:343-361
// 2.0, 2.1 은 가져오기 단계에서 막는다(원본에서도 설치를 막는다). 서버판은 2.0, 2.1 호환을 제외하므로(AGENTS.md "제외하는 기능") 원본과 같은 글로 알린다.
// 돌려주는 글이 없으면(null) 3.0 이다. 원본의 `apiInternalVersion !== '3.0' && isHotReload` 는 3.0 이 아니면 위에서 이미 끝나 닿을 수 없다.
export function checkPluginApiVersion(apiVersion: string): string | null {
    if(apiVersion === '2.1'){
        return 'Your plugin specifies API version 2.1, which is outdated and no longer supported. Please update your plugin to use at least API version 3.0.'
    }
    else if(apiVersion === '2.0'){
        //Only block installing
        return 'Your code does not include //@api or specifies API version 2.0, which is outdated. Please update your plugin to use at least API version 3.0.'
    }
    return null
}
