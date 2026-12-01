import css, { type CssAtRuleAST } from '@adobe/css-tools'
import cssSelectorParser from 'postcss-selector-parser'
import { BrowserBuffer } from '../../shared/browserBuffer'
import type { RisuChatParser } from '../contracts/cbs'
import type { RenderSettings } from './types'

// 원본: reference/src/ts/parser/parser.svelte.ts:957-962
// replaceAll 은 g 플래그 정규식의 lastIndex 를 0 으로 되돌려 쓰므로 공유해도 결과가 같다. 호출마다 새로 만들어 공유 상태를 없앤다.
export function encodeStyle(txt: string): string {
    const styleRegex = /\<style\>(.+?)\<\/style\>/gms
    return txt.replaceAll(styleRegex, (f, c1) => {
        return "<risu-style>" + BrowserBuffer.from(c1).toString('hex') + "</risu-style>"
    })
}

// 원본: reference/src/ts/parser/parser.svelte.ts:964-997
function decodeStyleRule(rule: CssAtRuleAST): CssAtRuleAST {
    if(rule.type === 'rule'){
        if(rule.selectors){
            for(let i=0;i<rule.selectors.length;i++){
                let slt:string = rule.selectors[i]
                if(slt){

                    const parser = cssSelectorParser((root) => {
                        root.walkClasses((classes) => {
                            if(classes.type === 'class' && !classes.value.startsWith('x-risu-')){
                                classes.value = 'x-risu-' + classes.value
                            }
                        })
                    })

                    slt = parser.processSync(slt)

                    rule.selectors[i] = ".chattext " + slt
                }
            }
        }
    }
    if(rule.type === 'media' || rule.type === 'supports' || rule.type === 'document' || rule.type === 'host' || rule.type === 'container' ){
        for(let i=0;i<rule.rules.length;i++){
            rule.rules[i] = decodeStyleRule(rule.rules[i])
        }
    }
    if(rule.type === 'import'){
       if(rule.import.startsWith('data:')){
            rule.import = 'data:,'
       }
    }
    return rule
}

// 원본: reference/src/ts/parser/parser.svelte.ts:999-1029
// <risu-style> 한 개의 본문을 범위가 좁혀진 CSS 로 푼다. CSS 파싱 오류면 fallback 이 그 자리를 대신할 글이다.
export function decodeStyleContent(
    ctx: { parseCbs: RisuChatParser; settings: Pick<RenderSettings, 'returnCSSError'> },
    hexText: string
): { css?: string; fallback?: string } {
    try {
        let text = BrowserBuffer.from(hexText, 'hex').toString('utf-8')
        text = ctx.parseCbs(text)
        const ast = css.parse(text)
        const rules = ast?.stylesheet?.rules
        if(rules){
            for(let i=0;i<rules.length;i++){
                rules[i] = decodeStyleRule(rules[i])
            }
            ast.stylesheet.rules = rules
        }
        return {
            css: css.stringify(ast, {
                indent: '',
                compress: true,
            })
        }
    } catch (error) {
        if(ctx.settings?.returnCSSError){
            return { fallback: `CSS ERROR: ${error}` }
        }
        return { fallback: "" }
    }
}
