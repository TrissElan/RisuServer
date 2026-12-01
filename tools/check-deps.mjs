// 계층 규칙과 순환 의존 검사. 사용법: node tools/check-deps.mjs [srcRoot] [--engine-order=a,b,c]
// --engine-order 는 selftest 가 쓰는 시험용 인자다. npm run deps 는 ENGINE_ORDER 상수를 쓴다. 빈 목록이면 engine 하위 폴더 검사를 모두 건너뛴다.
// 검사 범위:
//  - 정적인 가져오기 문자열(import, export from, import type, import('문자열')), 세 줄 지시문(path, types, lib, amd-dependency), 경로 대소문자.
//  - import() 에 문자열이 아닌 식·템플릿을 넣은 것(dynamic-expr, dynamic-template).
//  - require 우회: 식별자 require 를 부르거나 값으로 쓰는 것, import x = require(), 속성 이름이 require 인 것을 부르는 것
//    (괄호·단언·쉼표로 감싼 호출, .call/.apply/.bind, 태그 템플릿 포함), node:module·module 가져오기,
//    createRequire 라는 이름(식별자, 문자열 키, 구조 분해), getBuiltinModule 속성 접근과 객체 구조 분해,
//    module.require(대상이 식별자 module 이거나 속성 이름이 module 인 접근)를 호출 없이 값으로 꺼내는 것과 module 에서의 구조 분해.
// 일부러 잡지 않는 것: 문자열을 조립해 실행 중에 모듈 이름이나 속성 이름을 만드는 것, 대상이 module 이 아닌 x.require 를 값으로만 꺼내는 것(예: cfg.require),
//  객체 리터럴의 키 이름, 배열 구조 분해에서 받는 이름(const [getBuiltinModule] = arr), 대입식 구조 분해(({ require: r } = module)), module 을 다른 이름에 담아 두고 그 이름의 require 를 값으로 꺼내는 것.
//  - 브라우저 전역(browser-global): 타입 검사기로 심볼을 풀어, 선언이 전부 lib.dom·lib.webworker 에만 있는 전역을 값으로 쓰는 것(document, window, DOMParser, class X extends HTMLElement, typeof document 식 등).
//    globalThis.X 와 globalThis['X'] 도 같은 판정이다. 괄호·as·<T>·satisfies·! 로 감싼 globalThis 의 속성 접근((globalThis as any).window)도 같은 판정이다.
//    localStorage, sessionStorage, navigator 는 @types/node 에도 선언이 있어 선언 위치로는 못 거르므로 이름으로 전역(typescript lib 나 @types/node 의 선언)인 것을 위반으로 본다.
//  - 보이지 않는 날 글자(raw-invisible-char): 사용자 지정 영역(U+E000~U+F8FF), 보충 사용자 지정 영역(U+F0000 이상), U+FFFD 를 소스에 그대로 쓴 것. 이스케이프로 쓴다(AGENTS.md "구조 > 규칙"의 보이지 않는 글자 규칙). 테스트·testkit 포함 모든 .ts 파일에 적용한다.
//  - testkit(testkit-use): *.testkit.ts 를 *.test.ts 나 *.testkit.ts 가 아닌 파일이 가져오는 것. 테스트와 testkit 이 adapters 를 가져오는 것은 adapters-use 로 보지 않는다. 그 밖의 규칙은 테스트에도 그대로다.
// 일부러 잡지 않는 것(브라우저 전역): 타입 자리(타입 주석, typeof document 타입 질의), 지역 변수·매개변수·가져온 이름처럼 전역이 아닌 이름, 속성 이름(obj.document, { document: 1 }, 인터페이스 멤버),
//  문자열을 조립해 만든 이름(globalThis['doc' + 'ument']), globalThis 를 다른 이름에 담아 쓰는 것(const g = globalThis; g.document), 타입 검사기의 오류 진단.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// AGENTS.md "구조 > 규칙"의 engine 하위 폴더 규칙.
// engine 하위 폴더 목록. 목록에 없는 폴더는 위반(engine-unlisted)이고, engine 바로 아래의 .ts 파일도 위반(engine-file)이다.
const ENGINE_ORDER = ['contracts', 'cbs', 'lorebook', 'regex', 'llm', 'prompt', 'tokenizer', 'render', 'trigger', 'lua', 'memory', 'tools', 'imagegen', 'tts', 'translate', 'inlay', 'coldstorage', 'chat', 'plugin']
const ENGINE_SHARED = 'contracts' // 모든 하위 폴더가 가져올 수 있는 폴더(이 폴더 자신은 다른 하위 폴더를 가져올 수 없다)
const ENGINE_EXTRA_ALLOWED = { prompt: ['llm'] } // 하위 폴더별로 더 허용하는 대상

const RANK = { shared: 0, domain: 1, formats: 2, ports: 2, engine: 3, app: 4, view: 5, web: 6 }
const ADAPTER_ALLOWED = new Set(['shared', 'domain', 'formats', 'ports', 'adapters'])

// 식별자 require 가 값으로 쓰인 것인지 판정한다. 호출의 callee, 속성 접근의 name, 속성 이름 자리, 정규화된 이름의 오른쪽, 레이블 이름은 제외한다.
function isRequireValueUse(node) {
  const p = node.parent
  if (!p) return true
  if (ts.isCallExpression(p) && p.expression === node) return false
  if (ts.isPropertyAccessExpression(p) && p.name === node) return false
  if (
    (ts.isPropertyAssignment(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isPropertySignature(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isMethodSignature(p) ||
      ts.isGetAccessorDeclaration(p) ||
      ts.isSetAccessorDeclaration(p) ||
      ts.isEnumMember(p)) &&
    p.name === node
  ) {
    return false
  }
  if (ts.isQualifiedName(p) && p.right === node) return false
  if ((ts.isLabeledStatement(p) || ts.isBreakStatement(p) || ts.isContinueStatement(p)) && p.label === node) return false
  return true
}

// 파일 하나를 TypeScript 구문 트리로 읽어 가져오기를 모은다.
// imports: 일반 가져오기 대상 문자열. others: [종류, 대상] (의존 간선을 만들지 않는 위반).
function scanFile(file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const imports = []
  const others = []
  const strText = (n) =>
    n && (n.kind === ts.SyntaxKind.StringLiteral || n.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral)
      ? n.text
      : null
  const argText = (n) => (n ? (strText(n) ?? n.getText(sf)) : '(인자 없음)')
  // 괄호, 타입 단언(as, satisfies, <T>x, x!), 쉼표 식(오른쪽 값)을 벗긴다.
  const unwrap = (n) => {
    for (;;) {
      if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n)) n = n.expression
      else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.CommaToken) n = n.right
      else return n
    }
  }
  // 점 표기 속성 이름, 또는 문자열 키 대괄호 표기의 키. 그 밖은 null.
  const propName = (n) => ts.isPropertyAccessExpression(n) ? n.name.text : ts.isElementAccessExpression(n) ? strText(n.argumentExpression) : null
  // 대상 식이 module 인지: 괄호·단언·쉼표를 벗긴 것이 식별자 module 이거나, 속성 이름이 module 인 속성 접근(globalThis.module, (x as any)['module']).
  const isModuleRef = (n) => {
    const u = unwrap(n)
    return (ts.isIdentifier(u) && u.text === 'module') || propName(u) === 'module'
  }
  // unwrap 의 반대: 감싼 것(괄호, 단언, 쉼표의 오른쪽)을 밖으로 거슬러 올라간다.
  const outer = (n) => {
    for (;;) {
      const p = n.parent
      if (p && (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isSatisfiesExpression(p) || ts.isNonNullExpression(p) || ts.isTypeAssertionExpression(p) ||
        (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.CommaToken && p.right === n))) n = p
      else return n
    }
  }
  // 아래 호출 규칙(호출, .call/.apply/.bind 호출, 태그 템플릿)이 이미 인자를 보고하는 자리인지.
  const coveredByCall = (n) => {
    const o = outer(n)
    const p = o.parent
    if (!p) return false
    if (ts.isCallExpression(p) && p.expression === o) return true
    if (ts.isTaggedTemplateExpression(p) && p.tag === o) return true
    if ((ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === o) {
      const m = propName(p)
      if (m === 'call' || m === 'apply' || m === 'bind') {
        const po = outer(p)
        return !!po.parent && ts.isCallExpression(po.parent) && po.parent.expression === po
      }
    }
    return false
  }

  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      if (ts.isStringLiteral(node.moduleSpecifier)) imports.push(node.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) imports.push(node.moduleSpecifier.text)
    } else if (ts.isImportTypeNode(node)) {
      const a = node.argument
      if (ts.isLiteralTypeNode(a) && ts.isStringLiteral(a.literal)) imports.push(a.literal.text)
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const arg = node.arguments[0]
        if (arg && strText(arg) !== null) imports.push(strText(arg))
        else if (arg && arg.kind === ts.SyntaxKind.TemplateExpression) {
          others.push(['dynamic-template', arg.getText(sf).slice(1, -1)])
        } else others.push(['dynamic-expr', arg ? arg.getText(sf) : '(인자 없음)'])
      } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require') {
        others.push(['require', argText(node.arguments[0])])
      }
      const callee = unwrap(node.expression)
      const name = propName(callee)
      if (name === 'require') others.push(['require', argText(node.arguments[0])])
      else if ((name === 'call' || name === 'apply' || name === 'bind') && propName(unwrap(callee.expression)) === 'require') {
        const a1 = node.arguments[1]
        const target = name === 'apply' && a1 && ts.isArrayLiteralExpression(a1) ? a1.elements[0] : a1
        others.push(['require', argText(target)])
      }
    } else if (ts.isTaggedTemplateExpression(node)) {
      if (propName(unwrap(node.tag)) === 'require') others.push(['require', argText(node.template)])
    } else if (ts.isImportEqualsDeclaration(node)) {
      if (ts.isExternalModuleReference(node.moduleReference)) {
        others.push(['require', argText(node.moduleReference.expression)])
      }
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && propName(node) === 'getBuiltinModule') others.push(['require', 'getBuiltinModule'])
    if (ts.isIdentifier(node) && node.text === 'createRequire') others.push(['require', 'createRequire'])
    if (ts.isIdentifier(node) && node.text === 'require' && isRequireValueUse(node)) others.push(['require', 'require'])
    if (ts.isElementAccessExpression(node) && strText(node.argumentExpression) === 'createRequire') {
      others.push(['require', 'createRequire'])
    }
    if (ts.isBindingElement(node) && node.propertyName) {
      const pn = node.propertyName
      if (
        (ts.isStringLiteral(pn) && pn.text === 'createRequire') ||
        (ts.isComputedPropertyName(pn) && strText(pn.expression) === 'createRequire')
      ) {
        others.push(['require', 'createRequire'])
      }
    }
    // module.require 를 호출 없이 값으로 꺼내는 것(대입, 인자, new, 삼항, .call.call 등).
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && propName(node) === 'require' && isModuleRef(node.expression) && !coveredByCall(node)) {
      others.push(['require', 'module.require'])
    }
    // 구조 분해: 키 이름(식별자·문자열·계산된 문자열 키). 키가 없으면 객체 구조 분해일 때만 받는 이름을 키로 본다(배열 구조 분해는 키가 없어 보지 않는다).
    if (ts.isBindingElement(node)) {
      const pn = node.propertyName
      const key = pn
        ? (ts.isIdentifier(pn) || ts.isStringLiteral(pn) ? pn.text : ts.isComputedPropertyName(pn) ? strText(pn.expression) : null)
        : (ts.isObjectBindingPattern(node.parent) && ts.isIdentifier(node.name) ? node.name.text : null)
      if (key === 'getBuiltinModule') others.push(['require', 'getBuiltinModule'])
      const decl = node.parent.parent
      const init = ts.isVariableDeclaration(decl) || ts.isParameter(decl) ? decl.initializer : undefined
      if (key === 'require' && ts.isObjectBindingPattern(node.parent) && init && isModuleRef(init)) others.push(['require', 'module.require'])
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)

  for (const r of sf.referencedFiles) others.push(['reference', r.fileName])
  for (const r of sf.typeReferenceDirectives) others.push(['reference', r.fileName])
  for (const r of sf.libReferenceDirectives) others.push(['reference', `lib:${r.fileName}`])
  for (const d of sf.amdDependencies) others.push(['reference', `amd:${d.path}`])
  return { imports, others }
}

// 선언 파일 경로가 브라우저 라이브러리(lib.dom*, lib.webworker*)인지.
const BROWSER_LIB_RE = /[\\/]typescript[\\/]lib[\\/]lib\.(dom|webworker)[^\\/]*\.d\.ts$/i
// @types/node 에도 선언이 있어 "선언이 전부 브라우저 라이브러리에만 있다"는 판정으로는 통과해 버리지만, AGENTS.md 가 브라우저 전용으로 명시한 이름
// (web-globals/storage.d.ts 의 localStorage·sessionStorage, web-globals/navigator.d.ts 의 navigator). 이 이름이 지역 변수가 아닌 전역이면 위반으로 본다.
const ALWAYS_BROWSER = new Set(['localStorage', 'sessionStorage', 'navigator'])
const GLOBAL_LIB_RE = /[\\/]node_modules[\\/](typescript[\\/]lib|@types[\\/]node)[\\/]/i

function isBrowserSymbol(checker, symbol, name) {
  if (!symbol) return false
  if (symbol.flags & ts.SymbolFlags.Alias) {
    try { symbol = checker.getAliasedSymbol(symbol) } catch { return false }
  }
  const decls = symbol.declarations ?? []
  if (decls.length === 0) return false
  if (ALWAYS_BROWSER.has(name)) {
    return decls.every((d) => {
      const sf = d.getSourceFile()
      return sf.isDeclarationFile && GLOBAL_LIB_RE.test(sf.fileName)
    })
  }
  return decls.every((d) => BROWSER_LIB_RE.test(d.getSourceFile().fileName))
}

// 괄호, as, <T>x, satisfies, ! 로 감싼 식에서 안쪽이 식별자 globalThis 면 그 식별자를, 아니면 null 을 돌려준다(감싸지 않은 globalThis 자체도 null).
function unwrapGlobalThis(e) {
  let u = e
  while (ts.isParenthesizedExpression(u) || ts.isAsExpression(u) || ts.isTypeAssertionExpression(u) || ts.isSatisfiesExpression(u) || ts.isNonNullExpression(u)) u = u.expression
  return ts.isIdentifier(u) && u.text === 'globalThis' && u !== e ? u : null
}

// 파일 하나에서 브라우저 전역을 값으로 쓰는 자리를 찾는다. 돌려주는 값: [줄번호(1부터), 이름] 목록.
function scanBrowserGlobals(sf, checker) {
  const found = []
  const add = (n, name) => found.push([sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, name])
  const isGlobalThis = (e) => ts.isIdentifier(e) && e.text === 'globalThis'
  const isKeyLiteral = (a) => a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))
  const visit = (n) => {
    let g
    if (ts.isPropertyAccessExpression(n) && isGlobalThis(n.expression)) {
      if (isBrowserSymbol(checker, checker.getSymbolAtLocation(n.name), n.name.text)) add(n, `globalThis.${n.name.text}`)
    } else if (ts.isElementAccessExpression(n) && isGlobalThis(n.expression) && isKeyLiteral(n.argumentExpression)) {
      const key = n.argumentExpression.text
      const sym = checker.getPropertyOfType(checker.getTypeAtLocation(n.expression), key)
      if (isBrowserSymbol(checker, sym, key)) add(n, `globalThis.${key}`)
    } else if (ts.isPropertyAccessExpression(n) && (g = unwrapGlobalThis(n.expression))) {
      // 단언으로 감싼 globalThis: 대상 타입은 단언한 타입이 아니라 식별자 globalThis 자체의 타입에서 찾는다.
      const sym = checker.getPropertyOfType(checker.getTypeAtLocation(g), n.name.text)
      if (isBrowserSymbol(checker, sym, n.name.text)) add(n, `globalThis.${n.name.text}`)
    } else if (ts.isElementAccessExpression(n) && isKeyLiteral(n.argumentExpression) && (g = unwrapGlobalThis(n.expression))) {
      const key = n.argumentExpression.text
      const sym = checker.getPropertyOfType(checker.getTypeAtLocation(g), key)
      if (isBrowserSymbol(checker, sym, key)) add(n, `globalThis.${key}`)
    } else if (ts.isIdentifier(n) && !skipIdentifier(n)) {
      const p = n.parent
      const sym = ts.isShorthandPropertyAssignment(p) && p.name === n ? checker.getShorthandAssignmentValueSymbol(p) : checker.getSymbolAtLocation(n)
      if (isBrowserSymbol(checker, sym, n.text)) add(n, n.text)
    }
    ts.forEachChild(n, visit)
  }
  const skipIdentifier = (n) => {
    const p = n.parent
    if (!p) return true
    if (ts.isTypeQueryNode(p)) return true // type D = typeof document
    if (ts.isPartOfTypeNode(n)) return true
    if (ts.isPropertyAccessExpression(p) && p.name === n) return true
    if (ts.isQualifiedName(p)) return true
    if (
      (ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p) || ts.isMethodSignature(p) ||
        ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p) || ts.isEnumMember(p)) && p.name === n
    ) return true
    if (ts.isBindingElement(p) && p.propertyName === n) return true
    if ((ts.isLabeledStatement(p) || ts.isBreakStatement(p) || ts.isContinueStatement(p)) && p.label === n) return true
    return false
  }
  visit(sf)
  return found
}

const NON_TS_EXT =['.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx']

// 이름이 정확히 '.ts' 로 끝나면 ts, 대소문자를 무시해 .ts 나 NON_TS_EXT 로 끝나면 non-ts.
function classifyName(name) {
  if (name.endsWith('.ts')) return 'ts'
  const lower = name.toLowerCase()
  if (lower.endsWith('.ts') || NON_TS_EXT.some((e) => lower.endsWith(e))) return 'nonTs'
  return null
}

function listFiles(dir) {
  const ts = []
  const nonTs = []
  const links = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const full = join(dir, name)
    const st = lstatSync(full)
    if (st.isSymbolicLink()) {
      links.push(full)
    } else if (st.isDirectory()) {
      const sub = listFiles(full)
      ts.push(...sub.ts)
      nonTs.push(...sub.nonTs)
      links.push(...sub.links)
    } else if (st.isFile()) {
      const kind = classifyName(name)
      if (kind === 'ts') ts.push(full)
      else if (kind === 'nonTs') nonTs.push(full)
    }
  }
  return { ts, nonTs, links }
}

// 패키지 이름: '@scope/name/sub' -> '@scope/name', 'name/sub' -> 'name'
function packageName(spec) {
  const parts = spec.split('/')
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

// root 아래에서 absPath 가 가리키는 파일을 디스크 목록 기준으로 찾는다. 이름이 정확히 같은 항목을 먼저, 없으면 소문자가 같은 항목을 고른다.
// 돌려주는 값: { real: 실제 이름으로 이은 절대 경로, exact: 모든 조각이 정확히 같았는지 } 또는 null.
function findReal(root, absPath) {
  const rel = relative(root, absPath)
  if (rel.startsWith('..') || isAbsolute(rel)) return null
  const parts = rel.split(sep).filter(Boolean)
  let cur = root
  let exact = true
  for (const part of parts) {
    let names
    try { names = readdirSync(cur) } catch { return null }
    let found = names.find((n) => n === part)
    if (found === undefined) {
      const lower = part.toLowerCase()
      found = names.find((n) => n.toLowerCase() === lower)
      if (found === undefined) return null
      exact = false
    }
    cur = join(cur, found)
  }
  try { if (!statSync(cur).isFile()) return null } catch { return null }
  return { real: cur, exact }
}

function resolveSpecifier(root, fromFile, spec) {
  const base = resolve(dirname(fromFile), spec)
  const candidates = []
  if (base.endsWith('.ts')) candidates.push(base)
  candidates.push(base + '.ts')
  if (base.endsWith('.js')) candidates.push(base.slice(0, -3) + '.ts')
  candidates.push(join(base, 'index.ts'))
  for (const c of candidates) {
    const found = findReal(root, c)
    if (found) return found
  }
  return null
}

function toRel(root, file) {
  return relative(root, file).split(sep).join('/')
}

function layerOf(rel) {
  const parts = rel.split('/')
  // main.test.ts 는 main.ts 의 테스트이고 무엇이든 가져다 쓸 수 있다. 그래서 main 으로 본다. src 바로 아래의 다른 파일은 허용하지 않는다.
  if (parts.length === 1) return parts[0] === 'main.ts' || parts[0] === 'main.test.ts' ? 'main' : null
  const top = parts[0]
  if (top in RANK || top === 'adapters') return top
  return null
}

function findCycles(nodes, edges) {
  const index = new Map()
  const low = new Map()
  const onStack = new Set()
  const stack = []
  const sccs = []
  let counter = 0
  function visit(v) {
    index.set(v, counter)
    low.set(v, counter)
    counter++
    stack.push(v)
    onStack.add(v)
    for (const w of edges.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w)
        low.set(v, Math.min(low.get(v), low.get(w)))
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), index.get(w)))
      }
    }
    if (low.get(v) === index.get(v)) {
      const comp = []
      let w
      do {
        w = stack.pop()
        onStack.delete(w)
        comp.push(w)
      } while (w !== v)
      sccs.push(comp)
    }
  }
  for (const v of nodes) if (!index.has(v)) visit(v)

  const lines = []
  for (const comp of sccs) {
    const members = new Set(comp)
    const start = [...comp].sort()[0]
    if (comp.length === 1 && !(edges.get(start) ?? new Set()).has(start)) continue
    // start 에서 start 로 돌아오는 경로 하나를 찾는다
    const seen = new Set([start])
    const path = [start]
    const dfs = (v) => {
      for (const w of [...(edges.get(v) ?? [])].filter((x) => members.has(x)).sort()) {
        if (w === start) { path.push(w); return true }
        if (seen.has(w)) continue
        seen.add(w)
        path.push(w)
        if (dfs(w)) return true
        path.pop()
      }
      return false
    }
    dfs(start)
    lines.push(`cycle: ${path.join(' -> ')}`)
  }
  return lines
}

function main() {
  let rootArg = null
  let engineOrder = ENGINE_ORDER
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--engine-order=')) engineOrder = arg.slice('--engine-order='.length).split(',').filter(Boolean)
    else rootArg = arg
  }
  const root = rootArg
    ? resolve(rootArg)
    : resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src')
  if (!existsSync(root)) {
    console.log(`root-missing: ${root}`)
    process.exit(1)
  }

  const pkg = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'),
  )
  const allowedPackages = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})])

  const listed = listFiles(root)
  const files = listed.ts.sort()
  const rels = files.map((f) => toRel(root, f))
  const violations = new Set()
  const edges = new Map()
  for (const f of listed.nonTs) violations.add(`non-ts: ${toRel(root, f)} -> (.ts 가 아닌 코드 파일)`)
  for (const f of listed.links) violations.add(`symlink: ${toRel(root, f)} -> (심볼릭 링크)`)

  if (engineOrder.length > 0) {
    const engineDir = join(root, 'engine')
    if (existsSync(engineDir) && lstatSync(engineDir).isDirectory()) {
      for (const name of readdirSync(engineDir)) {
        const st = lstatSync(join(engineDir, name))
        if (!st.isSymbolicLink() && st.isDirectory() && !engineOrder.includes(name)) {
          violations.add(`engine-unlisted: engine/${name} -> (ENGINE_ORDER 에 없는 폴더)`)
        }
      }
    }
    for (const rel of rels) {
      const parts = rel.split('/')
      if (parts.length === 2 && parts[0] === 'engine') {
        violations.add(`engine-file: ${rel} -> (engine 바로 아래의 파일)`)
      }
    }
  }

  // 브라우저 전역 검사용 타입 검사기.
  const texts = files.map((f) => readFileSync(f, 'utf8'))
  const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: ['node'], typeRoots: [join(projectRoot, 'node_modules', '@types')],
    noEmit: true, skipLibCheck: true, allowImportingTsExtensions: true, resolveJsonModule: true, esModuleInterop: true,
  })
  const checker = program.getTypeChecker()

  for (let k = 0; k < files.length; k++) {
    const file = files[k]
    const rel = rels[k]
    const from = layerOf(rel)
    const fromTest = rel.endsWith('.test.ts')
    const fromKit = rel.endsWith('.testkit.ts')
    if (from === null) violations.add(`toplevel: ${rel} -> (허용되지 않은 위치)`)
    edges.set(rel, new Set())

    const bsf = program.getSourceFile(file)
    if (bsf) for (const [line, name] of scanBrowserGlobals(bsf, checker)) violations.add(`browser-global: ${rel}:${line} -> ${name}`)

    // AGENTS.md "구조 > 규칙"의 보이지 않는 글자 규칙: 사용자 지정 영역과 U+FFFD 는 소스에 날 글자로 쓰지 않는다.
    texts[k].split('\n').forEach((text, i) => {
      for (const ch of text) {
        const cp = ch.codePointAt(0)
        if ((cp >= 0xE000 && cp <= 0xF8FF) || cp >= 0xF0000 || cp === 0xFFFD) {
          violations.add(`raw-invisible-char: ${rel}:${i + 1} -> U+${cp.toString(16).toUpperCase().padStart(4, '0')}`)
        }
      }
    })

    const { imports, others } = scanFile(file, texts[k])
    for (const [kind, target] of others) violations.add(`${kind}: ${rel} -> ${target}`)

    for (const spec of imports) {
      if (spec === 'node:module' || spec === 'module') {
        violations.add(`require: ${rel} -> ${spec}`)
        continue
      }
      if (!spec.startsWith('.')) {
        const name = packageName(spec)
        const sub = spec.slice(name.length)
        if (sub.split('/').some((p) => p === '.' || p === '..') || sub.includes('\\')) {
          violations.add(`subpath: ${rel} -> ${spec}`)
        }
        if (spec.startsWith('node:')) continue
        if (!allowedPackages.has(name)) violations.add(`external: ${rel} -> ${spec}`)
        continue
      }
      const target = resolveSpecifier(root, file, spec)
      const targetRel = target ? toRel(root, target.real) : null
      if (targetRel === null || targetRel.startsWith('..')) {
        violations.add(`unresolved: ${rel} -> ${spec}`)
        continue
      }
      if (!target.exact) violations.add(`case: ${rel} -> ${spec}`)
      edges.get(rel).add(targetRel)
      const to = layerOf(targetRel)
      const bad = (kind) => violations.add(`${kind}: ${rel} -> ${targetRel}`)
      // testkit 은 테스트와 다른 testkit 만 가져올 수 있다. main·adapters 갈래보다 먼저 검사하고, 나머지 계층 검사는 계속한다.
      if (targetRel.endsWith('.testkit.ts') && !fromTest && !fromKit) bad('testkit-use')
      if (from === null || to === null) continue

      // main.ts 와 main.test.ts 끼리만 서로 가져올 수 있다.
      if (to === 'main' && from !== 'main') { bad('main-import'); continue }
      if (from === 'main') continue
      if (from === 'adapters') {
        if (!ADAPTER_ALLOWED.has(to)) bad('adapters-import')
        continue
      }
      if (to === 'adapters') {
        if (!fromTest && !fromKit) bad('adapters-use')
        continue
      }
      if ((from === 'formats' && to === 'ports') || (from === 'ports' && to === 'formats')) {
        bad('formats-ports')
        continue
      }
      if (RANK[to] > RANK[from]) { bad('layer'); continue }
      if (from === 'engine' && to === 'engine' && engineOrder.length > 0) {
        const fp = rel.split('/')
        const tp = targetRel.split('/')
        if (fp.length >= 3 && tp.length >= 3 && fp[1] !== tp[1]) {
          const a = fp[1]
          const b = tp[1]
          const extra = Object.hasOwn(ENGINE_EXTRA_ALLOWED, a) && ENGINE_EXTRA_ALLOWED[a].includes(b)
          const allowed = (b === ENGINE_SHARED && a !== ENGINE_SHARED) || extra
          if (!allowed) bad('engine-order')
        }
      }
    }
  }

  for (const line of findCycles(rels, edges)) violations.add(line)

  if (violations.size > 0) {
    for (const line of [...violations].sort()) console.log(line)
    process.exit(1)
  }
  console.log(`deps ok: 파일 ${files.length}개`)
}

main()
