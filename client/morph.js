// 받은 HTML 로 기존 DOM 을 고치는 작은 비교기. 통째로 갈아 끼우면 스크롤 위치, 포커스, 재생 중인 소리·영상, 열려 있는 details 가 날아가므로
// 같은 자리의 같은 태그는 속성과 자식만 고치고, 목록은 식별자 속성(data-item, 없으면 id)으로 짝지어 옮긴다. 영역 표시 주석(<!--r:id-->, <!--/r:id-->)도 주석 글로 짝짓는다.
// 규약은 src/view/core/actionAttrs.ts, region.ts 머리 주석에 있다. 처리 로직은 두지 않는다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var ELEMENT = 1
    var TEXT = 3
    var COMMENT = 8

    // 짝짓기 식별자: data-item, 없으면 id. 영역 표시 주석은 그 글. src/view/core/actionAttrs.ts 의 ACTION_ATTRS.item 과 같다.
    // 옮겨 그리기(data-portal 요소와 그 제자리 표시 주석 portal:<id>)는 같은 식별자를 가진다: 제자리에 남은 표시가 서버의 새 portal 요소와 짝지어진다(elements.js).
    function keyOf(node) {
        if (node.nodeType === COMMENT) {
            var data = node.nodeValue
            if (R.elements && R.elements.isPlaceholder(node)) return 'p:' + R.elements.placeholderId(node)
            return data.indexOf('r:') === 0 || data.indexOf('/r:') === 0 ? 'c:' + data : null
        }
        if (node.nodeType !== ELEMENT) return null
        var portal = node.getAttribute('data-portal')
        if (portal !== null) return 'p:' + portal
        var item = node.getAttribute('data-item')
        if (item !== null) return 'k:' + item
        var id = node.getAttribute('id')
        return id ? 'i:' + id : null
    }

    function sameKind(a, b) {
        if (a.nodeType !== b.nodeType) return false
        if (a.nodeType !== ELEMENT) return true
        return a.nodeName === b.nodeName && a.namespaceURI === b.namespaceURI
    }

    function isTextEntry(el) {
        var tag = el.nodeName
        if (tag === 'TEXTAREA' || tag === 'SELECT') return true
        if (tag !== 'INPUT') return false
        var type = (el.getAttribute('type') || 'text').toLowerCase()
        return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'submit' && type !== 'reset' && type !== 'file' && type !== 'image'
    }

    function isFocused(el) {
        return el.ownerDocument.activeElement === el
    }

    // contenteditable 요소(리치 입력 칸)이고 초점이 그 요소이거나 그 안에 있는가. 글을 치고 있는 칸이라 안쪽을 고치면 글과 선택 범위가 날아간다.
    function isEditingRichText(el) {
        var value = el.getAttribute('contenteditable')
        if (!(el.isContentEditable === true || value === '' || (value !== null && value.toLowerCase() === 'true'))) return false
        var active = el.ownerDocument.activeElement
        return !!active && (active === el || el.contains(active))
    }

    // 속성을 맞춘다. details 의 open 은 건드리지 않는다(만들어질 때만 서버 값을 따른다).
    function syncAttributes(from, to) {
        var keepOpen = from.nodeName === 'DETAILS'
        var i, attr
        for (i = 0; i < to.attributes.length; i++) {
            attr = to.attributes[i]
            if (keepOpen && attr.name === 'open') continue
            if (attr.namespaceURI) {
                if (from.getAttributeNS(attr.namespaceURI, attr.localName) !== attr.value) {
                    from.setAttributeNS(attr.namespaceURI, attr.name, attr.value)
                }
            } else if (from.getAttribute(attr.name) !== attr.value) {
                from.setAttribute(attr.name, attr.value)
            }
        }
        var remove = []
        for (i = 0; i < from.attributes.length; i++) {
            attr = from.attributes[i]
            if (keepOpen && attr.name === 'open') continue
            var has = attr.namespaceURI ? to.hasAttributeNS(attr.namespaceURI, attr.localName) : to.hasAttribute(attr.name)
            if (!has) remove.push(attr)
        }
        for (i = 0; i < remove.length; i++) {
            if (remove[i].namespaceURI) from.removeAttributeNS(remove[i].namespaceURI, remove[i].localName)
            else from.removeAttribute(remove[i].name)
        }
    }

    // 값은 속성이 아니라 속성(property)이 화면에 나온다. 글자를 치고 있는(포커스가 있는) 칸은 건드리지 않는다.
    function syncFormState(from, to) {
        var tag = from.nodeName
        if (tag === 'INPUT') {
            var type = (from.getAttribute('type') || 'text').toLowerCase()
            if (type === 'checkbox' || type === 'radio') {
                var checked = to.hasAttribute('checked')
                if (from.checked !== checked) from.checked = checked
            } else if (type !== 'file' && !isFocused(from)) {
                var value = to.getAttribute('value')
                value = value === null ? '' : value
                if (from.value !== value) from.value = value
            }
        } else if (tag === 'TEXTAREA') {
            var text = to.textContent
            from.defaultValue = text
            if (!isFocused(from) && from.value !== text) from.value = text
        }
    }

    // parent 의 자식 가운데 start 와 end 사이(둘 다 포함하지 않는다)를 source 의 자식들과 같게 고친다. start 가 null 이면 첫 자식부터, end 가 null 이면 끝까지이다.
    // source 의 자식은 parent 로 옮겨 온다. 커서는 end 를 넘지 않는다.
    function morphRange(parent, start, end, source) {
        var oldKids = []
        var node = start ? start.nextSibling : parent.firstChild
        for (; node && node !== end; node = node.nextSibling) oldKids.push(node)
        var newKids = Array.prototype.slice.call(source.childNodes)
        var keyed = Object.create(null)
        var i
        for (i = 0; i < oldKids.length; i++) {
            var k = keyOf(oldKids[i])
            if (k !== null && !(k in keyed)) keyed[k] = oldKids[i]
        }
        var used = new Set()
        var cursor = start ? start.nextSibling : parent.firstChild
        function skipUsed() {
            while (cursor && cursor !== end && used.has(cursor)) cursor = cursor.nextSibling
        }
        for (i = 0; i < newKids.length; i++) {
            var nk = newKids[i]
            var key = keyOf(nk)
            var match = null
            skipUsed()
            if (key !== null) {
                match = keyed[key] || null
                if (match && used.has(match)) match = null
            } else {
                var c = cursor
                while (c && c !== end && (used.has(c) || keyOf(c) !== null)) c = c.nextSibling
                if (c && c !== end && sameKind(c, nk)) match = c
            }
            if (match) {
                if (match === cursor) cursor = cursor.nextSibling
                else parent.insertBefore(match, cursor)
                used.add(match)
                morphNode(match, nk)
            } else {
                parent.insertBefore(nk, cursor)
                used.add(nk)
            }
        }
        for (i = 0; i < oldKids.length; i++) {
            if (!used.has(oldKids[i]) && oldKids[i].parentNode === parent) parent.removeChild(oldKids[i])
        }
    }

    function morphChildren(from, to) {
        morphRange(from, null, null, to)
    }

    function morphNode(from, to) {
        // 제자리에 표시만 남은 옮겨 그리기: 옮겨 둔 요소를 새 내용으로 고친다.
        if (from.nodeType === COMMENT && to.nodeType === ELEMENT && to.hasAttribute('data-portal')) {
            R.elements.syncPortal(from, to)
            return
        }
        if (from.nodeType === TEXT || from.nodeType === COMMENT) {
            if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue
            return
        }
        // data-morph-skip: 둘 다 표시가 있을 때만 건너뛴다. 옛 요소에 표시가 없으면 새 요소로 바꿔 끼운다.
        // (to 는 morphRange 가 떠 둔 새 노드이고, 옛 노드는 morphRange 의 마지막 지우기 고리에서 parentNode 검사로 걸러진다.)
        if (to.hasAttribute('data-morph-skip')) {
            if (!from.hasAttribute('data-morph-skip')) from.parentNode.replaceChild(to, from)
            return
        }
        syncAttributes(from, to)
        // 초점이 있는 contenteditable 칸은 속성만 맞추고 안쪽은 건드리지 않는다.
        if (isEditingRichText(from)) return
        var tag = from.nodeName
        if (tag === 'TEXTAREA') {
            syncFormState(from, to)
            return
        }
        if (tag === 'INPUT') {
            syncFormState(from, to)
            return
        }
        morphChildren(from, to)
        if (tag === 'SELECT') {
            var fromOptions = from.options
            var toOptions = to.querySelectorAll('option')
            if (!isFocused(from)) {
                for (var i = 0; i < fromOptions.length && i < toOptions.length; i++) {
                    var wanted = toOptions[i].hasAttribute('selected')
                    if (fromOptions[i].selected !== wanted) fromOptions[i].selected = wanted
                }
            }
        }
    }

    R.morph = { morphRange: morphRange, morphChildren: morphChildren, morphNode: morphNode, isTextEntry: isTextEntry }
})(window)
