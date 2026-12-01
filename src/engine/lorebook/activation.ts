// 로어북 활성화 판정.
import { CCardLib } from '@risuai/ccardlib'
import type { Message } from '../../domain/chat'
import type { loreBook } from '../../domain/lorebook'
import { safeStructuredClone } from '../../shared/clone'
import { localeLowerCase } from '../../shared/locale'
import { pickHashRand } from '../../shared/random'
import type {
    ActiveLore,
    LorebookContext,
    LorebookInject,
    LorebookMatchLogItem,
    LorebookResult,
} from './types'

// 원본: reference/src/ts/process/lorebook.svelte.ts:75-671
export async function loadLoreBookV3Prompt(ctx: LorebookContext): Promise<LorebookResult> {
    const char = ctx.character
    const chat = ctx.chat
    const characterLore = char.globalLore ?? []
    const chatLore = chat.localLore ?? []
    const moduleLorebook = ctx.moduleLorebooks
    const fullLore: loreBook[] = safeStructuredClone(characterLore.concat(chatLore).concat(moduleLorebook))
    const currentChat = chat.message
    const loreDepth = char.loreSettings?.scanDepth ?? ctx.db.loreBookDepth
    const loreToken = char.loreSettings?.tokenBudget ?? ctx.db.loreBookToken
    const fullWordMatchingSetting = char.loreSettings?.fullWordMatching ?? false
    const chatLength = currentChat.length + 1 //includes first message
    const recursiveScanning = char.loreSettings?.recursiveScanning ?? true
    // 원본: reference/src/ts/process/lorebook.svelte.ts:182-183,195,213 의 브라우저 언어 기준 소문자 변환
    const lower = (text: string) => localeLowerCase(text, ctx.clientInfo.language)
    const recursivePrompt: {
        prompt: string
        source: string
        data: string
    }[] = []
    const matchLog: LorebookMatchLogItem[] = []

    const searchMatch = (messages: Message[], arg: {
        keys: string[]
        searchDepth: number
        regex: boolean | undefined
        fullWordMatching: boolean
        all?: boolean
        dontSearchWhenRecursive: boolean
    }) => {
        const sliced = messages.slice(messages.length - arg.searchDepth, messages.length)
        const newKeys = []
        for (const key of arg.keys) {
            const trimmed = key.trim()
            if (trimmed.length > 0) {
                newKeys.push(trimmed)
            }
        }
        arg.keys = newKeys
        let mList: {
            source: string
            prompt: string
            data: string
        }[] = sliced.map((msg, i) => {
            if (msg.role === 'user') {
                return {
                    source: `message ${i} by user`,
                    prompt: `\x01{{${ctx.db.username}}}:` + msg.data + '\x01',
                    data: msg.data,
                }
            }
            else {
                return {
                    source: `message ${i} by char`,
                    prompt: `\x01{{${msg.name ?? (msg.saying ? ctx.findCharacterById(msg.saying)?.name : null) ?? char.name}}}:` + msg.data + '\x01',
                    data: msg.data,
                }
            }
        }).concat(
            arg.dontSearchWhenRecursive ? [] : recursivePrompt.map((msg) => {
                return {
                    source: 'lorebook ' + msg.source,
                    prompt: msg.prompt,
                    data: msg.data,
                }
            }))

        if (arg.regex) {
            const regexes: { regex: RegExp, source: string }[] = []
            for (const regexString of arg.keys) {
                const parsed = regexString.match(/^\/([\s\S]*)\/([dgimsuvy]*)$/)
                if (!parsed) {
                    return false
                }
                const [, pattern, flags] = parsed

                try {
                    regexes.push({
                        regex: new RegExp(pattern, flags),
                        source: regexString,
                    })
                } catch (error) {
                    return false
                }
            }
            for (const mText of mList) {
                for (const { regex, source } of regexes) {
                    regex.lastIndex = 0
                    if (regex.test(mText.data)) {
                        matchLog.push({
                            prompt: mText.prompt,
                            source: mText.source,
                            activated: source,
                        })
                        return true
                    }
                }
            }
            return false
        }

        mList = mList.map((m) => {
            return {
                source: m.source,
                prompt: lower(m.prompt).replace(/\{\{\/\/(.+?)\}\}/g, '').replace(/\{\{comment:(.+?)\}\}/g, ''),
                data: lower(m.data).replace(/\{\{\/\/(.+?)\}\}/g, '').replace(/\{\{comment:(.+?)\}\}/g, ''),
            }
        })

        const allMode = arg.all ?? false
        let allModeMatched = true

        for (const m of mList) {
            let mText = m.data
            if (arg.fullWordMatching) {
                const splited = mText.split(' ')
                for (const key of arg.keys) {
                    if (splited.includes(lower(key))) {
                        matchLog.push({
                            prompt: m.prompt,
                            source: m.source,
                            activated: key,
                        })
                        if (!allMode) {
                            return true
                        }
                    }
                    else if (allMode) {
                        allModeMatched = false
                    }
                }
            }
            else {
                mText = mText.replace(/ /g, '')
                for (const key of arg.keys) {
                    const realKey = lower(key).replace(/ /g, '')
                    if (mText.includes(realKey)) {
                        matchLog.push({
                            prompt: m.prompt,
                            source: m.source,
                            activated: key,
                        })
                        if (!allMode) {
                            return true
                        }
                    }
                    else if (allMode) {
                        allModeMatched = false
                    }
                }
            }
        }
        if (allMode && allModeMatched) {
            return true
        }
        return false
    }

    let matching = true
    const actives: ActiveLore[] = []
    const activatedIndexes: number[] = []
    const disabledUIPrompts: string[] = []
    while (matching) {
        matching = false
        for (let i = 0; i < fullLore.length; i++) {
            if (activatedIndexes.includes(i)) {
                continue
            }
            if (!fullLore[i].alwaysActive && !fullLore[i].key) {
                continue
            }
            let activated = true
            let pos = ''
            let inject: LorebookInject | null = null
            let depth = 0
            let scanDepth = loreDepth
            const order = fullLore[i].insertorder
            let priority = fullLore[i].insertorder
            let forceState: string = 'none'
            let role: 'system' | 'user' | 'assistant' = 'system'
            const searchQueries: {
                keys: string[]
                negative: boolean
                all?: boolean
            }[] = []
            let fullWordMatching = fullWordMatchingSetting
            let dontSearchWhenRecursive = false
            let keepActivateAfterMatch = false
            let dontActivateAfterMatch = false

            if (fullLore[i].mode === 'child') {
                activated = false
                for (let j = 0; j < i; j++) {
                    if (fullLore[j].id === fullLore[i].id) {
                        if (!activatedIndexes.includes(j)) {
                            fullLore[i].comment = fullLore[j].comment
                            fullLore[i].content = fullLore[j].content
                            fullLore[i].alwaysActive = true
                            activated = true
                        }
                        break
                    }
                }
            }
            let itemRecursive: 'global' | true | false = 'global'
            const content = CCardLib.decorator.parse(fullLore[i].content, (name, arg) => {
                switch (name) {
                    case 'end': {
                        pos = 'depth'
                        depth = 0
                        return
                    }
                    case 'activate_only_after': {
                        const int = parseInt(arg[0])
                        if (Number.isNaN(int)) {
                            return false
                        }
                        if (chatLength < int) {
                            activated = false
                        }
                        return
                    }
                    case 'activate_only_every': {
                        const int = parseInt(arg[0])
                        if (Number.isNaN(int)) {
                            return false
                        }
                        if (chatLength % int !== 0) {
                            activated = false
                        }
                        return
                    }
                    case 'keep_activate_after_match': {
                        const vara = ctx.getChatVar('__internal_ka_' + (fullLore[i].id ?? pickHashRand(5555, fullLore[i].content).toString()))
                        if (vara === 'true') {
                            forceState = 'activate'
                        }
                        else {
                            keepActivateAfterMatch = true
                        }
                        return false
                    }
                    case 'dont_activate_after_match': {
                        const vara = ctx.getChatVar('__internal_da_' + (fullLore[i].id ?? pickHashRand(5555, fullLore[i].content).toString()))
                        if (vara === 'true') {
                            forceState = 'deactivate'
                        }
                        else {
                            dontActivateAfterMatch = true
                        }
                        return false
                    }
                    case 'depth':
                    case 'reverse_depth': {
                        const int = parseInt(arg[0])
                        if (Number.isNaN(int)) {
                            return false
                        }
                        depth = int
                        pos = name === 'depth' ? 'depth' : 'reverse_depth'
                        return
                    }
                    case 'instruct_depth':
                    case 'reverse_instruct_depth':
                    case 'instruct_scan_depth': {
                        //the instruct mode does not exists in risu
                        return false
                    }
                    case 'role': {
                        if (arg[0] === 'user' || arg[0] === 'assistant' || arg[0] === 'system') {
                            role = arg[0]
                            return
                        }
                        return false
                    }
                    case 'scan_depth': {
                        scanDepth = parseInt(arg[0])
                        return
                    }
                    case 'is_greeting': {
                        const int = parseInt(arg[0])
                        if (Number.isNaN(int)) {
                            return false
                        }
                        if (((chat.fmIndex ?? -1) + 1) !== int) {
                            activated = false
                        }
                        return
                    }
                    case 'position': {
                        if (arg[0].startsWith('pt_') || ["after_desc", "before_desc", "personality", "scenario"].includes(arg[0])) {
                            pos = arg[0]
                            return
                        }
                        return false
                    }
                    case 'inject_lore': {
                        inject ??= {
                            operation: 'append',
                            location: '',
                            param: '',
                            lore: true,
                        }
                        inject.location = arg.join(' ')
                        inject.lore = true
                        return
                    }
                    case 'inject_at': {
                        inject ??= {
                            operation: 'append',
                            location: '',
                            param: '',
                            lore: false,
                        }
                        inject.location = arg.join(' ')
                        inject.lore = false
                        return
                    }
                    case 'inject_replace': {
                        inject ??= {
                            operation: 'replace',
                            location: '',
                            param: '',
                            lore: false,
                        }
                        inject.operation = 'replace'
                        inject.param = arg.join(' ')
                        return
                    }
                    case 'inject_prepend': {
                        inject ??= {
                            operation: 'prepend',
                            location: '',
                            param: '',
                            lore: false,
                        }
                        inject.operation = 'prepend'
                        inject.param = arg.join(' ')
                        return
                    }
                    case 'ignore_on_max_context': {
                        priority = -1000
                        return
                    }
                    case 'additional_keys': {
                        searchQueries.push({
                            keys: arg,
                            negative: false,
                        })
                        return
                    }
                    case 'exclude_keys': {
                        searchQueries.push({
                            keys: arg,
                            negative: true,
                        })
                        return
                    }
                    case 'exclude_keys_all': {
                        searchQueries.push({
                            keys: arg,
                            negative: true,
                            all: true,
                        })
                        return
                    }
                    case 'match_full_word': {
                        fullWordMatching = true
                        return
                    }
                    case 'match_partial_word': {
                        fullWordMatching = false
                        return
                    }
                    case 'is_user_icon': {
                        //TODO
                        return false
                    }
                    case 'activate': {
                        forceState = 'activate'
                        return
                    }
                    case 'dont_activate': {
                        forceState = 'deactivate'
                        return
                    }
                    case 'disable_ui_prompt': {
                        if (['post_history_instructions', 'system_prompt'].includes(arg[0])) {
                            disabledUIPrompts.push(arg[0])
                            return
                        }
                        return false
                    }
                    case 'probability': {
                        if (ctx.random.random() * 100 > parseInt(arg[0])) {
                            activated = false
                        }
                        return
                    }
                    case 'priority': {
                        priority = parseInt(arg[0])
                        return
                    }
                    //We can already do it with search depth, but its more readable and performant this way
                    case 'unrecursive': {
                        itemRecursive = false
                        return
                    }
                    case 'recursive': {
                        itemRecursive = true
                        return
                    }
                    case 'no_recursive_search': {
                        dontSearchWhenRecursive = true
                        return
                    }
                    default: {
                        return false
                    }
                }
            })

            if (!activated || forceState !== 'none' || fullLore[i].alwaysActive) {
                //if the lore is not activated or force activated, skip the search
            }
            else {
                searchQueries.push({
                    keys: fullLore[i].key.split(','),
                    negative: false,
                })

                if (fullLore[i].secondkey && fullLore[i].selective) {
                    searchQueries.push({
                        keys: fullLore[i].secondkey.split(','),
                        negative: false,
                    })
                }

                for (const query of searchQueries) {
                    const result = searchMatch(currentChat, {
                        keys: query.keys,
                        searchDepth: scanDepth,
                        regex: fullLore[i].useRegex,
                        fullWordMatching: fullWordMatching,
                        all: query.all,
                        dontSearchWhenRecursive: dontSearchWhenRecursive,
                    })
                    if (query.negative) {
                        if (result) {
                            activated = false
                            break
                        }
                    }
                    else {
                        if (!result) {
                            activated = false
                            break
                        }
                    }
                }
            }

            if (forceState === 'activate') {
                activated = true
            }
            else if (forceState === 'deactivate') {
                activated = false
            }

            if (activated) {
                actives.push({
                    depth: depth,
                    pos: pos,
                    prompt: content,
                    role: role,
                    order: order,
                    // 원본: CBS 로 해석한 글을 토큰 수로 센다(runVar 는 거짓이라 setvar 같은 부수 효과가 없다)
                    tokens: await ctx.tokenize(ctx.parseCbs(content, { chara: char })),
                    priority: priority,
                    source: fullLore[i].comment || `lorebook ${i}`,
                    inject: inject ?? null,
                })
                activatedIndexes.push(i)

                if (keepActivateAfterMatch) {
                    ctx.setChatVar('__internal_ka_' + (fullLore[i].id ?? pickHashRand(5555, fullLore[i].content).toString()), 'true')
                }
                if (dontActivateAfterMatch) {
                    ctx.setChatVar('__internal_da_' + (fullLore[i].id ?? pickHashRand(5555, fullLore[i].content).toString()), 'true')
                }

                let recursive = recursiveScanning
                if (itemRecursive !== 'global') {
                    recursive = itemRecursive
                }

                if (recursive) {
                    matching = true
                    recursivePrompt.push({
                        prompt: content,
                        data: content,
                        source: fullLore[i].comment || `lorebook ${i}`,
                    })
                }
            }
        }
    }

    const activesSorted = actives.sort((a, b) => {
        return b.priority - a.priority
    })

    let usedTokens = 0

    const activesFiltered = activesSorted.filter((act) => {
        if (usedTokens + act.tokens <= loreToken) {
            usedTokens += act.tokens
            return true
        }
        return false
    })

    let activesResorted = activesFiltered.sort((a, b) => {
        return b.order - a.order
    })

    const loreinjectionLores = activesResorted.filter((act) => {
        return act?.inject?.lore
    })

    activesResorted = activesResorted.filter((act) => {
        return !act?.inject?.lore
    })

    //I know this will make token count wrong, but performance is more important here

    for (const lore of loreinjectionLores) {
        const injectInfo = lore.inject as LorebookInject
        const foundLoreIndex = activesResorted.findIndex((l) => {
            return l.source === injectInfo.location
        })
        if (foundLoreIndex !== -1) {
            const foundLore = activesResorted[foundLoreIndex]
            switch (injectInfo.operation) {
                case 'append': {
                    foundLore.prompt += ' ' + lore.prompt
                    break
                }
                case 'prepend': {
                    foundLore.prompt = lore.prompt + ' ' + foundLore.prompt
                    break
                }
                case 'replace': {
                    foundLore.prompt = foundLore.prompt.replace(injectInfo.param, lore.prompt)
                    break
                }
            }
        }
    }

    return {
        actives: activesResorted.reverse(),
        matchLog: matchLog,
    }
}
