// 비공개 영역 문자(U+E9B0 등)는 u{...} 꼴로 적고, 문자 클래스 안에 쓰는 정규식에는 u 플래그를 붙인다(BMP 문자라 결과는 원본과 같다).
import markdownit from 'markdown-it'
import katex from 'katex'
import { risuUnescape } from '../../shared/risuEscape'
import type { RenderContext } from './types'

// 원본: reference/src/ts/parser/parser.svelte.ts:24-30
const markdownItOptions = {
    html: true,
    breaks: true,
    linkify: false,
    typographer: true,
    quotes: '\u{E9b0}\u{E9b1}\u{E9b2}\u{E9b3}', //placeholder characters to convert to real quotes
}

// 원본: reference/src/ts/parser/parser.svelte.ts:32-44 (모듈 전역 md, mdHighlight 는 만드는 함수가 돌려주는 객체로)
export function createMarkdownEngines(): { md: markdownit; mdHighlight: markdownit } {
    const md = markdownit(markdownItOptions)
    const mdHighlight = markdownit({
        highlight: function (str: string, lang: string) {
            if(lang){
                return `<pre-hljs-placeholder lang="${lang}">`+ str +'</pre-hljs-placeholder>';
            }
            return ''
        },
        ...markdownItOptions
    })

    md.disable(['code'])
    mdHighlight.disable(['code'])
    return { md, mdHighlight }
}

// 원본: reference/src/ts/parser/parser.svelte.ts:156-208
export function renderMarkdown(ctx: Pick<RenderContext,'settings'|'logger'>, md: markdownit, data: string): string {
    const settings = ctx.settings
    let quotes = ['“', '”', '‘', '’']
    if(settings?.customQuotes){
        quotes = settings.customQuotesData ?? quotes
    }
    data = data.replace(/\$\$(.*?)\$\$/gs, (
        match:string,
        content:string,
    ) => {

        try {
            content = content
                .replace(/\u{E9B8}/gu, '{')
                .replace(/\u{E9B9}/gu, '}')
                .replace(/\u{E9BA}/gu, '(')
                .replace(/\u{E9BB}/gu, ')')
            const rendered = katex.renderToString(content, {
                displayMode: false,
                throwOnError: true,
                output: 'mathml'
            })
            return rendered
        } catch (error) {
            ctx.logger.error('KaTeX render error:', error)
            return match
        }
    })
    let text = risuUnescape(md.render(data.replace(/“|”/g, '"').replace(/‘|’/g, "'")))

    if(settings?.unformatQuotes){
        text = text.replace(/\u{E9B0}/gu, quotes[0]).replace(/\u{E9B1}/gu, quotes[1])
        text = text.replace(/\u{E9B2}/gu, quotes[2]).replace(/\u{E9B3}/gu, quotes[3])
    }
    else if(settings?.blockquoteStyling){
        text = text.replace(/\u{E9B0}(.+?)\u{E9B1}/gum, (full, content) => {
            content = content.replace(/\u{E9B2}/gu, '<mark risu-mark="quote1">' + quotes[2]).replace(/\u{E9B3}/gu, quotes[3] + '</mark>')
            return `<br><br><mark risu-mark="blockquote2">${quotes[0]}${content}${quotes[1]}</mark><br><br>`
        }).replace(/\u{E9B2}(.+?)\u{E9B3}/gum, (full, content) => {
            return `<br><br><mark risu-mark="blockquote1">${quotes[2]}${content}${quotes[3]}</mark><br><br>`
        })

        //clean up any unmatched quote marks
        text = text.replace(/\u{E9B0}/gu,  quotes[0]).replace(/\u{E9B1}/gu, quotes[1])
        text = text.replace(/\u{E9B2}/gu, quotes[2]).replace(/\u{E9B3}/gu, quotes[3])

    }
    else{
        text = text.replace(/\u{E9B0}/gu, '<mark risu-mark="quote2">' + quotes[0]).replace(/\u{E9B1}/gu, quotes[1] + '</mark>')
        text = text.replace(/\u{E9B2}/gu, '<mark risu-mark="quote1">' + quotes[2]).replace(/\u{E9B3}/gu, quotes[3] + '</mark>')
    }

    return text
}
