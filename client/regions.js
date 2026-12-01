// 서버가 보낸 영역 메시지(RegionMessage)를 화면에 적용한다. 영역은 HTML 주석 두 개 사이이다: <!--r:<id>--> 내용 <!--/r:<id>-->.
// 영역 표시의 규약은 src/view/core/region.ts 머리 주석이, 메시지의 모양은 src/web/protocol.ts 가 정한다. 처리 로직은 두지 않는다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    // src/view/core/region.ts 의 REGION_OPEN_PREFIX, REGION_CLOSE_PREFIX 와 같다(src/web/protocol.test.ts 가 대조한다).
    var OPEN_PREFIX = 'r:'
    var CLOSE_PREFIX = '/r:'
    var COMMENT = 8
    var SHOW_COMMENT = 128
    var lastSeq = 0
    var popping = false

    function setPopping(value) {
        popping = !!value
    }

    function syncUrl(url) {
        if (typeof url !== 'string' || url === '' || !win.history) return
        if (win.location && win.location.pathname === url) return
        try {
            if (popping) {
                win.history.replaceState(null, '', url)
            } else {
                win.history.pushState(null, '', url)
            }
        } catch (e) {
            // history API 가 제한된 환경(test 등)에서는 무시한다
        }
    }

    function appRoot() {
        return win.document.getElementById('app')
    }

    // #app 아래에서 영역 id 의 열기 주석을 찾고, 같은 부모 안에서 짝이 되는 닫기 주석을 찾는다(같은 id 가 중첩되면 열기·닫기 짝을 센다).
    function findRange(app, id) {
        var open = OPEN_PREFIX + id
        var close = CLOSE_PREFIX + id
        var walker = win.document.createTreeWalker(app, SHOW_COMMENT)
        for (var start = walker.nextNode(); start; start = walker.nextNode()) {
            if (start.data !== open) continue
            var depth = 1
            for (var node = start.nextSibling; node; node = node.nextSibling) {
                if (node.nodeType !== COMMENT) continue
                if (node.data === open) depth++
                else if (node.data === close) depth--
                if (depth === 0) return { parent: start.parentNode, start: start, end: node }
            }
            return null
        }
        return null
    }

    function parseContent(html) {
        var template = win.document.createElement('template')
        template.innerHTML = html
        // 중첩 요소(risu-el)는 비교하기 전에 진짜 태그로 바꾼다(같은 자리의 옛 요소와 짝지어지게).
        return R.elements.upgrade(template.content)
    }

    // 범위(열기·닫기 주석 사이)에 있는 data-client-render 요소
    function renderTargets(range) {
        var out = []
        for (var node = range.start.nextSibling; node && node !== range.end; node = node.nextSibling) {
            if (node.nodeType !== 1) continue
            if (node.hasAttribute('data-client-render')) out.push(node)
            Array.prototype.push.apply(out, node.querySelectorAll('[data-client-render]'))
        }
        return out
    }

    // 전체인데 뿌리 영역 표시가 문서에 없을 때: #app 안을 열기 주석 + 내용 + 닫기 주석으로 채운다.
    function fillRoot(app, id, html) {
        while (app.firstChild) app.removeChild(app.firstChild)
        app.appendChild(win.document.createComment(OPEN_PREFIX + id))
        app.appendChild(parseContent(html))
        app.appendChild(win.document.createComment(CLOSE_PREFIX + id))
        return findRange(app, id)
    }

    // 메시지를 적용한다. 이미 적용한 번호 이하의 것은 버리고 false 를 돌려준다.
    function apply(message) {
        if (!message || typeof message.seq !== 'number' || message.seq <= lastSeq) return false
        lastSeq = message.seq
        var app = appRoot()
        if (!app) return false
        var targets = []
        var lost = false
        var regions = message.regions || {}
        var ids = Object.keys(regions)
        for (var i = 0; i < ids.length; i++) {
            var id = ids[i]
            var range = findRange(app, id)
            if (!range && message.full && i === 0) range = fillRoot(app, id, regions[id])
            else if (range) R.morph.morphRange(range.parent, range.start, range.end, parseContent(regions[id]))
            if (!range) {
                // 어긋났다(바뀐 영역의 표시가 문서에 없다). 이벤트 줄을 닫고 다시 열어 전체를 받는다.
                lost = true
                break
            }
            Array.prototype.push.apply(targets, renderTargets(range))
        }
        // 제자리에 새로 그려진 옮겨 그리기 요소를 body 끝으로 옮기고, 서버가 더 이상 그리지 않는 것은 지운다.
        R.elements.scan(app)
        R.elements.sweep()
        Array.prototype.push.apply(targets, R.elements.takeRenderTargets())
        var preloading = win.document.getElementById('preloading')
        if (preloading) preloading.remove()
        if (lost) {
            if (R.main && R.main.reconnect) R.main.reconnect()
            return true
        }
        if (message.url) syncUrl(message.url)
        if (targets.length > 0 && R.actions && R.actions.runRender) R.actions.runRender(targets)
        return true
    }

    R.regions = {
        apply: apply,
        setPopping: setPopping,
        lastSeq: function () { return lastSeq },
    }
})(window)
