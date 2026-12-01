// 서버가 보낸 HTML 의 요소 표시를 보고 하는 일 둘: 중첩 요소(risu-el)를 진짜 태그로 바꾸기, 옮겨 그리기(data-portal)를 body 끝으로 옮기기.
// 표시의 뜻과 서버 쪽 도우미는 src/view/core/clientElements.ts 머리 주석이 유일한 글이다. 처리 로직은 두지 않는다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var doc = win.document
    var COMMENT = 8
    var ELEMENT = 1

    // src/view/core/clientElements.ts 의 NESTED_ELEMENT, CLIENT_ELEMENT_ATTRS 와 같다(src/web/protocol.test.ts 가 대조한다).
    var NESTED = 'risu-el'
    var ATTR = { tag: 'data-tag', portal: 'data-portal' }
    // src/view/core/clientElements.ts 의 portal 이 남기는 제자리 표시의 글 앞부분
    var PLACEHOLDER_PREFIX = 'portal:'
    // src/view/core/clientElements.ts 의 NESTED_TAGS 와 같다(src/web/protocol.test.ts 가 대조한다). 목록 밖의 태그는 진짜 태그로 바꾸지 않는다.
    var NESTED_TAGS = ['button']

    // ---- 중첩 요소 ----

    function upgradeOne(el) {
        var tag = el.getAttribute(ATTR.tag)
        if (!tag || NESTED_TAGS.indexOf(tag) < 0 || tag === NESTED) return
        var real = el.ownerDocument.createElement(tag)
        for (var i = 0; i < el.attributes.length; i++) {
            var attr = el.attributes[i]
            if (attr.name !== ATTR.tag) real.setAttribute(attr.name, attr.value)
        }
        while (el.firstChild) real.appendChild(el.firstChild)
        el.parentNode.replaceChild(real, el)
    }

    // root 아래의 risu-el 을 모두 진짜 태그의 요소로 바꾼다(속성과 자식을 그대로 옮긴다). root 는 문서, 조각, 요소 어느 것이든 된다.
    // 목록은 문서 순서의 고정 목록이다. 바깥 것을 먼저 바꾸면 안쪽 것은 새 요소 안으로 옮겨져 있고, 그대로 이어서 바꾼다.
    function upgrade(root) {
        var list = root.querySelectorAll(NESTED + '[' + ATTR.tag + ']')
        for (var i = 0; i < list.length; i++) {
            if (list[i].parentNode) upgradeOne(list[i])
        }
        return root
    }

    // ---- 옮겨 그리기 ----

    // 옮겨 둔 것: id -> { el: body 끝으로 옮긴 요소, placeholder: 제자리에 남긴 주석 }
    var moved = Object.create(null)
    // 옮겨 둔 요소를 새 내용으로 고치면서 새로 생긴 data-client-render 요소(regions.js 가 render 이벤트를 위해 가져간다)
    var pendingRender = []

    function placeholderFor(id) {
        return doc.createComment(PLACEHOLDER_PREFIX + id)
    }

    function collectRender(el) {
        if (el.hasAttribute('data-client-render')) pendingRender.push(el)
        Array.prototype.push.apply(pendingRender, el.querySelectorAll('[data-client-render]'))
    }

    // 제자리에 서버가 그린 portal 요소 하나를 처리한다: 이미 옮겨 둔 것이 있으면 그것을 새 내용으로 고치고, 없으면 body 끝으로 옮긴다. 제자리에는 표시를 남긴다.
    function adopt(el) {
        var id = el.getAttribute(ATTR.portal)
        var placeholder = placeholderFor(id)
        var entry = moved[id]
        el.parentNode.replaceChild(placeholder, el)
        if (entry && entry.el.parentNode) {
            R.morph.morphNode(entry.el, el)
            entry.placeholder = placeholder
            collectRender(entry.el)
            return
        }
        doc.body.appendChild(el)
        moved[id] = { el: el, placeholder: placeholder }
    }

    // root 아래 제자리에 있는 portal 요소를 모두 옮긴다. 이미 body 끝으로 간 것은 root(#app) 밖에 있어 다시 만나지 않는다.
    function scan(root) {
        var list = root.querySelectorAll('[' + ATTR.portal + ']')
        for (var i = 0; i < list.length; i++) {
            if (list[i].parentNode && !isMovedElement(list[i])) adopt(list[i])
        }
    }

    function isMovedElement(el) {
        var id = el.getAttribute(ATTR.portal)
        return !!moved[id] && moved[id].el === el
    }

    // morph 가 제자리의 표시(주석)와 서버의 새 portal 요소를 짝지었을 때 부른다: 옮겨 둔 요소를 새 내용으로 고친다.
    function syncPortal(placeholder, next) {
        var id = next.getAttribute(ATTR.portal)
        var entry = moved[id]
        if (entry && entry.el.parentNode) {
            R.morph.morphNode(entry.el, next)
            entry.placeholder = placeholder
            collectRender(entry.el)
            return
        }
        // 옮겨 둔 요소가 없다(지워졌다): 제자리에 새 요소를 두고, scan 이 옮긴다.
        placeholder.parentNode.replaceChild(next, placeholder)
    }

    // 제자리 표시가 문서에서 사라진 portal(서버가 더 이상 그리지 않는다)의 옮겨 둔 요소를 지운다.
    function sweep() {
        var ids = Object.keys(moved)
        for (var i = 0; i < ids.length; i++) {
            var entry = moved[ids[i]]
            if (!entry.el.parentNode) {
                delete moved[ids[i]]
            } else if (!entry.placeholder.isConnected) {
                entry.el.parentNode.removeChild(entry.el)
                delete moved[ids[i]]
            }
        }
    }

    function isPlaceholder(node) {
        return node.nodeType === COMMENT && node.nodeValue.indexOf(PLACEHOLDER_PREFIX) === 0
    }

    function placeholderId(node) {
        return node.nodeValue.slice(PLACEHOLDER_PREFIX.length)
    }

    function takeRenderTargets() {
        var out = pendingRender
        pendingRender = []
        return out
    }

    R.elements = {
        upgrade: upgrade,
        scan: scan,
        sweep: sweep,
        syncPortal: syncPortal,
        isPlaceholder: isPlaceholder,
        placeholderId: placeholderId,
        takeRenderTargets: takeRenderTargets,
        // 시험용: 옮겨 둔 요소의 id 목록
        movedIds: function () { return Object.keys(moved) },
        isElement: function (node) { return node.nodeType === ELEMENT },
    }
})(window)
