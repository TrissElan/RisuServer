import hljs from 'highlight.js/lib/core'

// 원본: reference/src/ts/parser/parser.svelte.ts:226 (언어 모듈의 모양)
type LanguageModule = { default: Parameters<typeof hljs.registerLanguage>[1] }

// 실제 언어 이름 -> 불러오는 함수. 필요할 때만 불러온다.
// 원본: reference/src/ts/parser/parser.svelte.ts:229-376 (원본도 필요한 언어만 import 한다)
const loaders: Record<string, () => Promise<LanguageModule>> = {
    bash: () => import('highlight.js/lib/languages/bash'),
    cpp: () => import('highlight.js/lib/languages/cpp'),
    csharp: () => import('highlight.js/lib/languages/csharp'),
    css: () => import('highlight.js/lib/languages/css'),
    dart: () => import('highlight.js/lib/languages/dart'),
    xml: () => import('highlight.js/lib/languages/xml'),
    java: () => import('highlight.js/lib/languages/java'),
    javascript: () => import('highlight.js/lib/languages/javascript'),
    json: () => import('highlight.js/lib/languages/json'),
    lua: () => import('highlight.js/lib/languages/lua'),
    markdown: () => import('highlight.js/lib/languages/markdown'),
    python: () => import('highlight.js/lib/languages/python'),
    rust: () => import('highlight.js/lib/languages/rust'),
    shell: () => import('highlight.js/lib/languages/shell'),
    typescript: () => import('highlight.js/lib/languages/typescript'),
    plaintext: () => import('highlight.js/lib/languages/plaintext'),
    yaml: () => import('highlight.js/lib/languages/yaml'),
}

// 원본: reference/src/ts/parser/parser.svelte.ts:229-386 (들어온 lang -> 실제 언어와 확장자. 대소문자 그대로 비교한다)
function resolveLanguage(lang: string): { language: string; fileExt: string } {
    switch(lang){
        case 'bash': return { language: 'bash', fileExt: 'sh' }
        case 'c':
        case 'cpp': return { language: 'cpp', fileExt: lang }
        case 'cs':
        case 'csharp': return { language: 'csharp', fileExt: 'cs' }
        case 'css': return { language: 'css', fileExt: 'css' }
        case 'dart': return { language: 'dart', fileExt: 'dart' }
        case 'html':
        case 'svg':
        case 'xml': return { language: 'xml', fileExt: lang }
        case 'java': return { language: 'java', fileExt: 'java' }
        case 'js':
        case 'jsx':
        case 'javascript': return { language: 'javascript', fileExt: 'js' }
        case 'json': return { language: 'json', fileExt: 'json' }
        case 'lua': return { language: 'lua', fileExt: 'lua' }
        case 'markdown':
        case 'md': return { language: 'markdown', fileExt: 'md' }
        case 'py':
        case 'python': return { language: 'python', fileExt: 'py' }
        case 'rust': return { language: 'rust', fileExt: 'rs' }
        case 'shell': return { language: 'shell', fileExt: 'sh' }
        case 'ts':
        case 'tsx':
        case 'typescript': return { language: 'typescript', fileExt: 'ts' }
        case 'txt':
        case 'vtt': return { language: 'plaintext', fileExt: lang }
        case 'yaml': return { language: 'yaml', fileExt: 'yml' }
        case 'risuerror': return { language: 'error', fileExt: 'error' }
        default: return { language: 'none', fileExt: 'none' }
    }
}

export interface CodeHighlighter {
    // 원본: reference/src/ts/parser/parser.svelte.ts:212-408
    highlightPlaceholders(rendered: string, errorTitle: string, escapeHtml: (s: string) => string): Promise<string>
}

// 원본: reference/src/ts/parser/parser.svelte.ts:210-410 (모듈 전역 hljs 는 이 객체 안의 인스턴스로 둔다)
export function createCodeHighlighter(): CodeHighlighter {
    const hl = hljs.newInstance()

    // 원본: reference/src/ts/parser/parser.svelte.ts:212-408
    async function highlightPlaceholders(rendered: string, errorTitle: string, escapeHtml: (s: string) => string): Promise<string> {
        const placeholders = rendered.match(/<pre-hljs-placeholder lang="(.+?)">(.+?)<\/pre-hljs-placeholder>/gms)
        if (!placeholders){
            return rendered
        }

        for (const placeholder of placeholders){
            try {
                const lang = placeholder.match(/lang="(.+?)"/)?.[1]
                const code = placeholder.match(/<pre-hljs-placeholder lang=".+?">(.+?)<\/pre-hljs-placeholder>/ms)?.[1]
                if (!lang || !code){
                    continue
                }
                const { language, fileExt } = resolveLanguage(lang)
                const loader = loaders[language]
                if(loader && !hl.getLanguage(language)){
                    const languageModule = await loader()
                    hl.registerLanguage(language, languageModule.default)
                }
                // 치환 문자열 안의 `$&`, `$1` 같은 패턴이 해석되는 것도 원본 동작이다(고치지 않는다).
                if(language === 'none'){
                    rendered = rendered.replace(placeholder, `<pre><code>${escapeHtml(code)}</code></pre>`)
                }
                else if(language === 'error'){
                    rendered = rendered.replace(placeholder, `<div class="risu-error"><h1>${errorTitle}</h1>${escapeHtml(code)}</div>`)
                }
                else{
                    const highlighted = hl.highlight(code, {
                        language: language,
                        ignoreIllegals: true
                    }).value
                    rendered = rendered.replace(placeholder, `<pre class="hljs" x-hl-lang="${fileExt}"><code>${highlighted}</code></pre>`)
                }
            } catch (error) {
                // 원본처럼 조용히 넘긴다
            }
        }

        return rendered
    }

    return { highlightPlaceholders }
}
