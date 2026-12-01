// 원본: reference/src/ts/util.ts:982-987
export const isKnownUri = (uri:string) => {
    return uri.startsWith('http://')
            || uri.startsWith('https://')
            || uri.startsWith('ccdefault:')
            || uri.startsWith('embeded://')
}

// 원본: reference/src/ts/util.ts:989-1008
export function parseKeyValue(template:string){
    try {
        if(!template){
            return []
        }

        const keyValue:[string, string][] = []

        for(const line of template.split('\n')){
            const [key, value] = line.split('=')
            if(key && value){
                keyValue.push([key, value])
            }
        }

        return keyValue
    } catch {
        return []
    }
}

// 원본: reference/src/ts/util.ts:1010-1015
export type sidebarToggleGroup = {
    key?:string,
    value?:string,
    type:'group',
    children:sidebarToggle[]
}

// 원본: reference/src/ts/util.ts:1017-1021
export type sidebarToggleGroupEnd = {
    key?:string,
    value?:string,
    type:'groupEnd',
}

// 원본: reference/src/ts/util.ts:1023-1047
export type sidebarToggle =
    | sidebarToggleGroup
    | sidebarToggleGroupEnd
    | {
        key?:string,
        value?:string,
        type:'caption',
    }
    | {
        key?:string,
        value?:string,
        type:'divider',
    }
    | {
        key:string,
        value:string,
        type:'select',
        options:string[]
    }
    | {
        key:string,
        value:string,
        type:'text'|'textarea'|undefined,
        options?:string[]
    }

// 원본: reference/src/ts/util.ts:1049-1089
export function parseToggleSyntax(template:string){
    try {
        if(!template){
            return []
        }

        const keyValue:sidebarToggle[] = []

        const splited = template.split('\n')

        for(const line of splited){
            const [key, value, type, option] = line.split('=')
            if(type === 'group' || type === 'groupEnd' || type === 'divider'){
                keyValue.push({
                    key,
                    value,
                    type,
                    children: []
                } as sidebarToggle)
            } else if(type === 'caption' && value){
                keyValue.push({
                    key,
                    value,
                    type
                })
            } else if((key && value)){
                keyValue.push({
                    key,
                    value,
                    type: type === 'select' || type === 'text' || type === 'textarea' ? type : undefined,
                    options: option?.split(',') ?? []
                } as sidebarToggle)
            }
        }

        return keyValue
    } catch (error) {
        return []
    }
}
