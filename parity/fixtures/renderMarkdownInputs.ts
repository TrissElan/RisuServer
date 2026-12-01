// 본문 렌더 교차 확인 입력. 모두 직접 지은 글이다(example 파일의 글을 옮기지 않는다). 캐릭터 인자는 쓰지 않는다.
// 원본: reference/src/ts/parser/parser.svelte.ts (ParseMarkdown, trimMarkdown, parseMarkdownSafe, postTranslationParse)

export type Case = [name: string, input: string]

// 마크다운 전반
export const markdownBasics: Case[] = [
  ['제목', '# 제목 하나\n\n## 제목 둘\n\n###### 제목 여섯\n\n본문'],
  ['강조', '**굵게** 와 *기울임* 과 ***둘 다*** 와 ~~취소선~~ 와 `인라인 코드`'],
  ['목록', '- 하나\n- 둘\n  - 둘의 하위\n- 셋\n\n1. 첫째\n2. 둘째\n3. 셋째'],
  ['인용', '> 인용 첫 줄\n> 인용 둘째 줄\n>\n> > 중첩 인용\n\n인용 밖'],
  ['표', '| 이름 | 값 |\n|---|---:|\n| 가 | 1 |\n| 나 | 22 |\n'],
  ['링크', '[링크](https://example.com/a?b=1&c=2) 와 <https://example.com> 와 https://example.org/plain'],
  ['줄바꿈', '첫 줄\n둘째 줄\n\n새 문단\n셋째 줄  \n두 칸 공백 줄바꿈'],
  ['들여쓴 코드', '문단\n\n    들여쓴 코드 한 줄\n    들여쓴 코드 둘째 줄\n\n다시 문단'],
  ['typographer 대시', '가 -- 나 --- 다 -- 라'],
  ['typographer 말줄임', '잠시만... 기다려.... 정말?.....'],
  ['typographer 저작권', '(c) (C) (r) (R) (tm) (TM) (p) (P) +-5'],
  ['수평선', '위\n\n---\n\n아래\n\n***\n\n끝'],
  ['이스케이프', '\\*별표\\* \\# 샵 \\[대괄호\\] &amp; &lt;tag&gt; &copy; &#169;'],
  ['빈 입력', ''],
  ['공백만', '   \n\n  '],
  ['한 글자', 'a'],
]

// HTML 혼합
export const htmlMixed: Case[] = [
  ['div 와 span', '<div class="box">안 <span style="color:red">빨강</span> 밖</div>\n\n문단'],
  ['details', '<details><summary>펼치기</summary>\n\n숨은 **내용**\n\n</details>'],
  ['ruby', '<ruby>漢字<rt>한자</rt></ruby> 와 <ruby>日<rp>(</rp><rt>ひ</rt><rp>)</rp></ruby>'],
  ['img', '<img src="https://example.com/a.png" alt="그림" width="10">\n\n![마크다운 그림](https://example.com/b.png "제목")'],
  ['audio', '<audio controls src="https://example.com/a.mp3"></audio>\n\n<audio controls><source src="https://example.com/b.ogg" type="audio/ogg"></audio>'],
  ['video', '<video controls src="https://example.com/a.mp4" poster="https://example.com/p.png"></video>'],
  ['iframe', '<iframe src="https://example.com/frame" width="300" height="200" allowfullscreen frameborder="0"></iframe>'],
  ['중첩 표 html', '<table><tr><td>가</td><td><b>나</b></td></tr></table>\n\n뒤 문단'],
  ['button 과 form', '<button risu-btn="x">누름</button><input type="text" value="a"><form action="/x"><input name="n"></form>'],
  ['x-em 과 risu 속성', '<x-em>강조</x-em> <span risu-trigger="t" risu-mark="m" risu-id="i">버튼</span>'],
  ['닫히지 않은 태그', '<div><span>닫히지 않음\n\n다음 문단 <b>굵게'],
  ['주석', '앞 <!-- 숨은 주석 --> 뒤\n\n<!-- 여러 줄\n주석 -->끝'],
]

// style 태그와 style 속성
export const styles: Case[] = [
  ['여러 규칙', '<style>\n.a { color: red; }\n.b > .c { margin: 0 auto; }\nh1, h2 { font-weight: bold; }\n</style>\n\n<div class="a">가</div>'],
  ['@media', '<style>\n@media (max-width: 600px) { .a { color: blue; } .b { display: none; } }\n.a { color: red; }\n</style>\n\n<div class="a">나</div>'],
  ['@supports', '<style>\n@supports (display: grid) { .g { display: grid; } }\n</style>\n\n<div class="g">다</div>'],
  ['@import data', '<style>\n@import url("data:text/css;base64,LmEgeyBjb2xvcjogcmVkOyB9");\n.b { color: green; }\n</style>\n\n<div class="b">라</div>'],
  ['@import 외부', '<style>\n@import url("https://example.com/a.css");\n.b { color: green; }\n</style>'],
  ['깨진 CSS', '<style>\n.a { color: red;\n.b { margin: \n</style>\n\n<div class="a">마</div>'],
  ['깨진 CSS 닫는 중괄호 없음', '<style>.a { color: red; </style>\n\n문단'],
  ['content 의 <', '<style>\n.a::before { content: "<b>x</b>"; }\n.c::after { content: "a < b"; }\n</style>\n\n<div class="a">바</div>'],
  ['svg data URI', '<style>\n.a { background: url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'10\' height=\'10\'><rect width=\'10\' height=\'10\' fill=\'red\'/></svg>"); }\n</style>\n\n<div class="a">사</div>'],
  ['keyframes', '<style>\n@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }\n.s { animation: spin 1s infinite; }\n</style>\n\n<div class="s">아</div>'],
  ['중첩 선택자와 의사 클래스', '<style>\n.a:hover { color: red; }\n.a:not(.b) .c:nth-child(2n+1) { color: blue; }\n:root { --x: 1px; }\nbody { margin: 0; }\n</style>'],
  ['style 둘', '<style>.a { color: red; }</style>\n\n가운데\n\n<style>.b { color: blue; }</style>'],
  ['style 속성', '<div style="color: red; background: url(https://example.com/a.png); position: fixed">가</div><span style="font-size: 20px">나</span>'],
  ['style 속성 깨짐', '<div style="color: red; ;;: ; background">가</div>'],
  ['빈 style', '<style></style>\n\n문단'],
  ['style 안 닫는 태그 흉내', '<style>.a { content: "</style>"; }</style>\n\n문단'],
]

// 위험한 입력
export const dangerous: Case[] = [
  ['script', '앞\n\n<script>alert(1)</script>\n\n뒤'],
  ['on 속성', '<img src="x" onerror="alert(1)"><div onclick="alert(2)" onmouseover="x()">가</div><a href="#" onfocus="y()">링크</a>'],
  ['javascript 주소', '<a href="javascript:alert(1)">가</a> [나](javascript:alert(2)) <a href="  JaVaScRiPt:alert(3)">다</a>'],
  ['data 주소', '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">가</a> <img src="data:image/png;base64,iVBORw0KGgo=">'],
  ['속성 값 안의 style', '<div title="<style>.a{color:red}</style>">가</div>\n\n<img alt="<style>x</style>" src="https://example.com/a.png">'],
  ['risu-style 속성', '<div risu-style="abc">가</div> <risu-style>616263</risu-style> <risu-style>zz</risu-style>'],
  ['risu-style 태그 직접', '<risu-style>2e61207b20636f6c6f723a207265643b207d</risu-style>\n\n문단'],
  ['닫는 style 만', '앞 </style> 뒤\n\n</style><div>가</div>'],
  ['svg 와 math', '<svg onload="alert(1)"><circle r="5"/></svg> <math><mi>x</mi></math>'],
  ['object 와 embed', '<object data="https://example.com/a.swf"></object><embed src="https://example.com/b.swf">'],
  ['meta 와 link 와 base', '<meta http-equiv="refresh" content="0;url=https://example.com"><link rel="stylesheet" href="https://example.com/a.css"><base href="https://example.com/">'],
  ['대소문자와 공백 섞기', '<ScRiPt>alert(1)</ScRiPt><IMG SRC="x" OnErRoR="a()"><div  \n class="a"  >가</div>'],
  ['form action 과 formaction', '<form action="javascript:x()"><button formaction="javascript:y()">누름</button></form>'],
  ['중첩 인코딩', '<a href="&#106;avascript:alert(1)">가</a><a href="jav&#x09;ascript:alert(2)">나</a>'],
]

// 수식
export const maths: Case[] = [
  ['인라인', '값은 $x^2$ 이고 합은 $a+b$ 이다.'],
  ['블록', '앞\n\n$$\\frac{a}{b} + \\sqrt{c}$$\n\n뒤'],
  ['여러 줄 블록', '$$\n\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}\n$$'],
  ['깨진 수식', '깨짐 $\\frac{a$ 와 $$\\unknowncommand{x}$$ 와 $\\begin{x}$'],
  ['닫히지 않은 달러', '가격 $5 와 $10 은 다르다. $$ 끝'],
  ['비공개 영역 글자가 든 수식', '앞 $x\uE000y$ 와 $$a\uE9B8b\uE9B9$$ 와 $\uE000$ 뒤'],
  ['수식 안 특수문자', '$a < b > c \\& d$ 와 $$"q" \'r\'$$'],
  ['달러 이스케이프', '\\$5 와 \\$10 그리고 $x$'],
]

// 코드 블록
const CODE_LANGS = [
  'bash', 'c', 'cpp', 'cs', 'csharp', 'css', 'dart', 'html', 'svg', 'xml', 'java', 'js', 'jsx', 'javascript', 'json',
  'lua', 'markdown', 'md', 'py', 'python', 'rust', 'shell', 'ts', 'tsx', 'typescript', 'txt', 'vtt', 'yaml', 'risuerror',
]
const CODE_BODY: Record<string, string> = {
  bash: 'echo "hi $USER"\nls -la | grep a',
  c: '#include <stdio.h>\nint main(){ printf("a\\n"); return 0; }',
  cpp: '#include <vector>\nint main(){ std::vector<int> v{1,2}; return v.size(); }',
  cs: 'class A { static void Main() { System.Console.WriteLine("a"); } }',
  csharp: 'class A { static void Main() { System.Console.WriteLine("a"); } }',
  css: '.a > .b { color: red; margin: 0 auto; }',
  dart: 'void main() { print("a"); }',
  html: '<div class="a"><span>가</span></div>',
  svg: '<svg width="10" height="10"><rect width="10" height="10"/></svg>',
  xml: '<root><a id="1">가</a></root>',
  java: 'public class A { public static void main(String[] a){ System.out.println("a"); } }',
  js: 'const a = (x) => x + 1;\nconsole.log(a(2));',
  jsx: 'const A = () => <div className="a">가</div>;',
  javascript: 'function f(a, b) { return a < b && b > a; }',
  json: '{"a": [1, 2, {"b": null}], "c": "d"}',
  lua: 'local function f(a) return a + 1 end\nprint(f(2))',
  markdown: '# 제목\n\n* 목록\n',
  md: '# 제목\n\n* 목록\n',
  py: 'def f(a):\n    return a + 1\nprint(f(2))',
  python: 'class A:\n    pass\n',
  rust: 'fn main() { let a = 1; println!("{}", a); }',
  shell: 'echo a && echo b',
  ts: 'const a: number = 1;\ninterface B { c: string }',
  tsx: 'const A = (p: {a: number}) => <b>{p.a}</b>;',
  typescript: 'type A = { b: string };\nexport const c: A = { b: "d" };',
  txt: '그냥 글\n둘째 줄',
  vtt: 'WEBVTT\n\n00:00.000 --> 00:01.000\n가',
  yaml: 'a:\n  - b\n  - c: d\n',
  risuerror: '오류 문구 한 줄',
}

export const codeBlocks: Case[] = [
  ...CODE_LANGS.map((l): Case => [`언어 ${l}`, '```' + l + '\n' + CODE_BODY[l] + '\n```']),
  ['대문자 JS', '```JS\nconst a = 1;\n```'],
  ['대문자 Python', '```Python\nprint(1)\n```'],
  ['대문자 BASH', '```BASH\necho a\n```'],
  ['모르는 언어', '```brainfuck\n+++[->+<]\n```'],
  ['언어 없음', '```\n언어 없는 코드\n```'],
  ['빈 코드', '```js\n```\n\n```\n```'],
  ['본문에 $&', '```js\nconst a = "$&"; const b = "$1"; const c = "$$"; const d = "$`"; const e = "$\'";\n```'],
  ['placeholder 닫는 태그 흉내', '```js\n</pre-hljs-placeholder>\nconst a = 1;\n<pre-hljs-placeholder lang="js">\n```'],
  ['코드 안 html 이스케이프', '```html\n<script>alert("a & b")</script>\n```'],
  ['틸드 펜스', '~~~py\nprint(1)\n~~~'],
  ['코드 둘', '앞\n\n```js\nlet a = 1\n```\n\n사이\n\n```py\nb = 2\n```\n\n뒤'],
  ['4칸 백틱', '````md\n```js\nx\n```\n````'],
  ['닫히지 않은 펜스', '```js\nlet a = 1\n\n문단처럼 보이는 줄'],
]

// 생각 블록과 tool_call
export const thoughts: Case[] = [
  ['Thoughts 기본', '<Thoughts>\n먼저 생각한다.\n</Thoughts>\n\n답변 본문'],
  ['Thoughts 마크다운', '<Thoughts>\n**굵게** 와 `코드` 와\n\n- 목록\n</Thoughts>\n답'],
  ['Thoughts 닫히지 않음', '<Thoughts>\n생각이 끝나지 않는다\n\n계속'],
  ['Thoughts 둘', '<Thoughts>하나</Thoughts>\n중간\n<Thoughts>둘</Thoughts>'],
  ['Thoughts 대소문자', '<thoughts>소문자</thoughts> <THOUGHTS>대문자</THOUGHTS>'],
  ['tool_call', '<tool_call>{"name":"f","arguments":{"a":1}}</tool_call>\n\n뒤'],
  ['tool_call 여러 개', '<tool_call>{"name":"f"}</tool_call>\n<tool_call>{"name":"g"}</tool_call>'],
  ['tool_call 깨진 json', '<tool_call>{"name": </tool_call>'],
  ['tool_call 속성', '<tool_call id="x" name="f">내용</tool_call>'],
  ['Thoughts 와 tool_call', '<Thoughts>생각</Thoughts>\n<tool_call>{"name":"f"}</tool_call>\n답'],
]

// 따옴표
export const quotes: Case[] = [
  ['곧은 큰따옴표', '그는 "안녕" 이라고 했다.'],
  ['굽은 큰따옴표', '그는 \u201C안녕\u201D 이라고 했다.'],
  ['작은따옴표', "그는 '안녕' 이라고 했다."],
  ['굽은 작은따옴표', '그는 \u2018안녕\u2019 이라고 했다.'],
  ['짝 안 맞음', '그는 "안녕 이라고 했다. 또 \u201C열고 \u2018닫지 않음'],
  ['여러 줄', '"첫 줄\n둘째 줄"\n\n"셋째" 와 \'넷째\'\n"다섯째\n\n여섯째"'],
  ['아포스트로피', "it's a dog's life, don't 'quote' me"],
  ['섞임', '"가 \u201C나" \'다 \u2018라\u2019 마\' 바\u201D'],
  ['코드 안 따옴표', '`"코드"` 와 "본문"\n\n```js\nconst a = "b";\n```'],
  ['html 속성 따옴표', '<div title="a \'b\' c">"가"</div>'],
  ['blockquote 안 따옴표', '> "인용 안의 말"\n> \'작은 말\'\n\n"밖의 말"'],
]

// 아주 긴 글: 위 조각을 이어 200KB 안팎으로 만든다.
export function buildLongText(): string {
  const parts = [
    ...markdownBasics, ...htmlMixed, ...styles.slice(0, 6), ...maths.slice(0, 3), ...codeBlocks.slice(0, 12), ...thoughts.slice(0, 3), ...quotes,
  ].map((c) => c[1])
  const out: string[] = []
  let size = 0
  let i = 0
  while (size < 200_000) {
    const p = parts[i % parts.length] + `\n\n(조각 ${i})\n\n`
    out.push(p)
    size += p.length
    i++
  }
  return out.join('')
}

export const parseMarkdownGroups: Record<string, Case[]> = {
  '마크다운 전반': markdownBasics,
  'HTML 혼합': htmlMixed,
  'style 태그와 속성': styles,
  '위험한 입력': dangerous,
  '수식': maths,
  '코드 블록': codeBlocks,
  '생각 블록과 tool_call': thoughts,
  '따옴표': quotes,
}

// trimMarkdown, parseMarkdownSafe, postTranslationParse 에 쓰는 HTML 입력
export const trimInputs: Case[] = [
  ...htmlMixed,
  ...styles.slice(0, 6),
  ['risu-style 직접', '<risu-style>2e61207b20636f6c6f723a207265643b207d</risu-style><div class="a">가</div>'],
  ['risu-style 깨진 hex', '<risu-style>zz</risu-style>'],
  ['risu-style 속성 안', '<div title="<risu-style>616263</risu-style>">가</div>'],
  ['risu-style 둘', '<risu-style>2e61207b7d</risu-style>중간<risu-style>2e62207b7d</risu-style>'],
  ['risu-style 닫는 style 포함', '<risu-style>2e61207b20636f6e74656e743a20223c2f7374796c653e223b207d</risu-style>'],
  ...dangerous,
  ['빈 입력', ''],
]

// postTranslationParse: 앞 공백이 있는 `<` 줄이 섞인 글
export const postTranslationInputs: Case[] = [
  ['앞 공백 있는 html 줄', '문단\n   <div>가</div>\n\t<span>나</span>\n  일반 줄\n<b>다</b>  '],
  ['들여쓴 코드와 html', '    <div>들여쓴 코드처럼 보임</div>\n\n앞 공백 <i>x</i>\n  <i>y</i>'],
  ['마크다운과 섞임', '# 제목\n  <div>**굵게**</div>\n- 목록\n   <br>\n> 인용'],
  ['코드 블록과 섞임', '```js\n  <div>코드</div>\n```\n   <p>문단</p>'],
  ['빈 줄과 공백 줄', '\n   \n  <hr>\n\n  '],
  ['빈 입력', ''],
]

// applyMarkdownToNode 의 HTML 트리: [이름, html, 부모 style]
export const nodeInputs: [name: string, html: string, style?: string][] = [
  ['텍스트 마크다운', '**굵게** 와 *기울임*'],
  ['마크다운 없는 글', '그냥 평범한 글'],
  ['중첩', '<p>**a**</p><div><span>*b*</span> 와 `c`</div>'],
  ['빈 텍스트 노드와 공백', '<p> </p><p></p>   '],
  ['목록과 링크', '- 하나\n- 둘\n\n[가](https://example.com)'],
  ['따옴표', '"인용" 와 \'작은\' 와 <b>"굵은 인용"</b>'],
  ['부모 style 상속', '**굵게**', 'color: red; font-size: 12px'],
  ['부모 style 상속 중첩', '<span style="margin: 1px">*안쪽*</span> 바깥 **글**', 'color: blue'],
  ['코드와 수식', '`코드` 와 $x^2$ 와 $$y$$'],
  ['html 이스케이프', '&lt;b&gt; 와 a &amp; b'],
]

// DOMPurify sanitize 입력: [이름, html, 설정]
export const sanitizeInputs: [name: string, html: string, config?: Record<string, any>][] = [
  ['설정 없음 기본', '<div class="a" style="color:red"><b>가</b><script>x()</script><img src="a.png" onerror="y()"></div>'],
  ['ADD_TAGS iframe', '<iframe src="https://example.com"></iframe><style>.a{}</style>', { ADD_TAGS: ['iframe', 'style'] }],
  ['ADD_TAGS risu-style', '<risu-style>616263</risu-style>', { ADD_TAGS: ['risu-style'] }],
  ['ADD_ATTR risu', '<span risu-btn="a" risu-mark="b">x</span>', { ADD_ATTR: ['risu-btn', 'risu-mark'] }],
  ['FORBID_ATTR', '<div style="color:red" class="a" href="x" id="i">가</div><a href="https://example.com" class="c">나</a>', { FORBID_ATTR: ['style', 'href', 'class'] }],
  ['FORBID_TAGS', '<a href="https://example.com">링크</a><style>.a{}</style><b>굵게</b><img src="a.png">', { FORBID_TAGS: ['a', 'style', 'img'] }],
  ['ALLOWED_TAGS', '<b>굵게</b><i>기울임</i><div>상자</div>', { ALLOWED_TAGS: ['b', 'i'] }],
  ['ALLOWED_ATTR', '<b class="a" title="t" id="i">굵게</b>', { ALLOWED_ATTR: ['title'] }],
  ['class 훅', '<div class="chattext x-char foo">가</div><span class="a b">나</span>'],
  ['img 훅 기본', '<img src=x><img src="https://example.com/a.png" alt="가">'],
  ['a 와 target', '<a href="https://example.com" target="_blank" rel="x">가</a>'],
  ['중첩 위험', '<div><svg><style><img src=x onerror=alert(1)></style></svg></div>'],
]
