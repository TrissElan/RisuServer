import type { Database } from '../../domain/database'
import { jsonOutputTrimmer } from '../../shared/text'
import type { RisuChatParser } from '../contracts/cbs'

// JSON 스키마 변환이 읽는 설정과 CBS 해석기.
// 원본: getDatabase() 의 strictJsonSchema, jsonSchema / risuChatParser
export interface JsonSchemaContext {
    chatParser: RisuChatParser
    db: Pick<Database, 'strictJsonSchema' | 'jsonSchema'>
}

// 원본: reference/src/ts/process/templates/jsonSchema.ts:5-122
// chatParser 는 원본의 risuChatParser (CBS 해석)에 해당한다.
export function convertInterfaceToSchema(chatParser:RisuChatParser, int:string){
    if(!int.startsWith('interface ') && !int.startsWith('export interface ')){
        return JSON.parse(int)
    }

    int = chatParser(int)

    type SchemaProp = {
        "type": "array"|"string"|"number"|"boolean",
        "items"?:SchemaProp
        "enum"?:string[]
        "const"?:string
    }

    const lines = int.split('\n')
    let schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "additionalProperties": false,
        "properties": {} as {[key:string]:SchemaProp},
        "required": [] as string[],
    }
    for(let i = 1; i < lines.length; i++){
        let content = lines[i].trim()
        if(content === '{'){
            continue
        }
        if(content === '}'){
            continue
        }
        if(content === ''){
            continue
        }

        let placeHolders:string[] = []

        content = content
            .replace(/\\"/gu, '\uE9B4a')
            .replace(/\\'/gu, '\uE9B4b')
            .replace(/"(.+?)"/gu, function(match, p1){
                placeHolders.push(match)
                return `\uE9B4d${placeHolders.length - 1}`
            })
            .replace(/'(.+?)'/gu, function(match, p1){
                placeHolders.push(`"${p1}"`)
                return `\uE9B4d${placeHolders.length - 1}`
            })

            .split('//')[0].trim() //remove comments

            .replace(/((number)|(string)|(boolean))\[\]/gu, 'Array<$1>')

        if(content.endsWith(',') || content.endsWith(';')){
            content = content.slice(0, -1)
        }

        let spData = content.replace(/ /g, '').split(':')

        if(spData.length !== 2){
            throw "SyntaxError Found"
        }

        let [property,typeData] = spData

        switch(typeData){
            case 'string':
            case 'number':
            case 'boolean':{
                schema.properties[property] = {
                    type: typeData
                }
                break
            }
            case 'Array<string>':
            case 'Array<number>':
            case 'Array<boolean>':{
                const ogType = typeData.slice(6,-1)

                schema.properties[property] = {
                    type: 'array',
                    items: {
                        type: ogType as 'string'|'number'|'boolean'
                    }
                }
                break
            }
            default:{
                const types = typeData.split("|")
                const strings:string[] = []
                for(const t of types){
                    if(!t.startsWith('\uE9B4d')){
                        throw "Unsupported Type Detected"
                    }
                    const textIndex = t.replace('\uE9B4d','')
                    const text = placeHolders[parseInt(textIndex)]
                    const textParsed = JSON.parse(text.replace(/\uE9B4a/gu, '\\"').replace(/\uE9B4b/gu, "\\'"))
                    strings.push(textParsed)
                }
                if(strings.length === 1){
                    schema.properties[property] = {
                        type: 'string',
                        const: strings[0]
                    }
                }
                else{
                    schema.properties[property] = {
                        type: 'string',
                        enum: strings
                    }
                }
            }
        }

        schema.required.push(property)

    }
    return schema
}

// 원본: reference/src/ts/process/templates/jsonSchema.ts:124-131
export function getOpenAIJSONSchema(ctx:JsonSchemaContext, schema?:string){
    const db = ctx.db
    return {
        "name": "format",
        "strict": db.strictJsonSchema,
        "schema": convertInterfaceToSchema(ctx.chatParser, schema ?? db.jsonSchema)
    }
}

// 원본: reference/src/ts/process/templates/jsonSchema.ts:133-151
export function getGeneralJSONSchema(ctx:JsonSchemaContext, schema?:string, excludes:string[] = []){
    const db = ctx.db

    function process(data:any){
        const keys = Object.keys(data)
        for(const key of keys){
            if(excludes.includes(key)){
                delete data[key]
            }
            if(typeof data[key] === 'object'){
                data[key] = process(data[key])
            }
        }
        return data
    }

    const d = convertInterfaceToSchema(ctx.chatParser, schema ?? db.jsonSchema)
    return process(d)
}

// 원본: reference/src/ts/process/templates/jsonSchema.ts:153-191
// 원본의 중첩 키 처리는 바깥 함수 extractJSON 을 객체로 다시 불러 data.trim() 에서 실패하고,
// 바깥의 catch 가 그 객체를 그대로 돌려준다. 그래서 반환 타입이 문자열이 아닐 수 있다(원본 동작).
export function extractJSON(ctx:{chatParser:RisuChatParser}, data:string, format:string):any{
    const extract = (data:any, format:string) => {
        try {
            if(data === undefined || data === null){
                return ''
            }

            const fp = format.split('.')
            const current = data[fp[0]]

            if(current === undefined){
                return ''
            }
            else if(fp.length === 1){
                return `${current ?? ''}`
            }
            else if(typeof current === 'object'){
                return extractJSON(ctx, current, fp.slice(1).join('.'))
            }
            else if(Array.isArray(current)){
                const index = parseInt(fp[1])
                return extractJSON(ctx, current[index], fp.slice(1).join('.'))
            }
            else{
                return `${current ?? ''}`
            }
        } catch (error) {
            return ''
        }
    }
    try {
        format = ctx.chatParser(format)
        data = data.trim()
        if(data.startsWith('{')){
            return extract(JSON.parse(jsonOutputTrimmer(data)), format)
        }
    } catch (error) {}
    return data
}
