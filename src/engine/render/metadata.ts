import { localeLowerCase } from '../../shared/locale'
import type { RenderContext } from './types'

// 원본: reference/src/ts/globalApi.svelte.ts:2541-2547 (aiWatermarkingLawApplies 는 늘 false)
function aiWatermarkingLawApplies(): boolean {
    return false
}

// 원본: reference/src/ts/parser/parser.svelte.ts:858-865
const metaCodes = [
    '\u{200B}', //zero width space
    '\u{200C}', //zero width non-joiner
    '\u{200D}', //zero width joiner
    '\u{FEFF}', //zero width no-break space
    '\u{2060}', //word joiner
    '\u{180E}', //mongolian vowel separator
]

export interface MetadataEncoder {
    // 원본: reference/src/ts/parser/parser.svelte.ts:917-931
    addMetadataToElement(ctx: Pick<RenderContext, 'logger' | 'clientInfo'>, data: string, modelShortName: string): string
}

// 원본: reference/src/ts/parser/parser.svelte.ts:867-931 (모듈 전역 encodedMetadataCache 는 이 객체 안에 둔다)
export function createMetadataEncoder(): MetadataEncoder {
    const encodedMetadataCache = new Map<string, string>()

    // 원본: reference/src/ts/parser/parser.svelte.ts:869-915
    function encodeMetadata(ctx: Pick<RenderContext, 'clientInfo'>, modelShortName: string){
        const metadata = '{' + [
            'risuai',
            localeLowerCase(modelShortName, ctx.clientInfo.language).replace(/[^a-z]/g, ''),
        ].join('|') + '}'

        const cached = encodedMetadataCache.get(metadata)
        if(cached !== undefined){
            return cached
        }

        let encodedMetaCode = ''
        for(let i=0;i<metadata.length;i++){
            let byte = (metadata.charCodeAt(i) - 97).toString(6).padStart(2,'0')
            for(let j=0;j<byte.length;j++){
                switch(byte.charAt(j)){
                    case '0':{
                        encodedMetaCode += metaCodes[0]
                        break
                    }
                    case '1':{
                        encodedMetaCode += metaCodes[1]
                        break
                    }
                    case '2':{
                        encodedMetaCode += metaCodes[2]
                        break
                    }
                    case '3':{
                        encodedMetaCode += metaCodes[3]
                        break
                    }
                    case '4':{
                        encodedMetaCode += metaCodes[4]
                        break
                    }
                    case '5':{
                        encodedMetaCode += metaCodes[5]
                        break
                    }
                }
            }
        }

        encodedMetadataCache.set(metadata, encodedMetaCode)
        return encodedMetaCode
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:917-931
    function addMetadataToElement(ctx: Pick<RenderContext, 'logger' | 'clientInfo'>, data: string, modelShortName: string): string {
        if(!aiWatermarkingLawApplies()){
            return data
        }

        const encodedMetaCode = encodeMetadata(ctx, modelShortName)
        ctx.logger.info('Encoded metadata:', encodedMetaCode.length, 'characters')
        ctx.logger.info('This requires at least', Math.ceil(encodedMetaCode.length / 32), '<p> tags to store')

        let d =  data.replace(/\<p\>/g, (v) => {
            return '<p>' + encodedMetaCode
        })

        return d + encodedMetaCode
    }

    return { addMetadataToElement }
}
